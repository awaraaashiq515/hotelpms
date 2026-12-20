import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { encrypt, decrypt } from '@/lib/session';
import { sendWhatsAppMessage, sendMetaWhatsAppTemplate } from '@/lib/whatsapp';
import { toWhatsAppNumber } from '@/lib/phone';
import { prisma } from '@/lib/prisma';
import { randomInt } from 'crypto';
import { hit, reset } from '@/lib/rate-limit';
import { otpHash, sameHash } from '@/lib/signup-otp';

function normalizePhone(raw: string): string {
  const digits = String(raw || '').replace(/[^0-9]/g, '');
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const action = body?.action === 'verify' ? 'verify' : 'send';
    const rawPhone = String(body?.phone || '').trim();
    const ownerName = String(body?.ownerName || 'Hotel Owner').trim();

    const normalized = normalizePhone(rawPhone);
    if (normalized.length < 10) {
      return NextResponse.json(
        { success: false, error: 'Please enter a valid 10-digit mobile number.' },
        { status: 400 }
      );
    }

    if (action === 'send') {
      // At most 3 OTPs per number per 10 minutes (each one is a paid WhatsApp/SMS message)
      if (!hit(`signup-otp-send:${normalized}`, 3, 10 * 60_000).allowed) {
        return NextResponse.json({ success: false, error: 'Too many OTP requests. Please wait 10 minutes and try again.' }, { status: 429 });
      }
      const otp = String(randomInt(100000, 1000000));
      const exp = Date.now() + 10 * 60 * 1000; // 10 minutes
      const otpToken = await encrypt({ phone: normalized, otpHash: otpHash(normalized, otp), otpExpiresAt: exp });
      reset(`signup-otp-verify:${normalized}`);

      const cookieStore = await cookies();
      cookieStore.set('signup_otp', otpToken, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/',
        maxAge: 600,
      });

      const message = `Hello ${ownerName}, your OrderMint Hotel Registration OTP is *${otp}*. Valid for 10 minutes. Do not share this code with anyone.`;

      let sentVia: 'WHATSAPP' | 'SMS' | 'DEV_FALLBACK' = 'DEV_FALLBACK';
      let dispatchNote = '';

      // 1. Try WhatsApp using Super Admin master config (no propertyId => no hotel quota deducted)
      try {
        const waSettings = await prisma.systemSetting.findMany({
          where: { key: { in: ['WHATSAPP_ENABLED', 'WHATSAPP_PROVIDER'] } },
        });
        const waMap = waSettings.reduce((acc, s) => ({ ...acc, [s.key]: s.value }), {} as Record<string, string>);
        const waEnabled = waMap.WHATSAPP_ENABLED === 'true';
        const waProvider = waMap.WHATSAPP_PROVIDER || 'META';
        const targetMobile = toWhatsAppNumber(normalized) || normalized;

        if (waEnabled && waProvider === 'META') {
          const tplRes: any = await sendMetaWhatsAppTemplate({
            mobile: targetMobile,
            templateName: 'ordermint_signup_otp',
            parameters: [otp],
            buttonUrlParameter: otp,
            languageCode: 'en',
          });
          if (tplRes?.success) {
            sentVia = 'WHATSAPP';
          } else {
            dispatchNote = tplRes?.error || 'Meta template failed';
          }
        }

        if (sentVia !== 'WHATSAPP') {
          const waRes: any = await sendWhatsAppMessage({
            mobile: targetMobile,
            message,
          });
          if (waRes?.success && waRes?.mode !== 'MANUAL') {
            sentVia = 'WHATSAPP';
          } else if (!dispatchNote) {
            dispatchNote = waRes?.error || 'WhatsApp API not active';
          }
        }
      } catch (e: any) {
        dispatchNote = e?.message || 'WhatsApp dispatch error';
      }

      // 2. If WhatsApp API didn't send, try Super Admin SMS config (Fast2SMS)
      if (sentVia !== 'WHATSAPP') {
        try {
          const smsSettings = await prisma.systemSetting.findMany({
            where: { key: { in: ['SMS_API_KEY', 'SMS_SENDER_ID', 'SMS_PROVIDER'] } },
          });
          const smsMap = smsSettings.reduce((acc, s) => ({ ...acc, [s.key]: s.value }), {} as Record<string, string>);
          if (smsMap.SMS_API_KEY) {
            const clean10 = normalized.slice(-10);
            const smsRes = await fetch('https://www.fast2sms.com/dev/bulkV2', {
              method: 'POST',
              headers: {
                authorization: smsMap.SMS_API_KEY,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({
                route: 'v3',
                sender_id: smsMap.SMS_SENDER_ID || 'TXTIND',
                message: `Your OrderMint registration OTP is ${otp}. Valid for 10 minutes.`,
                language: 'english',
                flash: 0,
                numbers: clean10,
              }),
            });
            const smsJson = await smsRes.json().catch(() => null);
            if (smsJson?.return) {
              sentVia = 'SMS';
            }
          }
        } catch (smsErr) {
          console.error('[Signup OTP SMS Error]:', smsErr);
        }
      }

      console.log(`[Signup OTP] Phone=******${normalized.slice(-4)} | Via=${sentVia} ${dispatchNote ? `(${dispatchNote})` : ''}`);

      return NextResponse.json({
        success: true,
        otpToken,
        sentVia,
        message:
          sentVia === 'WHATSAPP'
            ? `OTP sent to your WhatsApp (+${normalized}).`
            : sentVia === 'SMS'
            ? `OTP sent via SMS to +${normalized}.`
            : `OTP generated for +${normalized}. (Configure WhatsApp/SMS in Super Admin for live delivery.)`,
        ...(process.env.NODE_ENV !== 'production' && sentVia === 'DEV_FALLBACK' ? { devOtp: otp } : {}),
      });
    }

    // action === 'verify'
    const enteredOtp = String(body?.otp || '').trim();
    if (!enteredOtp || enteredOtp.length < 4) {
      return NextResponse.json({ success: false, error: 'Please enter the 6-digit OTP.' }, { status: 400 });
    }

    const cookieStore = await cookies();
    const token = String(body?.otpToken || cookieStore.get('signup_otp')?.value || '');
    if (!token) {
      return NextResponse.json(
        { success: false, error: 'OTP expired or not requested. Please click Send OTP again.' },
        { status: 400 }
      );
    }

    let decoded: any;
    try {
      decoded = await decrypt(token);
    } catch {
      return NextResponse.json(
        { success: false, error: 'Invalid or expired OTP session. Please request a new OTP.' },
        { status: 400 }
      );
    }

    const otpExpiresAtMs = decoded?.otpExpiresAt ?? (decoded?.exp ? (decoded.exp > 1e12 ? decoded.exp : decoded.exp * 1000) : 0);
    if (!decoded || otpExpiresAtMs < Date.now()) {
      return NextResponse.json(
        { success: false, error: 'OTP has expired. Please request a new OTP.' },
        { status: 400 }
      );
    }

    if (decoded.phone !== normalized) {
      return NextResponse.json(
        { success: false, error: 'Phone number changed after OTP was sent. Please request a new OTP.' },
        { status: 400 }
      );
    }

    if (!hit(`signup-otp-verify:${normalized}`, 5, 10 * 60_000).allowed) {
      return NextResponse.json({ success: false, error: 'Too many wrong attempts. Please request a new OTP.' }, { status: 429 });
    }
    const expected = decoded.otpHash ? String(decoded.otpHash) : '';
    if (!expected || !sameHash(expected, otpHash(normalized, enteredOtp))) {
      return NextResponse.json({ success: false, error: 'Incorrect OTP. Please try again.' }, { status: 400 });
    }
    reset(`signup-otp-verify:${normalized}`);

    const verifiedToken = await encrypt({
      phone: normalized,
      verified: true,
      otpVerifiedExpiresAt: Date.now() + 30 * 60 * 1000, // 30 minutes to complete wizard
    });

    cookieStore.set('signup_otp_verified', verifiedToken, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 1800,
    });

    return NextResponse.json({
      success: true,
      verifiedToken,
      message: 'Owner phone number verified successfully!',
    });
  } catch (error: any) {
    console.error('[Signup OTP Error]:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to process OTP request' },
      { status: 500 }
    );
  }
}
