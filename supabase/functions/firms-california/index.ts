// Supabase Edge Function: NASA FIRMS fire detections inside California.
//
// The browser calls this function (src/lib/firms.ts) so the FIRMS MAP_KEY never
// leaves the server. Set the key as a function secret, never in source:
//   supabase secrets set FIRMS_MAP_KEY=<your key>
//   supabase functions deploy firms-california
// Requests carry the project's anon key (added by supabase-js), so the default JWT
// verification stays on.

import { FirmsError, fetchCaliforniaFires, type FiresResponse } from "../_shared/firms.ts";

// Each response takes 9 upstream requests (4 satellites now, 3 for the 7-day history, CAL FIRE,
// WFIGS). FIRMS itself refreshes about every 15 minutes, so a warm function reuses its last answer
// for 5 minutes, and requests that arrive together share one load.
const FRESH_MS = 5 * 60_000;
let cache: { at: number; data: Promise<FiresResponse> } | null = null;
function fires(): Promise<FiresResponse> {
  if (cache && Date.now() - cache.at < FRESH_MS) return cache.data;
  const data = fetchCaliforniaFires(Deno.env.get("FIRMS_MAP_KEY"));
  const entry = { at: Date.now(), data };
  cache = entry;
  data.catch(() => { if (cache === entry) cache = null; }); // never keep a failure
  return data;
}

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  // supabase-js invokes functions with POST; plain GET works too. Neither takes input.
  if (req.method !== "GET" && req.method !== "POST") return json(405, { error: "Method not allowed." });

  try {
    return json(200, await fires());
  } catch (error) {
    const status = error instanceof FirmsError ? error.status : 500;
    const message = error instanceof FirmsError ? error.message : "Unexpected error while loading fire data.";
    console.error(`[firms-california] ${message}`);
    return json(status, { error: message });
  }
});
