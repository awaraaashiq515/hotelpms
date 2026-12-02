import { NextResponse } from 'next/server';

// Switched off: this route only worked with the old SQLite file (prisma/dev.db) that the
// live server does not have, so it silently did nothing. It will be rebuilt for PostgreSQL.
const off = () => NextResponse.json({
  success: false,
  error: 'This tool is being rebuilt for the new database and is switched off for now.',
}, { status: 501 });

export async function GET() { return off(); }
export async function POST() { return off(); }
