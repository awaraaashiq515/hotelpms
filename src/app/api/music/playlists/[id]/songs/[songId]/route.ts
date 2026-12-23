import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getSession } from '@/lib/session';

// DELETE a song from a playlist
export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string; songId: string }> }
) {
  const session = await getSession();
  if (!session) return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
  const propertyId = session.propertyId;
  if (!propertyId) return NextResponse.json({ success: false, message: 'No property' }, { status: 400 });

  const { id: playlistId, songId } = await params;

  // Verify playlist ownership
  const playlist = await (prisma as any).musicPlaylist.findFirst({ where: { id: playlistId, propertyId } });
  if (!playlist) return NextResponse.json({ success: false, message: 'Not found' }, { status: 404 });

  await (prisma as any).musicPlaylistItem.deleteMany({ where: { id: songId, playlistId } });
  return NextResponse.json({ success: true });
}
