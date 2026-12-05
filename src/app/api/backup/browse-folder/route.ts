import { NextResponse } from 'next/server';

// Removed: this let anyone list folders on the server (and create new ones).
// Backups are now stored on the server automatically; use Download to keep a copy.
const gone = () => NextResponse.json({
  success: false,
  error: 'Folder browsing is no longer available. Backups are saved on the OrderMint PMS server; use Download to keep a copy.',
}, { status: 410 });

export async function GET() { return gone(); }
export async function POST() { return gone(); }
