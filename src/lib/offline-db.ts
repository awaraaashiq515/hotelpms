/**
 * OrderMint PMS Offline Queue — IndexedDB-based action queue for offline mode.
 * Orders/KOTs placed offline are stored here and synced when connection returns.
 */

import { newRequestId } from './bill-request';

const DB_NAME = 'ordermint-offline-v1';
const DB_VERSION = 1;
const STORE_NAME = 'actions';

export type OfflineActionType =
  | 'CREATE_ORDER'
  | 'UPDATE_ORDER_STATUS'
  | 'ADD_KOT'
  | 'SETTLE_PAYMENT'
  | 'CHECK_IN'
  | 'CHECK_OUT'
  | 'CREATE_BOOKING'
  | 'UPDATE_BOOKING'
  | 'CREATE_EXPENSE'
  | 'UPDATE_ROOM_STATUS';

export interface OfflineAction {
  id?: number;
  type: OfflineActionType;
  endpoint: string;         // API endpoint to call when online
  method: 'POST' | 'PUT' | 'PATCH';
  payload: Record<string, unknown>;
  timestamp: number;
  retries: number;
  synced: boolean;
  error?: string;
}

// ─── DB Helpers ───────────────────────────────────────────────

let dbInstance: IDBDatabase | null = null;

export async function openOfflineDB(): Promise<IDBDatabase> {
  if (dbInstance) return dbInstance;
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => {
      const db = (e.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, {
          keyPath: 'id',
          autoIncrement: true,
        });
        store.createIndex('synced', 'synced', { unique: false });
      }
    };
    req.onsuccess = () => {
      dbInstance = req.result;
      resolve(req.result);
    };
    req.onerror = () => reject(req.error);
  });
}

/** Add an action to the offline queue */
export async function queueOfflineAction(
  action: Omit<OfflineAction, 'id' | 'synced' | 'retries'>
): Promise<void> {
  const db = await openOfflineDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).add({
      ...action,
      // Fixed when saved, so the server books this action once however often it is sent
      payload: { ...action.payload, clientRequestId: action.payload.clientRequestId || newRequestId() },
      synced: false,
      retries: 0,
    });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

/** Get all pending (unsynced) actions */
export async function getPendingActions(): Promise<OfflineAction[]> {
  const db = await openOfflineDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).getAll();
    req.onsuccess = () =>
      resolve((req.result as OfflineAction[]).filter((a) => !a.synced));
    req.onerror = () => reject(req.error);
  });
}

/** Mark an action as synced */
export async function markActionSynced(id: number): Promise<void> {
  const db = await openOfflineDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const req = store.get(id);
    req.onsuccess = () => {
      const record = req.result as OfflineAction;
      if (record) {
        record.synced = true;
        store.put(record);
      }
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

/** Remember why the server refused an action, so staff can see and correct it */
export async function markActionFailed(id: number, error: string): Promise<void> {
  const db = await openOfflineDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const req = store.get(id);
    req.onsuccess = () => {
      const record = req.result as OfflineAction;
      if (record) store.put({ ...record, retries: (record.retries || 0) + 1, error });
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

let replaying: Promise<{ synced: number; errors: number }> | null = null;

/**
 * Sends the queued actions, oldest first. The only place that replays the queue: the status
 * bar and the offline badge both call it, and a second call joins the run already going on
 * (other browser tabs wait through the Web Locks API).
 */
export function replayPendingActions(): Promise<{ synced: number; errors: number }> {
  if (replaying) return replaying;
  const run = async () => {
    let synced = 0, errors = 0;
    for (const action of (await getPendingActions()).sort((a, b) => a.timestamp - b.timestamp)) {
      try {
        const res = await fetch(action.endpoint, {
          method: action.method,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(action.payload),
          signal: AbortSignal.timeout(20000),
        });
        if (res.ok) {
          if (action.id != null) await markActionSynced(action.id);
          synced++;
        } else {
          errors++;
          const message = await res.json().then((j) => j?.message || j?.error).catch(() => null);
          if (action.id != null) await markActionFailed(action.id, String(message || `HTTP ${res.status}`));
        }
      } catch {
        errors++; // no connection: stays queued for the next try
      }
    }
    return { synced, errors };
  };
  const locks = typeof navigator !== 'undefined' ? (navigator as any).locks : null;
  const current: Promise<{ synced: number; errors: number }> = (locks ? locks.request('ordermint-offline-replay', run) : run());
  replaying = current.finally(() => { replaying = null; });
  return replaying;
}

/** Count pending actions (for badge display) */
export async function getPendingCount(): Promise<number> {
  const actions = await getPendingActions();
  return actions.length;
}

// ─── Factory Helper ────────────────────────────────────────────

/**
 * Build an OfflineAction object ready to pass to `queueOfflineAction`.
 *
 * Usage:
 *   await queueOfflineAction(createOfflineAction('CHECK_IN', '/api/hotel/check-in', 'POST', { bookingId }));
 */
export function createOfflineAction(
  type: OfflineActionType,
  endpoint: string,
  method: 'POST' | 'PUT' | 'PATCH',
  payload: Record<string, unknown>
): Omit<OfflineAction, 'id' | 'synced' | 'retries'> {
  return {
    type,
    endpoint,
    method,
    payload,
    timestamp: Date.now(),
  };
}
