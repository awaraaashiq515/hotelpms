export interface OrderTimingsConfig {
  enabled: boolean;
  openTime: string; // HH:mm (24h)
  closeTime: string; // HH:mm (24h)
  closedMessage?: string;
}

export interface OrderWindowStatus extends OrderTimingsConfig {
  isOpen: boolean;
  formattedWindow: string;
  displayMessage: string;
}

function toMinutes(hhmm: string, fallback: number): number {
  const m = String(hhmm || '').match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return fallback;
  const h = Math.min(23, Math.max(0, Number(m[1])));
  const min = Math.min(59, Math.max(0, Number(m[2])));
  return h * 60 + min;
}

export function format12h(hhmm: string): string {
  const m = String(hhmm || '').match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return hhmm;
  const h24 = Number(m[1]);
  const min = m[2];
  const period = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 || 12;
  return `${h12}:${min} ${period}`;
}

export function getCurrentIstMinutes(now: Date = new Date()): number {
  const istStr = now.toLocaleTimeString('en-GB', {
    timeZone: 'Asia/Kolkata',
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
  });
  return toMinutes(istStr, 12 * 60);
}

export function checkOrderWindowStatus(
  config: Partial<OrderTimingsConfig> | null | undefined,
  now: Date = new Date()
): OrderWindowStatus {
  const enabled = Boolean(config?.enabled);
  const openTime = config?.openTime || '07:00';
  const closeTime = config?.closeTime || '23:00';
  const formattedWindow = `${format12h(openTime)} – ${format12h(closeTime)}`;
  const closedMessage =
    (config?.closedMessage || '').trim() ||
    `Room Service & Kitchen ordering is currently closed. Ordering hours: ${formattedWindow}.`;

  if (!enabled) {
    return {
      enabled: false,
      openTime,
      closeTime,
      closedMessage,
      isOpen: true,
      formattedWindow,
      displayMessage: '',
    };
  }

  const openMin = toMinutes(openTime, 7 * 60);
  const closeMin = toMinutes(closeTime, 23 * 60);
  const nowMin = getCurrentIstMinutes(now);

  let isOpen = true;
  if (openMin === closeMin) {
    isOpen = true;
  } else if (openMin < closeMin) {
    // Same-day window (e.g. 07:00 to 23:00)
    isOpen = nowMin >= openMin && nowMin < closeMin;
  } else {
    // Overnight window (e.g. 11:00 to 02:00)
    isOpen = nowMin >= openMin || nowMin < closeMin;
  }

  return {
    enabled,
    openTime,
    closeTime,
    closedMessage,
    isOpen,
    formattedWindow,
    displayMessage: isOpen ? '' : closedMessage,
  };
}
