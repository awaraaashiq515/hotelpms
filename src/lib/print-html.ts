/**
 * Print windows are built as text, so a guest name or order note typed as HTML would run as code
 * on the hotel's computer. Every typed value placed in a print layout goes through this first.
 */
export function esc(value: unknown): string {
  return String(value ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}
