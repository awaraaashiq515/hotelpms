/**
 * Where the signed test session is saved.
 *
 * This lives on its own, with no imports, so playwright.config.ts can learn the
 * path without pulling in the Prisma client that global-setup.ts needs.
 */
import path from 'node:path';

export const STORAGE_STATE = path.join(
  __dirname,
  '.auth',
  'admin-storage-state.json',
);
