// Supabase Edge Function: permanently deletes the signed-in person's own account.
//
// Only the server may remove a sign-in, so the browser (src/App.tsx, deleteAccount) calls this
// with the person's token and their email address typed as confirmation. The account to delete
// always comes from the token, never from the request. Saved data goes with it: both tables
// (supabase/household.sql, supabase/schema.sql) use "on delete cascade".
//   supabase functions deploy delete-account
// Leave JWT verification on. No secrets to set: Supabase provides the keys used here.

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

// Newer projects provide named keys as JSON; older ones provide a single value.
function supabaseKey(named: string, legacy: string): string {
  try {
    const value = JSON.parse(Deno.env.get(named) ?? "")?.default;
    if (typeof value === "string" && value) return value;
  } catch { /* not set: use the older variable */ }
  return Deno.env.get(legacy) ?? "";
}

const call = (path: string, init: RequestInit) => fetch(`${Deno.env.get("SUPABASE_URL")}${path}`, { ...init, signal: AbortSignal.timeout(10_000) });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json(405, { error: "Method not allowed." });
  try {
    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
    const publicKey = supabaseKey("SUPABASE_PUBLISHABLE_KEYS", "SUPABASE_ANON_KEY");
    const serverKey = supabaseKey("SUPABASE_SECRET_KEYS", "SUPABASE_SERVICE_ROLE_KEY");
    if (!token) return json(401, { error: "Sign in to delete your account." });

    // Ask Supabase Auth who owns the token instead of trusting its contents.
    const who = await call("/auth/v1/user", { headers: { apikey: publicKey, Authorization: `Bearer ${token}` } });
    if (who.status >= 500 || who.status === 429) return json(503, { error: "Your sign-in couldn't be checked, so nothing was deleted. Please try again." });
    const user = await who.json().catch(() => null);
    if (!who.ok || typeof user?.id !== "string" || !user.id || typeof user.email !== "string") return json(401, { error: "Sign in to delete your account." });

    const body = await req.json().catch(() => null);
    const typed = typeof body?.confirmEmail === "string" ? body.confirmEmail.trim().toLowerCase() : "";
    if (!typed || typed !== user.email.toLowerCase()) return json(400, { error: "The email address doesn't match your account, so nothing was deleted." });

    // New-style secret keys go in `apikey` only; legacy service_role keys are also bearer tokens.
    const headers: Record<string, string> = { apikey: serverKey };
    if (!serverKey.startsWith("sb_")) headers.Authorization = `Bearer ${serverKey}`;
    const gone = await call(`/auth/v1/admin/users/${encodeURIComponent(user.id)}`, { method: "DELETE", headers });
    if (!gone.ok && gone.status !== 404) {
      console.error(`[delete-account] admin delete failed: HTTP ${gone.status}`);
      return json(502, { error: "Your account couldn't be deleted. Please try again." });
    }
    return json(200, { deleted: true });
  } catch (error) {
    console.error(`[delete-account] ${error instanceof Error ? error.message : "unknown error"}`);
    return json(500, { error: "Your account couldn't be deleted. Please try again." });
  }
});
