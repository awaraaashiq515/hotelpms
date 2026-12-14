import { NextResponse } from 'next/server';
import { scrubPropertySecrets } from '@/lib/property-secrets';

/** NextResponse.json for responses that reach guests, tablets or staff apps: hotel credentials removed. */
export function secureJson(body: any, init?: ResponseInit) {
  return NextResponse.json(scrubPropertySecrets(body), init);
}
