import { NextRequest } from 'next/server';
import { apiResponse, apiError } from '@/lib/api-utils';
import { getGeminiErrorMessage } from '@/lib/gemini-retry';
import { askGemini, parseAiJson, AiNotConfiguredError } from '@/lib/gemini';
import { guardSession } from '@/lib/api-guard';

export async function POST(req: NextRequest) {
  try {
    const guard = await guardSession({ roles: ['SUPER_ADMIN'] });
    if (guard.denied) return guard.denied;
    const { topic, type } = await req.json();
    if (!topic?.trim()) return apiError('Topic is required', 400);
    if (type !== 'blog' && type !== 'seo') return apiError('Unknown content type', 400);

    let prompt = '';
    if (type === 'blog') {
      prompt = `Generate a professional, SEO-optimized blog post for a restaurant POS system website called OrderMint PMS.
      Topic: ${topic}
      
      Return the response in JSON format with the following fields:
      - title: A catchy, SEO-friendly title
      - excerpt: A brief 2-line summary
      - content: Full blog content in HTML format (using h2, p, ul, li tags)
      - metaTitle: SEO Meta Title (max 60 chars)
      - metaDescription: SEO Meta Description (max 160 chars)
      - keywords: 5-10 comma-separated keywords
      
      Make the content helpful, professional, and authoritative.`;
    } else if (type === 'seo') {
      prompt = `For a blog post with the title "${topic}", generate SEO metadata.
      Return the response in JSON format with:
      - metaTitle: SEO Meta Title
      - metaDescription: SEO Meta Description
      - keywords: 5-10 comma-separated keywords`;
    }

    const data = parseAiJson(await askGemini(prompt, { json: true }));

    return apiResponse(data);
  } catch (error: any) {
    console.error('AI Generation Error:', error);
    if (error instanceof AiNotConfiguredError) return apiError(error.message, 400);
    const message = getGeminiErrorMessage(error);
    return apiError(message, error?.status === 503 || error?.status === 429 ? 503 : 500);
  }
}
