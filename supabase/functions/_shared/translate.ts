// Machine translation for interface text and Advisor answers, shared by the `translate`
// Supabase Edge Function and the /api/translate route that vite.config.ts serves in dev.
//
// Uses Google Cloud Translation (v2, "Basic"), which covers every language ReadyCA offers,
// including Hmong, Khmer, Lao and Punjabi. The API key is a server-side secret:
//   supabase secrets set GOOGLE_TRANSLATE_API_KEY=<key>   (production)
//   GOOGLE_TRANSLATE_API_KEY=<key> in .env.local           (dev / preview server)

export type TranslateRequest = { q: string[]; target: string; source?: string };
export type TranslateResponse = { translations: string[] };

export class TranslateError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

// Google language codes ReadyCA may ask for (targets, and sources when translating a typed
// Advisor question back to English). Anything else is refused so the key can't be used
// as a general-purpose translation service.
const ALLOWED = new Set(["en", "es", "zh-CN", "zh-TW", "vi", "tl", "ko", "hy", "ru", "fa", "ar", "ja", "pa", "hi", "km", "hmn", "th", "uk", "lo"]);
const MAX_ITEMS = 128;
const MAX_CHARS = 20_000;

/** Checks a request body; throws a 400 TranslateError when it isn't usable. */
export function parseTranslateRequest(body: unknown): TranslateRequest {
  const b = body as Partial<TranslateRequest> | null;
  if (!b || !Array.isArray(b.q) || !b.q.every((s) => typeof s === "string")) throw new TranslateError("Expected { q: string[], target: string }.", 400);
  if (b.q.length === 0 || b.q.length > MAX_ITEMS) throw new TranslateError(`Send between 1 and ${MAX_ITEMS} strings.`, 400);
  if (b.q.reduce((n, s) => n + s.length, 0) > MAX_CHARS) throw new TranslateError(`Send at most ${MAX_CHARS} characters per request.`, 400);
  if (typeof b.target !== "string" || !ALLOWED.has(b.target)) throw new TranslateError("Unsupported target language.", 400);
  if (b.source !== undefined && (typeof b.source !== "string" || !ALLOWED.has(b.source))) throw new TranslateError("Unsupported source language.", 400);
  return { q: b.q, target: b.target, source: b.source };
}

export async function translateTexts(apiKey: string | undefined, { q, target, source }: TranslateRequest): Promise<TranslateResponse> {
  // 503 tells the browser that machine translation simply isn't set up, so it stops asking.
  if (!apiKey) throw new TranslateError("Machine translation isn't configured (GOOGLE_TRANSLATE_API_KEY is not set).", 503);
  let response: Response;
  try {
    response = await fetch(`https://translation.googleapis.com/language/translate/v2?key=${encodeURIComponent(apiKey)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      // format "text" returns plain text, so no HTML entities need decoding.
      body: JSON.stringify({ q, target, ...(source ? { source } : {}), format: "text" }),
    });
  } catch {
    throw new TranslateError("Couldn't reach the translation service.", 502);
  }
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new TranslateError(body?.error?.message ?? `Translation failed (HTTP ${response.status}).`, response.status === 403 ? 503 : 502);
  const list = body?.data?.translations;
  if (!Array.isArray(list) || list.length !== q.length) throw new TranslateError("The translation service returned an unexpected response.", 502);
  return { translations: list.map((t: { translatedText?: string }, i: number) => t?.translatedText ?? q[i]) };
}
