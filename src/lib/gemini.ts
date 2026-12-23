/**
 * One place for Gemini calls: the key saved on the admin screen, a current model, and a second
 * model to use when the first has been retired. (Audit 24 Dec 2026: each AI feature had its own
 * model name and key lookup. Two used gemini-1.5-flash, which Google has shut down, and three
 * never looked at the key the admin screen saves.)
 */
import { GoogleGenerativeAI, type Part } from '@google/generative-ai';
import { getGeminiApiKey } from '@/lib/claude';
import { withGeminiRetry } from '@/lib/gemini-retry';

/** Tried in order. Set GEMINI_MODEL to put another model first without a code change. */
export function geminiModels(): string[] {
  return [...new Set([process.env.GEMINI_MODEL, 'gemini-3.6-flash', 'gemini-2.5-flash'].filter(Boolean) as string[])];
}

export class AiNotConfiguredError extends Error {
  constructor() {
    super('AI is not set up. Add the Gemini API key in Super Admin > Settings.');
  }
}

const modelIsGone = (e: any) => e?.status === 404 || /\b404\b|not found|no longer available/i.test(String(e?.message || ''));

/** Sends text (and images / PDFs) to Gemini and returns its text. Throws when AI is not set up or fails. */
export async function askGemini(
  content: string | Array<string | Part>,
  opts: { apiKey?: string | null; json?: boolean; retries?: number; temperature?: number; timeoutMs?: number } = {},
): Promise<string> {
  const apiKey = opts.apiKey || (await getGeminiApiKey());
  if (!apiKey) throw new AiNotConfiguredError();
  const ai = new GoogleGenerativeAI(apiKey);
  let last: unknown;
  for (const name of geminiModels()) {
    try {
      const model = ai.getGenerativeModel(
        {
          model: name,
          generationConfig: {
            ...(opts.json ? { responseMimeType: 'application/json' } : {}),
            ...(opts.temperature === undefined ? {} : { temperature: opts.temperature }),
          },
        },
        { timeout: opts.timeoutMs ?? 60_000 },
      );
      const result = await withGeminiRetry(() => model.generateContent(content), opts.retries ?? 2);
      return result.response.text();
    } catch (e) {
      last = e;
      if (!modelIsGone(e)) throw e;
      console.warn(`[Gemini] model ${name} is not available, trying the next one`);
    }
  }
  throw last;
}

/** Reads the JSON object in a model's reply, with or without code fences or text around it. */
export function parseAiJson<T = any>(text: string): T {
  const cleaned = String(text || '').replace(/```(?:json)?/gi, '').trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const m = cleaned.match(/\{[\s\S]*\}/);
    if (!m) throw new Error('The AI reply was not readable. Please try again.');
    return JSON.parse(m[0]) as T;
  }
}
