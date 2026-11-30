import nodemailer from 'nodemailer';
import { prisma } from './prisma';

export async function getTransporter() {
  const settings = await prisma.websiteSettings.findFirst();
  
  if (!settings || !settings.smtpEmail || !settings.smtpPassword) {
    return null;
  }

  return nodemailer.createTransport({
    host: settings.smtpHost || 'smtp.hostinger.com',
    port: Number(settings.smtpPort) || 465,
    secure: true,
    auth: {
      user: settings.smtpEmail,
      pass: settings.smtpPassword,
    },
  });
}

export async function sendMail({ to, subject, html, attachments }: { 
  to: string; 
  subject: string; 
  html: string;
  attachments?: any[];
}) {
  const transporter = await getTransporter();
  if (!transporter) {
    console.error('SMTP settings not configured');
    return false;
  }

  const settings = await prisma.websiteSettings.findFirst();
  
  const mailOptions = {
    from: `"${settings?.hotelName || 'GuestFlow POS'}" <${settings?.smtpEmail}>`,
    to,
    subject,
    html,
    attachments,
  };

  try {
    await transporter.sendMail(mailOptions);
    return true;
  } catch (error) {
    console.error('Error sending email:', error);
    return false;
  }
}

export async function sendPropertyMail({
  propertyId,
  to,
  subject,
  html,
}: {
  propertyId?: string | null;
  to: string;
  subject: string;
  html: string;
}): Promise<boolean> {
  if (!to || !to.includes('@')) return false;

  // 1. Prefer the Property's own configured Gmail first (lands in Primary Inbox & Sent folder)
  if (propertyId) {
    try {
      const prop = await prisma.property.findUnique({
        where: { id: propertyId },
        select: { name: true, bookingEmail: true, gmailAppPassword: true },
      });
      if (prop?.bookingEmail && prop?.gmailAppPassword) {
        const gmailTransporter = nodemailer.createTransport({
          host: 'smtp.gmail.com',
          port: 465,
          secure: true,
          auth: {
            user: prop.bookingEmail.trim(),
            pass: prop.gmailAppPassword.replace(/\s+/g, ''),
          },
        });

        await gmailTransporter.sendMail({
          from: `"${prop.name}" <${prop.bookingEmail.trim()}>`,
          to,
          subject,
          html,
        });
        console.log(`[sendPropertyMail] Sent via Property Gmail (${prop.bookingEmail}) to ${to}`);
        return true;
      }
    } catch (error) {
      console.error('[sendPropertyMail] Property Gmail failed, falling back to Global SMTP:', error);
    }
  }

  // 2. Fallback to WebsiteSettings Global SMTP
  const sentViaGlobal = await sendMail({ to, subject, html });
  if (sentViaGlobal) {
    console.log(`[sendPropertyMail] Sent via Global SMTP to ${to}`);
  }
  return sentViaGlobal;
}

