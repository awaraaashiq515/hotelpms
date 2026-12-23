import { guardSession } from '@/lib/api-guard';
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { fmt, startOfBusinessDay } from '@/lib/time';
import { conciergeReply, loadConciergeKnowledge, recordConciergeAction, saveConciergeKnowledge } from '@/lib/concierge-service';

const fail = (message: string, status: number) => NextResponse.json({ success: false, message }, { status });
const clock = (d: Date) => fmt(d, 'Asia/Kolkata', 'hh:mm A');
const parse = (s: string | null): any => { try { return s ? JSON.parse(s) : {}; } catch { return { content: s }; } };

/** The guest staying in the room now. */
async function currentStay(propertyId: string, roomNumber: string) {
  const room = await prisma.room.findFirst({ where: { propertyId, roomNumber }, select: { id: true } });
  if (!room) return null;
  const stay = await prisma.checkIn.findFirst({
    where: { roomId: room.id, status: 'ACTIVE', reservation: { propertyId, deletedAt: null } },
    orderBy: { checkedInAt: 'desc' }, select: { reservationId: true },
  });
  return { roomId: room.id, reservationId: stay?.reservationId ?? null };
}

// ── GET: guests in the hotel now, with their own chat ───────────
export async function GET(request: NextRequest) {
  try {
    // SEC-10: staff only, and only their own hotel's guests and chats
    const g = await guardSession({ propertyId: request.nextUrl.searchParams.get('propertyId') });
    if (g.denied) return g.denied;
    const propertyId = g.propertyId;
    if (!propertyId) return fail('No hotel selected', 400);

    const stays = await prisma.checkIn.findMany({
      where: { status: 'ACTIVE', reservation: { propertyId, deletedAt: null } },
      include: { guest: true, room: { include: { roomType: true } }, reservation: true },
      orderBy: { checkedInAt: 'desc' },
    });
    const reservationIds = [...new Set(stays.map((s) => s.reservationId))];
    // Newest first: reading the oldest 300 hid every new message once a hotel had 300 of them
    const logs = (await prisma.roomPortalActivityLog.findMany({
      where: { propertyId, action: { in: ['GUEST_MESSAGE', 'CONCIERGE_REPLY', 'CONCIERGE_STATUS'] }, reservationId: { in: reservationIds } },
      orderBy: { createdAt: 'desc' }, take: 1000,
    })).reverse();

    const sessions = stays.map((s) => {
      const guest = `${s.guest.firstName} ${s.guest.lastName || ''}`.trim();
      const own = logs.filter((l) => l.reservationId === s.reservationId && (!l.roomId || l.roomId === s.roomId));
      const history = own.filter((l) => l.action !== 'CONCIERGE_STATUS').map((l) => {
        const p = parse(l.details);
        return {
          id: p.id || l.id, role: l.action === 'GUEST_MESSAGE' ? 'user' : 'assistant', content: p.content || '', time: clock(l.createdAt),
          senderName: p.senderName || (l.action === 'GUEST_MESSAGE' ? guest : 'AI Concierge'), action: p.action, quickReplies: p.quickReplies,
          isStaffReply: Boolean(p.isStaffReply), needsStaff: Boolean(p.needsStaff), createdAt: l.createdAt,
        };
      });
      const last = history[history.length - 1];
      const lastEvent = own[own.length - 1];
      const closed = lastEvent?.action === 'CONCIERGE_STATUS' && parse(lastEvent.details).status === 'RESOLVED';
      const waiting = Boolean(last) && !closed && !last.isStaffReply && (last.role === 'user' || last.needsStaff);
      return {
        id: `stay-${s.id}`, room: s.room.roomNumber, roomId: s.roomId, reservationId: s.reservationId, roomType: s.room.roomType?.name || '',
        guest, guestPhone: s.guest.mobile || '', tier: s.guest.segment === 'REGULAR' ? 'Regular' : s.guest.segment,
        checkIn: fmt(s.checkedInAt, 'Asia/Kolkata', 'YYYY-MM-DD'), checkOut: fmt(s.expectedCheckoutAt, 'Asia/Kolkata', 'YYYY-MM-DD'),
        status: closed ? 'RESOLVED' : waiting ? 'URGENT' : 'ACTIVE', lastMsg: last ? last.content.slice(0, 60) : 'No messages yet', time: last ? last.time : '',
        unreadCount: waiting ? 1 : 0, history, lastAt: last ? new Date(last.createdAt).getTime() : 0,
      };
    }).sort((a, b) => b.lastAt - a.lastAt);

    const recentGuestMessages = sessions
      .flatMap((s) => s.history.filter((m) => m.role === 'user').map((m) => ({ id: m.id, room: s.room, guest: s.guest, content: m.content, time: m.time, createdAt: m.createdAt })))
      .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()).slice(-15);
    const today = startOfBusinessDay();
    return NextResponse.json({
      success: true, sessions, recentGuestMessages, knowledge: await loadConciergeKnowledge(propertyId),
      stats: {
        requestsToday: sessions.reduce((n, s) => n + s.history.filter((m) => m.role === 'user' && new Date(m.createdAt) >= today).length, 0),
        waitingForStaff: sessions.filter((s) => s.status === 'URGENT').length,
        activeSessionsCount: sessions.filter((s) => s.history.length > 0 && s.status !== 'RESOLVED').length, totalSessionsCount: sessions.length,
      },
    });
  } catch (error) {
    console.error('[AI Concierge GET Error]:', error);
    return fail('Could not load the guest chats', 500);
  }
}

