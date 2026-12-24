// CHANGE 20: Supabase Edge Function that emails a person's caregiver through Resend.
//
// The browser sends only { personId }. This function checks who is signed in, reads the
// caregiver's address from that user's own saved profile, and sends the email. Everything is
// in this one file so it can also be pasted into the Supabase dashboard editor.
//   supabase secrets set RESEND_API_KEY=<your key>
//   supabase secrets set CAREGIVER_FROM_EMAIL="ReadyCA <alerts@your-domain>"   (optional)
//   supabase functions deploy caregiver-alert
// Leave JWT verification on. Without CAREGIVER_FROM_EMAIL, Resend's sandbox sender is used,
// which only delivers to the address that signed up for Resend.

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

/** An error whose message is safe to show to the user. */
class AlertError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// CHANGE 21: Event types. Wildfire alerts can be added here later with their own cooldown,
// severity levels and wording, then sent by a scheduled server job through the same steps.
type Message = { subject: string; text: string; html: string };
type Names = { account: string; person: string; isSelf: boolean; caregiver: string };
type AlertEvent = { id: string; severity: string; cooldownMs: number; build: (names: Names) => Message };

const HOUR = 3_600_000;
const DESIGNATION: AlertEvent = { id: "designation", severity: "notice", cooldownMs: 24 * HOUR, build: designationEmail };
/** Limits spam and protects the Resend free tier (100 emails a day). */
const MAX_EMAILS_PER_DAY = 5;

// CHANGE 22: Read a Supabase key. Newer projects provide named keys as JSON; older ones
// provide a single value. Supabase sets both, so neither has to be added by hand.
function supabaseKey(named: string, legacy: string): string {
  try {
    const value = obj(JSON.parse(Deno.env.get(named) ?? "")).default;
    if (typeof value === "string" && value) return value;
  } catch { /* not set: use the older variable */ }
  return Deno.env.get(legacy) ?? "";
}

async function supabaseFetch(path: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(`${Deno.env.get("SUPABASE_URL")}${path}`, { ...init, signal: AbortSignal.timeout(5_000) });
  } catch {
    throw new AlertError(503, "Your account couldn't be reached, so no email was sent. Please try again.");
  }
}

// CHANGE 23: Accept only { personId }. An allowlist rejects every recipient field (email, to,
// cc, bcc, ...) without having to guess all the names someone might try.
async function readPersonId(req: Request): Promise<string> {
  if (new URL(req.url).search) throw new AlertError(400, "Unexpected query parameters.");
  const body: unknown = await req.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new AlertError(400, "Send a JSON object with a personId.");
  const extra = Object.keys(body).filter((key) => key !== "personId");
  if (extra.length) throw new AlertError(400, "Only personId is accepted. The caregiver's address is read from your saved profile.");
  const { personId } = body as Obj;
  if (typeof personId !== "string" || !personId || personId.length > 100) throw new AlertError(400, "personId is missing or invalid.");
  return personId;
}

type Account = { id: string; email: string; name: string; appMetadata: Obj };

// CHANGE 24: Ask Supabase Auth who owns the token instead of trusting its contents. Guests only
// carry the project's public key, which isn't a user token, so they're turned away here.
async function getAccount(token: string, publicKey: string): Promise<Account> {
  if (!token) throw new AlertError(401, "Sign in to email a caregiver.");
  const response = await supabaseFetch("/auth/v1/user", { headers: { apikey: publicKey, Authorization: `Bearer ${token}` } });
  if (response.status >= 500 || response.status === 429) throw new AlertError(503, "Your sign-in couldn't be checked, so no email was sent. Please try again.");
  const user = obj(await response.json().catch(() => null));
  if (!response.ok || !text(user.id) || user.is_anonymous === true) throw new AlertError(401, "Sign in to email a caregiver.");
  if (!text(user.email)) throw new AlertError(403, "Your account needs an email address so the caregiver can reply to you.");
  const meta = obj(user.user_metadata);
  return { id: text(user.id), email: text(user.email), name: text(meta.full_name) || text(meta.name), appMetadata: obj(user.app_metadata) };
}

