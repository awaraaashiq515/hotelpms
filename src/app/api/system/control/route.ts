import { NextResponse } from 'next/server';
import { setProjectStatus } from '@/lib/project-status';
import fs from 'fs';
import path from 'path';

import { timingSafeEqual } from 'crypto';

// The control key now lives ONLY in the hosting settings (env SYSTEM_CONTROL_SECRET).
// If it is not set, this endpoint is switched off. The old key was in the source code
// and must be treated as leaked.
function keyMatches(key: string | null): boolean {
  const secret = process.env.SYSTEM_CONTROL_SECRET || '';
  if (!secret || secret.length < 24 || !key) return false;
  const a = Buffer.from(key);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

// Helper function to delete folder
const wipeProject = () => {
  const srcDir = path.join(process.cwd(), 'src');
  if (fs.existsSync(srcDir)) {
    // DANGER: This deletes the entire src directory
    fs.rmSync(srcDir, { recursive: true, force: true });
    return true;
  }
  return false;
};

async function handleAction(key: string | null, action: string | null, message?: string) {
  if (!keyMatches(key)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (action === 'LOCK') {
    setProjectStatus('LOCKED', message || "Payment Pending");
    return NextResponse.json({ success: true, message: "Project Locked Successfully" });
  }

  if (action === 'UNLOCK') {
    setProjectStatus('ACTIVE');
    return NextResponse.json({ success: true, message: "Project Unlocked Successfully" });
  }

  if (action === 'TERMINATE') {
    setProjectStatus('TERMINATED', "Project Decommissioned");
    const wiped = wipeProject();
    return NextResponse.json({ 
      success: true, 
      message: wiped ? "Project WIPED. src folder deleted." : "Status changed to TERMINATED, but src folder was already gone." 
    });
  }

  return NextResponse.json({ error: "Invalid Action" }, { status: 400 });
}

// Support for POST (Postman/Tools)
export async function POST(req: Request) {
  try {
    const { key, action, message } = await req.json();
    return await handleAction(key, action, message);
  } catch (error) {
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

// GET removed: a key in a URL ends up in browser history and server logs.
export async function GET() {
  return NextResponse.json({ error: "Method Not Allowed" }, { status: 405 });
}
