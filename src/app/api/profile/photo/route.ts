import { NextRequest, NextResponse } from 'next/server';
import { writeFile } from 'fs/promises';
import { join } from 'path';
import { prisma } from '@/lib/prisma';
import { getSession } from '@/lib/session';
import { getWTUserFromRequest } from '@/lib/walkie-talkie-auth';
import { getGuestIdentity } from '@/lib/guest-token';


/** Whose photo this is: the signed-in guest or staff member. People change only their own photo. */
async function resolveCaller(request: NextRequest): Promise<{ guestId: string | null; userId: string | null }> {
  const guest = await getGuestIdentity(request);
  if (guest) return { guestId: guest.guestId, userId: null };
  const wtUser = await getWTUserFromRequest(request);
  if (wtUser?.id) return { guestId: null, userId: wtUser.id };
  const session = await getSession();
  return { guestId: null, userId: session?.id || null };
}

async function setAvatar(guestId: string | null, userId: string | null, avatarUrl: string | null) {
  if (guestId) {
    await prisma.guest.update({ where: { id: guestId }, data: { avatarUrl } });
  } else if (userId) {
    await prisma.user.updateMany({ where: { id: userId }, data: { avatarUrl } });
    await prisma.staffMember.updateMany({ where: { userId }, data: { avatarUrl } });
  }
}

export async function POST(request: NextRequest) {
  try {
    let fileBuffer: Buffer | null = null;
    let fileExt = 'jpg';

    const contentType = request.headers.get('content-type') || '';

    if (contentType.includes('multipart/form-data')) {
      const formData = await request.formData();
      const file = formData.get('file') as unknown as File | null;

      if (!file) {
        return NextResponse.json({ success: false, message: 'No file uploaded' }, { status: 400 });
      }

      const bytes = await file.arrayBuffer();
      fileBuffer = Buffer.from(bytes);
      const ext = file.name?.split('.').pop()?.toLowerCase();
      if (ext && ['jpg', 'jpeg', 'png', 'webp', 'gif'].includes(ext)) {
        fileExt = ext === 'jpeg' ? 'jpg' : ext;
      }
    } else {
      const body = await request.json();
      const base64Data = body.photoBase64 || body.image;

      if (!base64Data) {
        return NextResponse.json({ success: false, message: 'No image data provided' }, { status: 400 });
      }

      // Parse base64
      const matches = base64Data.match(/^data:([A-Za-z-+\/]+);base64,(.+)$/);
      if (matches && matches.length === 3) {
        const mime = matches[1];
        fileExt = mime.split('/')[1] || 'jpg';
        if (fileExt === 'jpeg') fileExt = 'jpg';
        fileBuffer = Buffer.from(matches[2], 'base64');
      } else {
        fileBuffer = Buffer.from(base64Data, 'base64');
      }
    }

    if (!fileBuffer) {
      return NextResponse.json({ success: false, message: 'Failed to process image' }, { status: 400 });
    }

    const { guestId, userId } = await resolveCaller(request);
    if (!guestId && !userId) {
      return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
    }

    // Save File
    const uniqueId = guestId || userId;
    const filename = `avatar-${uniqueId}-${Date.now()}.${fileExt}`;
    const filePath = join(process.cwd(), 'public/uploads/avatars', filename);

    await writeFile(filePath, fileBuffer);
    const avatarUrl = `/api/images/avatars/${filename}`;

    // Update DB
    await setAvatar(guestId, userId, avatarUrl);

    return NextResponse.json({
      success: true,
      message: 'Profile photo uploaded successfully',
      avatarUrl,
    });
  } catch (error: any) {
    console.error('Profile photo upload error:', error);
    return NextResponse.json({ success: false, message: error.message || 'Upload failed' }, { status: 500 });
  }
}

// DELETE /api/profile/photo — Remove profile photo
export async function DELETE(request: NextRequest) {
  try {
    const { guestId, userId } = await resolveCaller(request);
    if (!guestId && !userId) {
      return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
    }
    await setAvatar(guestId, userId, null);

    return NextResponse.json({ success: true, message: 'Profile photo removed' });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