const isEmail = (v: string) => v.length <= 254 && /^[^\s@<>(),;:"\\[\]]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(v);

// CHANGE 25: Read the caregiver from the saved profile using the user's own token, so row level
// security applies here too and one user can never reach another's caregiver.
async function getRecipient(account: Account, personId: string, token: string, publicKey: string): Promise<{ to: string; names: Names }> {
  const response = await supabaseFetch(`/rest/v1/household_profiles?select=profile&user_id=eq.${encodeURIComponent(account.id)}`, { headers: { apikey: publicKey, Authorization: `Bearer ${token}` } });
  if (!response.ok) throw new AlertError(503, "Your saved household couldn't be read, so no email was sent. Please try again.");
  const rows: unknown = await response.json().catch(() => null);
  const profile = obj(Array.isArray(rows) ? obj(rows[0]).profile : null);

  const isSelf = personId === "owner";
  const member = isSelf ? null : (Array.isArray(profile.members) ? profile.members : []).map(obj).find((m) => m.id === personId);
  if (!isSelf && !member) throw new AlertError(404, "That person isn't in your saved household.");
  const people = obj(obj(profile.access).people);
  const caregiver = obj(obj(Object.hasOwn(people, personId) ? people[personId] : null).caregiver);
  const to = text(caregiver.email);
  if (!to) throw new AlertError(422, "Add a caregiver email address first.");
  if (!isEmail(to)) throw new AlertError(422, "The caregiver's email address isn't valid. Check it and try again.");

  const accountName = displayName(account.name) || "A ReadyCA user";
  return { to, names: { account: accountName, person: isSelf ? accountName : displayName(member!.name) || "a member of their household", isSelf, caregiver: displayName(caregiver.name) } };
}

// ---- the email ----------------------------------------------------------------

// CHANGE 26: Names are typed by users and go to someone else's inbox. Keep only characters
// names use, and break up anything an email app would turn into a link ("evil.com").
function displayName(v: unknown): string {
  return text(v).normalize("NFC").replace(/[^\p{L}\p{M}\p{N} .,'’&()-]/gu, " ").replace(/\.(?=\S)/g, ". ").replace(/\s+/g, " ").trim().slice(0, 60);
}
const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

// CHANGE 27: The designation notice. It only receives names, so medical notes, medications and
// addresses can't end up in it by mistake.
// Short sections with headings and bullets, so it can be read at a glance.
function designationEmail({ account, person, isSelf, caregiver }: Names): Message {
  const them = isSelf ? "them" : person;
  const their = isSelf ? "their" : `${person}'s`;
  const greeting = caregiver ? `Hi ${caregiver},` : "Hi,";
  const lead = isSelf ? `${account} chose you as their emergency caregiver in ReadyCA, a wildfire readiness app for California.`
    : `${account} chose you as the emergency caregiver for ${person} in ReadyCA, a wildfire readiness app for California.`;
  const sections: { heading: string; items: string[] }[] = [
    { heading: "What this means", items: [
      `If a wildfire threatens ${their} area, they're counting on you to help ${them} get ready and leave safely.`,
      "This is not an emergency. You don't need to do anything right now.",
    ] },
    { heading: "Good next steps", items: [
      `Talk with ${account} about ${their} evacuation plan.`,
      "Agree on how you'll reach each other if phones or roads are down.",
    ] },
  ];
  const emergency = "In an emergency, call 911 and follow instructions from local officials.";
  const unexpected = `Didn't expect this? Contact ${account} directly.`;
  const footer = `Sent by ReadyCA on behalf of ${account}.`;

  const plain = [greeting, lead,
    ...sections.map((s) => `${s.heading.toUpperCase()}\n${s.items.map((i) => `- ${i}`).join("\n")}`),
    emergency, unexpected, `--\n${footer}`].join("\n\n");

  const e = escapeHtml;
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.5;color:#1f2937;max-width:560px">`
    + `<p style="margin:0 0 12px">${e(greeting)}</p>`
    + `<p style="margin:0 0 20px;font-size:18px"><strong>${e(lead)}</strong></p>`
    + sections.map((s) => `<p style="margin:0 0 6px;font-weight:bold;color:#9a3412">${e(s.heading)}</p>`
      + `<ul style="margin:0 0 18px;padding-left:22px">${s.items.map((i) => `<li style="margin:0 0 4px">${e(i)}</li>`).join("")}</ul>`).join("")
    + `<p style="margin:0 0 16px;padding:12px 14px;background:#fef2f2;border-left:4px solid #dc2626"><strong>${e(emergency)}</strong></p>`
    + `<p style="margin:0 0 20px">${e(unexpected)}</p>`
    + `<p style="margin:0;font-size:13px;color:#6b7280">${e(footer)}</p></div>`;

  return {
    subject: isSelf ? `${account} chose you as their emergency caregiver` : `${account} chose you as emergency caregiver for ${person}`,
    text: plain,
    html,
  };
}

// ---- duplicate protection --------------------------------------------------------

// CHANGE 28: The sent record lives in the user's app_metadata in Supabase Auth. Browsers can read
// it but only the server key can change it, and autosave never touches it. (The household profile
// wouldn't work: users can edit their own row.) Each send has its own top-level key, because Auth
// merges those one by one, so two sends at once can't erase each other's record. It holds a hash
// and a time, never the address, and old entries are removed since this is part of the sign-in token.
const LEDGER_PREFIX = "cga_";
type LedgerEntry = { event: string; sentAt: number };

function readLedger(appMetadata: Obj): Map<string, LedgerEntry> {
  const entries = new Map<string, LedgerEntry>();
  for (const [key, value] of Object.entries(appMetadata)) {
    if (!key.startsWith(LEDGER_PREFIX)) continue;
    const { e, t } = obj(value);
    entries.set(key, { event: typeof e === "string" ? e : "", sentAt: typeof t === "number" ? t : 0 });
  }
  return entries;
}

/** The combined key: user, event type, severity, person, and caregiver address. */
async function alertKey(userId: string, event: AlertEvent, personId: string, to: string): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify([userId, event.id, event.severity, personId, to.toLowerCase()]));
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return Array.from(digest.slice(0, 16), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function recordSent(userId: string, serverKey: string, key: string, event: AlertEvent, sentAt: number, ledger: Map<string, LedgerEntry>): Promise<void> {
  const change: Obj = { [key]: { e: event.id, t: sentAt } };
  // Setting a key to null deletes it. Two days is past every cooldown in use.
  for (const [old, entry] of ledger) if (old !== key && sentAt - entry.sentAt > 48 * HOUR) change[old] = null;
  const headers: Record<string, string> = { apikey: serverKey, "Content-Type": "application/json" };
  // Older service_role keys are JWTs and also go in Authorization; the newer sb_secret_ ones don't.
  if (!serverKey.startsWith("sb_")) headers.Authorization = `Bearer ${serverKey}`;
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const response = await supabaseFetch(`/auth/v1/admin/users/${encodeURIComponent(userId)}`, { method: "PUT", headers, body: JSON.stringify({ app_metadata: change }) });
      if (response.ok) return;
      console.error(`[caregiver-alert] could not record a sent email (HTTP ${response.status})`);
    } catch {
      console.error("[caregiver-alert] could not record a sent email (network)");
    }
  }
  // The email did go out, so this isn't reported as a failure. Another click reuses the same
  // Idempotency-Key, and Resend won't send it again for 24 hours.
}

// ---- sending ----------------------------------------------------------------------

// CHANGE 29: Send with limited retries: at most 3 attempts and 8 seconds in total, including
// waiting. Only rate limits, 5xx errors, and network failures are retried. Every attempt carries
// the same Idempotency-Key, so a retry after a lost response can't send a second email.
const MAX_ATTEMPTS = 3;
const TOTAL_MS = 8_000;
const ATTEMPT_MS = 3_500;

/** Retry-After in ms: a number of seconds or an HTTP date. */
function retryAfterMs(response: Response): number {
  const value = response.headers.get("retry-after");
  if (!value) return 0;
  const seconds = Number(value);
  const ms = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(value) - Date.now();
  return Number.isFinite(ms) ? Math.max(0, ms) : 0;
}

async function sendEmail(apiKey: string, idempotencyKey: string, payload: string): Promise<"sent" | "in_progress"> {
  const deadline = Date.now() + TOTAL_MS;
  let failure = new AlertError(502, "The email service isn't responding, so the email couldn't be confirmed. Please try again.");
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    let wait = 0;
    try {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        // Resend rejects requests that have no User-Agent.
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", "Idempotency-Key": idempotencyKey, "User-Agent": "readyca-caregiver-alert/1.0" },
        body: payload,
        signal: AbortSignal.timeout(Math.max(1, Math.min(ATTEMPT_MS, deadline - Date.now()))),
      });
      if (response.ok) {
        await response.body?.cancel();
        return "sent";
      }
      const error = obj(await response.json().catch(() => null));
      const name = text(error.name);
      console.error(`[caregiver-alert] Resend HTTP ${response.status} ${name} (attempt ${attempt})`);

      if (name === "concurrent_idempotent_requests") {
        // Another click is sending this same email. After our own timeout it may be our earlier
        // attempt, so check again to learn how it ended.
        if (attempt === 1) return "in_progress";
      } else if (response.status === 429 && name.includes("quota")) {
        // CHANGE 30: Quota errors are 429s too, but waiting a few seconds can't fix them.
        throw new AlertError(429, name.startsWith("monthly") ? "This month's email limit has been reached, so no email was sent." : "Today's email limit has been reached, so no email was sent. Try again tomorrow.");
      } else if (response.status !== 429 && response.status < 500) {
        throw permanentError(response.status, name, text(error.message));
      }
      wait = retryAfterMs(response);
      failure = response.status === 429
        ? new AlertError(503, "The email service is busy, so no email was sent. Please try again in a minute.")
        : new AlertError(502, "The email service is having problems, so the email couldn't be confirmed. Please try again.");
    } catch (error) {
      if (error instanceof AlertError) throw error;
      console.error(`[caregiver-alert] no response from Resend (attempt ${attempt})`);
    }
    if (attempt === MAX_ATTEMPTS) break;
    // Exponential backoff with jitter, and never sooner than Retry-After asks.
    const backoff = 400 * 2 ** (attempt - 1);
    const delay = Math.max(wait, backoff) + Math.random() * backoff;
    if (Date.now() + delay >= deadline) break;
    await sleep(delay);
  }
  throw failure;
}

