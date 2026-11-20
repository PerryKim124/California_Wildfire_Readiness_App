// Supabase Edge Function: machine translation of interface text and Advisor answers.
//
// The browser (src/lib/machineTranslate.ts) calls this only when the device can't
// translate on its own. Keep the Google key a function secret, never in source:
//   supabase secrets set GOOGLE_TRANSLATE_API_KEY=<your key>
//   supabase functions deploy translate
// Requests carry the project's anon key (added by supabase-js), so JWT verification stays on.

import { TranslateError, parseTranslateRequest, translateTexts } from "../_shared/translate.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json(405, { error: "Method not allowed." });
  try {
    const request = parseTranslateRequest(await req.json().catch(() => null));
    return json(200, await translateTexts(Deno.env.get("GOOGLE_TRANSLATE_API_KEY"), request));
  } catch (error) {
    const status = error instanceof TranslateError ? error.status : 500;
    const message = error instanceof TranslateError ? error.message : "Unexpected error while translating.";
    if (status !== 503) console.error(`[translate] ${message}`);
    return json(status, { error: message });
  }
});