export async function sendBookingConfirmationEmail(params: {
  propertyId: string;
  propertyName: string;
  to: string | string[];
  bookingNo: string;
  guestName: string;
  checkIn: Date;
  checkOut: Date;
  roomCategory?: string | null;
  roomNumbers?: string[];
  roomsCount?: number;
  adults?: number;
  children?: number;
  mealPlan?: string | null;
  totalAmount?: number;
  advanceAmount?: number;
  dueAmount?: number;
  source?: string | null;
  notes?: string | null;
}): Promise<boolean> {
  const recipients = (Array.isArray(params.to) ? params.to : [params.to])
    .map((e) => (e || '').trim())
    .filter((e) => e.includes('@'));

  if (recipients.length === 0) return false;

  const uniqueRecipients = Array.from(new Set(recipients)).join(', ');
  const fmtDate = (d: Date) =>
    d.toLocaleDateString('en-IN', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' });
  const nights = Math.max(1, Math.round((params.checkOut.getTime() - params.checkIn.getTime()) / 86400000));
  const roomsText =
    params.roomNumbers && params.roomNumbers.length > 0
      ? params.roomNumbers.map((r) => `Room ${r}`).join(', ')
      : `${params.roomsCount || 1} Room(s) (To be assigned at check-in)`;

  const total = Number(params.totalAmount || 0);
  const advance = Number(params.advanceAmount || 0);
  const due = params.dueAmount !== undefined ? Number(params.dueAmount) : Math.max(0, total - advance);

  const html = `
    <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 600px; margin: 0 auto; background: #0f172a; color: #e2e8f0; border-radius: 16px; overflow: hidden; border: 1px solid #1e293b;">
      <div style="background: linear-gradient(135deg, #4f46e5, #0891b2); padding: 24px 28px;">
        <div style="font-size: 11px; text-transform: uppercase; letter-spacing: 1.5px; color: #cffafe; font-weight: 700;">Booking Confirmed</div>
        <h1 style="margin: 6px 0 0; font-size: 22px; color: #ffffff;">${params.propertyName}</h1>
        <p style="margin: 4px 0 0; font-size: 13px; color: #e0f2fe;">Ref: <strong>${params.bookingNo}</strong>${params.source ? ` • ${params.source}` : ''}</p>
      </div>
      <div style="padding: 24px 28px;">
        <p style="margin: 0 0 16px; font-size: 14px; color: #cbd5e1;">
          Dear <strong>${params.guestName}</strong>,<br/>
          Your reservation has been confirmed. Here are your complete stay details:
        </p>
        <table style="width: 100%; border-collapse: collapse; background: #1e293b; border-radius: 12px; overflow: hidden; font-size: 13px;">
          <tr>
            <td style="padding: 10px 14px; color: #94a3b8; border-bottom: 1px solid #334155;">Check-In</td>
            <td style="padding: 10px 14px; color: #ffffff; font-weight: 700; border-bottom: 1px solid #334155;">${fmtDate(params.checkIn)}</td>
          </tr>
          <tr>
            <td style="padding: 10px 14px; color: #94a3b8; border-bottom: 1px solid #334155;">Check-Out</td>
            <td style="padding: 10px 14px; color: #ffffff; font-weight: 700; border-bottom: 1px solid #334155;">${fmtDate(params.checkOut)} (${nights} Night${nights > 1 ? 's' : ''})</td>
          </tr>
          <tr>
            <td style="padding: 10px 14px; color: #94a3b8; border-bottom: 1px solid #334155;">Room Category</td>
            <td style="padding: 10px 14px; color: #38bdf8; font-weight: 700; border-bottom: 1px solid #334155;">${params.roomCategory || 'Standard Room'}${params.mealPlan ? ` (${params.mealPlan})` : ''}</td>
          </tr>
          <tr>
            <td style="padding: 10px 14px; color: #94a3b8; border-bottom: 1px solid #334155;">Allotted Room(s)</td>
            <td style="padding: 10px 14px; color: #34d399; font-weight: 700; border-bottom: 1px solid #334155;">${roomsText}</td>
          </tr>
          <tr>
            <td style="padding: 10px 14px; color: #94a3b8; border-bottom: 1px solid #334155;">Guests</td>
            <td style="padding: 10px 14px; color: #ffffff; border-bottom: 1px solid #334155;">${params.adults || 2} Adult(s)${params.children ? `, ${params.children} Child(ren)` : ''}</td>
          </tr>
          <tr>
            <td style="padding: 10px 14px; color: #94a3b8;">Total Tariff</td>
            <td style="padding: 10px 14px; color: #ffffff; font-weight: 700;">₹${total.toLocaleString('en-IN')}${advance > 0 ? ` • Paid: ₹${advance.toLocaleString('en-IN')}` : ''}${due > 0 ? ` • Due: ₹${due.toLocaleString('en-IN')}` : ' • Paid in Full'}</td>
          </tr>
        </table>
        ${params.notes ? `<p style="margin: 14px 0 0; padding: 10px 12px; background: #1e293b; border-left: 3px solid #38bdf8; font-size: 12px; color: #cbd5e1;">Note: ${params.notes}</p>` : ''}
        <p style="margin: 20px 0 0; font-size: 12px; color: #94a3b8;">
          We look forward to hosting you at <strong>${params.propertyName}</strong>!
        </p>
      </div>
    </div>
  `;

  return sendPropertyMail({
    propertyId: params.propertyId,
    to: uniqueRecipients,
    subject: `Booking Confirmed #${params.bookingNo} — ${params.propertyName}`,
    html,
  });
}