/** Errors that trying again won't fix, in words that say what to do. */
function permanentError(status: number, name: string, message: string): AlertError {
  if (name === "invalid_idempotent_request") return new AlertError(409, "A notice with slightly different wording already went to this address in the last 24 hours, so nothing new was sent.");
  if (status === 403 && /testing emails|verify a domain|resend\.dev/i.test(message)) return new AlertError(502, "Email is in test mode and can only go to the address that signed up for Resend. Verify a domain in Resend to email other people.");
  if (status === 401 || status === 403) return new AlertError(502, `The email service refused ReadyCA's setup${message ? `: ${message}` : "."}`);
  return new AlertError(502, `The email service rejected the email${message ? `: ${message}` : "."}`);
}

// CHANGE 31: The full pipeline: check the cooldown, send, then record. The record is written only
// after Resend accepts the email, so a failed send never blocks another try.
async function sendAlert(event: AlertEvent, account: Account, personId: string, recipient: { to: string; names: Names }, serverKey: string) {
  const apiKey = (Deno.env.get("RESEND_API_KEY") ?? "").trim();
  if (!apiKey || !serverKey) {
    console.error("[caregiver-alert] RESEND_API_KEY or the Supabase server key is missing");
    throw new AlertError(503, "Caregiver email isn't set up yet.");
  }
  const now = Date.now();
  const hash = await alertKey(account.id, event, personId, recipient.to);
  const key = LEDGER_PREFIX + hash;
  const ledger = readLedger(account.appMetadata);
  const previous = ledger.get(key)?.sentAt ?? 0;
  if (now - previous < event.cooldownMs) {
    return { status: "already_sent", sentAt: new Date(previous).toISOString(), message: "This caregiver was already emailed in the last 24 hours, so no new email was sent." };
  }
  const recent = [...ledger.values()].filter((e) => e.event === event.id && now - e.sentAt < 24 * HOUR).length;
  if (recent >= MAX_EMAILS_PER_DAY) throw new AlertError(429, `You can send ${MAX_EMAILS_PER_DAY} caregiver emails in 24 hours. Please try again later.`);

  // Clicks at the same moment all see the same previous time, so they share this key and Resend
  // sends one email. After a cooldown the time differs, which allows a new one.
  const idempotencyKey = `caregiver-${event.id}/${hash}/${previous}`;
  const from = (Deno.env.get("CAREGIVER_FROM_EMAIL") ?? "").trim() || "ReadyCA <onboarding@resend.dev>";
  const payload = JSON.stringify({ from, to: [recipient.to], reply_to: account.email, ...event.build(recipient.names) });
  if (await sendEmail(apiKey, idempotencyKey, payload) === "in_progress") {
    return { status: "in_progress", sentAt: null, message: "This email is already being sent. Check again in a moment." };
  }
  const sentAt = Date.now();
  await recordSent(account.id, serverKey, key, event, sentAt, ledger);
  return { status: "sent", sentAt: new Date(sentAt).toISOString(), message: "Your caregiver has been emailed." };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json(405, { error: "Method not allowed." });
  try {
    const publicKey = supabaseKey("SUPABASE_PUBLISHABLE_KEYS", "SUPABASE_ANON_KEY");
    const serverKey = supabaseKey("SUPABASE_SECRET_KEYS", "SUPABASE_SERVICE_ROLE_KEY");
    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
    const account = await getAccount(token, publicKey);
    const personId = await readPersonId(req);
    const recipient = await getRecipient(account, personId, token, publicKey);
    return json(200, await sendAlert(DESIGNATION, account, personId, recipient, serverKey));
  } catch (error) {
    if (error instanceof AlertError) return json(error.status, { error: error.message });
    console.error(`[caregiver-alert] ${error instanceof Error ? error.message : "unknown error"}`);
    return json(500, { error: "Unexpected error while emailing the caregiver." });
  }
});
