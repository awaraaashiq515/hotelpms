import { NextRequest, NextResponse } from 'next/server';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { getSession } from '@/lib/session';
import { getGeminiApiKey } from '@/lib/claude';

export async function POST(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session || session.role !== 'SUPER_ADMIN') {
      return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));
    const apiKey = (body.geminiApiKey && String(body.geminiApiKey).trim()) || (await getGeminiApiKey());

    if (!apiKey) {
      return NextResponse.json(
        { success: false, message: 'No Gemini API Key provided or saved.' },
        { status: 400 }
      );
    }

    const genAI = new GoogleGenerativeAI(apiKey);
    const model = genAI.getGenerativeModel({ model: 'gemini-2.5-flash' });
    const result = await model.generateContent('Reply with exactly: OK');
    const text = result.response.text().trim();

    return NextResponse.json({
      success: true,
      message: `Gemini AI connected! (${text.slice(0, 20)})`,
    });
  } catch (error: any) {
    return NextResponse.json(
      {
        success: false,
        message: error?.message || 'Invalid Gemini API Key or connection failed.',
      },
      { status: 400 }
    );
  }
}
