import { describe, it, expect } from 'vitest';
import { toPgPlaceholders } from '@/lib/pg-raw';

describe('toPgPlaceholders', () => {
  it('numbers ? placeholders in order', () => {
    expect(toPgPlaceholders('SELECT * FROM "T" WHERE "a" = ? AND "b" = ?')).toBe('SELECT * FROM "T" WHERE "a" = $1 AND "b" = $2');
  });
  it('leaves ? inside quoted strings and identifiers alone', () => {
    expect(toPgPlaceholders(`SELECT 'what?' AS q, "col?" FROM t WHERE x = ?`)).toBe(`SELECT 'what?' AS q, "col?" FROM t WHERE x = $1`);
  });
  it('handles escaped quotes', () => {
    expect(toPgPlaceholders(`SELECT 'it''s ?' , ?`)).toBe(`SELECT 'it''s ?' , $1`);
  });
  it('keeps casts after placeholders', () => {
    expect(toPgPlaceholders('COALESCE(?::text, "notes")')).toBe('COALESCE($1::text, "notes")');
  });
});
