import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { apiResponse, apiError } from '@/lib/api-utils';
import { requirePlatformAdmin, isPlatformAdmin, stripWebsiteSecrets } from '@/lib/website-auth';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET() {
  try {
    const settings = await prisma.websiteSettings.findFirst();
    
    if (!settings) {
      // Create default settings if not exists
      const newSettings = await prisma.websiteSettings.create({
        data: {
          hotelName: 'OrderMint PMS',
          address: 'Mandi, Himachal Pradesh, India',
          email: 'support@ordermintpms.in',
          storyTitle: 'Our Mission – Redefining Hotel Management for the Modern Era',
        },
      });
      const res = apiResponse((await isPlatformAdmin()) ? newSettings : stripWebsiteSecrets(newSettings));
      res.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate');
      return res;
    }
    
    // SMTP password, AI keys etc. are only for the platform owner — never for visitors
    const res = apiResponse((await isPlatformAdmin()) ? settings : stripWebsiteSecrets(settings));
    res.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate');
    return res;
  } catch (error) {
    return apiError(error);
  }
}

export async function PUT(req: NextRequest) {
  const denied = await requirePlatformAdmin();
  if (denied) return denied;
  try {
    const body = await req.json();
    let settings = await prisma.websiteSettings.findFirst();
    
    if (settings) {
      // Create a dynamic data object based on what's provided in body
      const updateData: any = {};
      const fields = [
        'hotelName', 'logoUrl', 'logoScrolledUrl', 'faviconUrl', 'tagline', 'address', 'email', 'phone', 
        'storyTitle', 'storyContent', 'storyImage1', 'storyImage2',
        'mapIframe', 'facebookUrl', 'instagramUrl', 'twitterUrl',
        'heroTitle', 'heroSubtitle', 'heroVideo', 'heroImage',
        'galleryHeroVideoUrl', 'galleryHeroImageUrl', 'bookingRedirectToContact',
        'smtpHost', 'smtpPort', 'smtpEmail', 'smtpPassword', 'contactReceiverEmail',
        'windowsComingSoon', 'macComingSoon', 'androidComingSoon', 'geminiApiKey', 'openAiApiKey', 'maintenanceMode', 'hotelEnabled'
      ];
      
      fields.forEach(field => {
        if (field in body) {
          updateData[field] = body[field];
        }
      });

      settings = await prisma.websiteSettings.update({
        where: { id: settings.id },
        data: updateData,
      });
    } else {
      settings = await prisma.websiteSettings.create({
        data: body,
      });
    }
    
    // Force a fresh fetch of the settings to ensure consistency
    const updatedSettings = await prisma.websiteSettings.findUnique({
      where: { id: settings.id }
    });

    return apiResponse(updatedSettings, 'Settings updated successfully');
  } catch (error) {
    return apiError(error);
  }
}
