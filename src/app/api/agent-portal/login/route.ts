import { NextResponse } from 'next/server';

// Retired: this phone + PIN login was not used by any OrderMint app, could be
// brute-forced (no rate limit) and returned the agent's bookings without a session.
// Travel agents sign in through POST /api/agent-portal/auth.
export async function POST() {
  return NextResponse.json(
    { success: false, message: 'This sign-in method has been retired. Please sign in from the Travel Agent portal.' },
    { status: 410 },
  );
}