// ── POST: a staff reply, or a request entered for a guest ───────
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    // SEC-10: staff only; the hotel comes from the login, never from the request
    const g = await guardSession({ propertyId: body?.propertyId ?? null });
    if (g.denied) return g.denied;
    const propertyId = g.propertyId;
    if (!propertyId) return fail('No hotel selected', 400);
    const message = String(body.message || '').trim();
    const roomNumber = String(body.roomNumber || '').trim();
    if (!message) return fail('Message is required', 400);
    if (!roomNumber) return fail('Room number is required', 400);
    const stay = await currentStay(propertyId, roomNumber);

    if (body.action === 'STAFF_MESSAGE' || body.isStaffReply) {
      // To the guest staying there now, never to whoever last wrote from this room
      if (!stay?.reservationId) return fail(`No guest is checked in to Room ${roomNumber}`, 404);
      const reply = { id: `msg-staff-${Date.now()}`, role: 'assistant', content: message, time: clock(new Date()), senderName: body.senderName || 'Front Desk', isStaffReply: true, roomNumber };
      await prisma.roomPortalActivityLog.create({ data: { propertyId, roomId: stay.roomId, reservationId: stay.reservationId, action: 'CONCIERGE_REPLY', details: JSON.stringify(reply) } });
      return NextResponse.json({ success: true, data: reply });
    }

    const guestName = String(body.guestName || 'Guest');
    const result = await conciergeReply({ message, guestName, roomNumber, knowledge: await loadConciergeKnowledge(propertyId), language: body.language });
    const data = await recordConciergeAction(result, { propertyId, roomId: stay?.roomId ?? null, reservationId: stay?.reservationId, roomNumber, guestName, message, source: 'AI_CONCIERGE' });
    return NextResponse.json({ success: true, data });
  } catch (error) {
    console.error('[AI Concierge POST Error]:', error);
    return fail('Could not process the message', 500);
  }
}

// ── PATCH: close or reopen a chat, or save the hotel's details ──
export async function PATCH(request: NextRequest) {
  try {
    const body = await request.json();
    const g = await guardSession({ propertyId: body?.propertyId ?? null });
    if (g.denied) return g.denied;
    const propertyId = g.propertyId;
    if (!propertyId) return fail('No hotel selected', 400);

    if (body.action === 'UPDATE_STATUS') {
      const status = body.status === 'ACTIVE' ? 'ACTIVE' : 'RESOLVED';
      const stay = await currentStay(propertyId, String(body.roomNumber || ''));
      if (!stay?.reservationId) return fail('No guest is checked in to this room', 404);
      await prisma.roomPortalActivityLog.create({ data: { propertyId, roomId: stay.roomId, reservationId: stay.reservationId, action: 'CONCIERGE_STATUS', details: JSON.stringify({ status }) } });
      return NextResponse.json({ success: true, message: `Chat marked as ${status}` });
    }
    if (body.action === 'SAVE_KNOWLEDGE') {
      return NextResponse.json({ success: true, message: 'Concierge details saved', knowledge: await saveConciergeKnowledge(propertyId, body.knowledgeSettings) });
    }
    return fail('Unknown action', 400);
  } catch (error) {
    console.error('[AI Concierge PATCH Error]:', error);
    return fail('Could not save', 500);
  }
}
