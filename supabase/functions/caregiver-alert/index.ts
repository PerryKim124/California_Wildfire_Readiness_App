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
//
// CHANGE 34: The same function handles three requests:
//   { personId }                   tell a caregiver they were chosen (signed-in user)
//   { action: "checkin", status }  "We're safe" and similar check-ins (signed-in user)
//   header x-cron-secret           the scheduled fire check, run by Supabase Cron
// The fire check needs one more secret, any long random string, sent by the cron job too:
//   supabase secrets set CAREGIVER_CRON_SECRET=<random string>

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
type Recipient = { to: string; name: string };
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

// CHANGE 23: Accept only { personId } or { action: "checkin", status }. An allowlist rejects every
// recipient field (email, to, cc, bcc, ...) without having to guess all the names someone might try.
type CheckinStatus = "leaving" | "safe" | "arrived";
const CHECKIN_STATUSES: CheckinStatus[] = ["leaving", "safe", "arrived"];
type UserRequest = { kind: "designation"; personId: string } | { kind: "checkin"; status: CheckinStatus };

async function readRequest(req: Request): Promise<UserRequest> {
  if (new URL(req.url).search) throw new AlertError(400, "Unexpected query parameters.");
  const body: unknown = await req.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new AlertError(400, "Send a JSON object with a personId.");
  const b = body as Obj;
  if (b.action === "checkin") {
    if (Object.keys(b).some((key) => key !== "action" && key !== "status")) throw new AlertError(400, "A check-in only accepts a status. Who receives it is read from your saved profile.");
    if (!CHECKIN_STATUSES.includes(b.status as CheckinStatus)) throw new AlertError(400, "Unknown check-in status.");
    return { kind: "checkin", status: b.status as CheckinStatus };
  }
  const extra = Object.keys(b).filter((key) => key !== "personId");
  if (extra.length) throw new AlertError(400, "Only personId is accepted. The caregiver's address is read from your saved profile.");
  const { personId } = b;
  if (typeof personId !== "string" || !personId || personId.length > 100) throw new AlertError(400, "personId is missing or invalid.");
  return { kind: "designation", personId };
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
async function getProfile(account: Account, token: string, publicKey: string): Promise<Obj> {
  const response = await supabaseFetch(`/rest/v1/household_profiles?select=profile&user_id=eq.${encodeURIComponent(account.id)}`, { headers: { apikey: publicKey, Authorization: `Bearer ${token}` } });
  if (!response.ok) throw new AlertError(503, "Your saved household couldn't be read, so no email was sent. Please try again.");
  const rows: unknown = await response.json().catch(() => null);
  return obj(Array.isArray(rows) ? obj(rows[0]).profile : null);
}

const membersOf = (profile: Obj) => (Array.isArray(profile.members) ? profile.members : []).map(obj);
const caregiverOf = (profile: Obj, personId: string) => {
  const people = obj(obj(profile.access).people);
  return obj(obj(Object.hasOwn(people, personId) ? people[personId] : null).caregiver);
};

async function getRecipient(account: Account, personId: string, token: string, publicKey: string): Promise<{ to: string; names: Names }> {
  const profile = await getProfile(account, token, publicKey);

  const isSelf = personId === "owner";
  const member = isSelf ? null : membersOf(profile).find((m) => m.id === personId);
  if (!isSelf && !member) throw new AlertError(404, "That person isn't in your saved household.");
  const caregiver = caregiverOf(profile, personId);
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
type LedgerEntry = { event: string; sentAt: number; sub: string };

function readLedger(appMetadata: Obj): Map<string, LedgerEntry> {
  const entries = new Map<string, LedgerEntry>();
  for (const [key, value] of Object.entries(appMetadata)) {
    if (!key.startsWith(LEDGER_PREFIX)) continue;
    const { e, t, s } = obj(value);
    entries.set(key, { event: typeof e === "string" ? e : "", sentAt: typeof t === "number" ? t : 0, sub: typeof s === "string" ? s : "" });
  }
  return entries;
}

/** The combined key: user, event type, severity, person, and caregiver address. */
async function alertKey(userId: string, event: AlertEvent, personId: string, to: string): Promise<string> {
  return hashOf([userId, event.id, event.severity, personId, to.toLowerCase()]);
}

async function hashOf(parts: unknown[]): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(parts))));
  return Array.from(digest.slice(0, 16), (b) => b.toString(16).padStart(2, "0")).join("");
}

type LedgerWrite = { key: string; event: string; sub?: string };
const serverHeaders = (serverKey: string) => {
  const headers: Record<string, string> = { apikey: serverKey, "Content-Type": "application/json" };
  // Older service_role keys are JWTs and also go in Authorization; the newer sb_secret_ ones don't.
  if (!serverKey.startsWith("sb_")) headers.Authorization = `Bearer ${serverKey}`;
  return headers;
};

async function recordSent(userId: string, serverKey: string, key: string, event: AlertEvent, sentAt: number, ledger: Map<string, LedgerEntry>): Promise<void> {
  return recordMany(userId, serverKey, [{ key, event: event.id }], sentAt, ledger);
}

async function recordMany(userId: string, serverKey: string, writes: LedgerWrite[], sentAt: number, ledger: Map<string, LedgerEntry>): Promise<void> {
  const change: Obj = {};
  for (const w of writes) change[w.key] = w.sub ? { e: w.event, t: sentAt, s: w.sub } : { e: w.event, t: sentAt };
  // Setting a key to null deletes it. Two days is past every cooldown in use.
  for (const [old, entry] of ledger) if (!(old in change) && sentAt - entry.sentAt > 48 * HOUR) change[old] = null;
  const headers = serverHeaders(serverKey);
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

async function sendEmail(apiKey: string, idempotencyKey: string, payload: string, endpoint = "emails"): Promise<"sent" | "in_progress"> {
  const deadline = Date.now() + TOTAL_MS;
  let failure = new AlertError(502, "The email service isn't responding, so the email couldn't be confirmed. Please try again.");
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    let wait = 0;
    try {
      const response = await fetch(`https://api.resend.com/${endpoint}`, {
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

// ---- shared email layout ----------------------------------------------------------

type EmailParts = { subject: string; greeting: string; lead: string; sections: { heading: string; items: string[] }[]; boxed: string; after: string; footer: string };
function composeEmail(p: EmailParts): Message {
  const e = escapeHtml;
  const text = [p.greeting, p.lead, ...p.sections.map((s) => `${s.heading.toUpperCase()}\n${s.items.map((i) => `- ${i}`).join("\n")}`), p.boxed, p.after, `--\n${p.footer}`].filter(Boolean).join("\n\n");
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.5;color:#1f2937;max-width:560px">`
    + `<p style="margin:0 0 12px">${e(p.greeting)}</p>`
    + `<p style="margin:0 0 20px;font-size:18px"><strong>${e(p.lead)}</strong></p>`
    + p.sections.map((s) => `<p style="margin:0 0 6px;font-weight:bold;color:#9a3412">${e(s.heading)}</p>`
      + `<ul style="margin:0 0 18px;padding-left:22px">${s.items.map((i) => `<li style="margin:0 0 4px">${e(i)}</li>`).join("")}</ul>`).join("")
    + `<p style="margin:0 0 16px;padding:12px 14px;background:#fef2f2;border-left:4px solid #dc2626"><strong>${e(p.boxed)}</strong></p>`
    + (p.after ? `<p style="margin:0 0 20px">${e(p.after)}</p>` : "")
    + `<p style="margin:0;font-size:13px;color:#6b7280">${e(p.footer)}</p></div>`;
  return { subject: p.subject, text, html };
}

const EMERGENCY = "In an emergency, call 911 and follow instructions from local officials.";
const pacificTime = (ms: number) => new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" }).format(ms);
const sendFrom = () => (Deno.env.get("CAREGIVER_FROM_EMAIL") ?? "").trim() || "ReadyCA <onboarding@resend.dev>";
const resendKey = () => (Deno.env.get("RESEND_API_KEY") ?? "").trim();

/** Everyone a household names with an email address: each person's caregiver, then contacts. */
function householdRecipients(profile: Obj, ids: string[]): Recipient[] {
  const out = new Map<string, Recipient>();
  for (const id of ids) {
    const c = caregiverOf(profile, id);
    const to = text(c.email);
    if (isEmail(to) && !out.has(to.toLowerCase())) out.set(to.toLowerCase(), { to, name: displayName(c.name) });
  }
  for (const contact of (Array.isArray(profile.contacts) ? profile.contacts : []).map(obj)) {
    const to = text(contact.detail);
    if (isEmail(to) && !out.has(to.toLowerCase())) out.set(to.toLowerCase(), { to, name: displayName(contact.name) });
  }
  return [...out.values()].slice(0, MAX_RECIPIENTS);
}
/** One check-in or fire alert goes to at most this many people. */
const MAX_RECIPIENTS = 8;

// ---- check-ins ------------------------------------------------------------------------

// CHANGE 35: "We're safe" check-ins. One tap emails every caregiver and every contact with an
// email address. The wording is fixed per status (no free text), so it can't be used to send
// arbitrary messages, and a repeat of the same status within 10 minutes is ignored.
const CHECKIN: Record<CheckinStatus, { label: string; meaning: string }> = {
  leaving: { label: "We're leaving now", meaning: "They're evacuating now and may be hard to reach while they're on the road." },
  safe: { label: "We're safe", meaning: "They're letting you know they're safe." },
  arrived: { label: "We've arrived", meaning: "They've reached their evacuation destination." },
};
const CHECKIN_COOLDOWN_MS = 10 * 60_000;
const MAX_CHECKINS_PER_DAY = 6;

function checkinEmail(account: string, status: CheckinStatus, at: number, r: Recipient): Message {
  const s = CHECKIN[status];
  return composeEmail({
    subject: `${account} checked in: ${s.label}`,
    greeting: r.name ? `Hi ${r.name},` : "Hi,",
    lead: `${account} checked in on ReadyCA at ${pacificTime(at)}: "${s.label}."`,
    sections: [
      { heading: "What this means", items: [s.meaning, "This is a message from them, not an official alert."] },
      { heading: "What you can do", items: [
        status === "leaving" ? `Wait to call ${account} until they've stopped driving.` : `Call or text ${account} when you can.`,
        "Follow official instructions for your own area.",
      ] },
    ],
    boxed: EMERGENCY,
    after: "",
    footer: `Sent because ${account} listed you as a caregiver or emergency contact in ReadyCA.`,
  });
}

async function sendCheckin(account: Account, status: CheckinStatus, token: string, publicKey: string, serverKey: string) {
  const apiKey = resendKey();
  if (!apiKey || !serverKey) throw new AlertError(503, "Check-in email isn't set up yet.");
  const profile = await getProfile(account, token, publicKey);
  const ids = ["owner", ...membersOf(profile).map((m) => text(m.id)).filter(Boolean)];
  const recipients = householdRecipients(profile, ids);
  if (!recipients.length) throw new AlertError(422, "Add a caregiver email, or a contact with an email address, first.");

  const now = Date.now();
  const ledger = readLedger(account.appMetadata);
  const checkins = [...ledger.values()].filter((e) => e.event === "checkin");
  const same = checkins.filter((e) => e.sub === status).sort((a, b) => b.sentAt - a.sentAt)[0];
  if (same && now - same.sentAt < CHECKIN_COOLDOWN_MS) {
    return { status: "already_sent", sentAt: new Date(same.sentAt).toISOString(), recipients: recipients.length, message: "This check-in was sent a few minutes ago, so it wasn't sent again." };
  }
  if (checkins.filter((e) => now - e.sentAt < 24 * HOUR).length >= MAX_CHECKINS_PER_DAY) throw new AlertError(429, `You can send ${MAX_CHECKINS_PER_DAY} check-ins in 24 hours. Please call or text instead.`);

  const name = displayName(account.name) || "A ReadyCA user";
  const userHash = await hashOf([account.id, "checkin", status]);
  // Taps at the same moment share this key, so Resend sends the batch once.
  const idempotencyKey = `checkin/${userHash}/${same?.sentAt ?? 0}`;
  const payload = JSON.stringify(recipients.map((r) => ({ from: sendFrom(), to: [r.to], reply_to: account.email, ...checkinEmail(name, status, now, r) })));
  if (await sendEmail(apiKey, idempotencyKey, payload, "emails/batch") === "in_progress") {
    return { status: "in_progress", sentAt: null, recipients: recipients.length, message: "This check-in is already being sent." };
  }
  const sentAt = Date.now();
  await recordMany(account.id, serverKey, [{ key: LEDGER_PREFIX + await hashOf([account.id, "checkin", status, sentAt]), event: "checkin", sub: status }], sentAt, ledger);
  return { status: "sent", sentAt: new Date(sentAt).toISOString(), recipients: recipients.length, message: recipients.length === 1 ? "Check-in sent to 1 person." : `Check-in sent to ${recipients.length} people.` };
}

// ---- scheduled fire check -------------------------------------------------------------

// CHANGE 36: Run by Supabase Cron every 30 minutes. For each household that turned on fire alerts
// for a caregiver, it compares the latest NASA satellite detections with the saved alert point and
// radius, and emails those caregivers. A caregiver hears about the same level at most once in its
// cooldown: "watch" (inside the radius) once a day, "near" (within 15 miles) every 6 hours.
const NEAR_MILES = 15;
const FIRE_COOLDOWN = { watch: 24 * HOUR, near: 6 * HOUR };
type FireLevel = keyof typeof FIRE_COOLDOWN;
type Detection = { lat: number; lng: number; acquiredAt: string | null; place: string; note: string };

function milesBetween(a: [number, number], b: [number, number]) {
  const rad = Math.PI / 180, dLat = (b[0] - a[0]) * rad, dLng = (b[1] - a[1]) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin(dLng / 2) ** 2;
  return 3958.8 * 2 * Math.asin(Math.sqrt(h));
}
function directionTo(a: [number, number], b: [number, number]) {
  const rad = Math.PI / 180;
  const y = Math.sin((b[1] - a[1]) * rad) * Math.cos(b[0] * rad);
  const x = Math.cos(a[0] * rad) * Math.sin(b[0] * rad) - Math.sin(a[0] * rad) * Math.cos(b[0] * rad) * Math.cos((b[1] - a[1]) * rad);
  const deg = (Math.atan2(y, x) / rad + 360) % 360;
  return ["N", "NE", "E", "SE", "S", "SW", "W", "NW"][Math.round(deg / 45) % 8];
}

/** The latest detections, from this project's own firms-california function. */
async function loadDetections(publicKey: string): Promise<Detection[]> {
  let response: Response;
  try {
    response = await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/firms-california`, { headers: { apikey: publicKey, Authorization: `Bearer ${publicKey}` }, signal: AbortSignal.timeout(30_000) });
  } catch {
    throw new AlertError(503, "Fire data couldn't be reached.");
  }
  const body = obj(await response.json().catch(() => null));
  if (!response.ok || !Array.isArray(body.detections)) throw new AlertError(503, `Fire data couldn't be loaded (HTTP ${response.status}).`);
  // CHANGE 38: Only detections that could be a threat: near a wildfire that isn't contained, or
  // unexplained. Planned burns, contained fires and steady industrial heat don't email anyone
  // (see _shared/fireTriage.ts). Detections without a kind (an older firms-california) all count.
  const threat = (k: unknown) => k === undefined || k === "wildfire" || k === "unexplained";
  return body.detections.map(obj).filter((d) => typeof d.latitude === "number" && typeof d.longitude === "number" && threat(d.kind))
    .map((d) => ({ lat: d.latitude as number, lng: d.longitude as number, acquiredAt: typeof d.acquiredAt === "string" ? d.acquiredAt : null, place: displayName(obj(d.nearest).name), note: d.kind === "wildfire" ? text(d.note) : "" }));
}

type WatchRow = { userId: string; point: [number, number]; radius: number; profile: Obj };
async function watchedHouseholds(serverKey: string): Promise<WatchRow[]> {
  const response = await supabaseFetch("/rest/v1/household_profiles?select=user_id,profile&profile->alertPoint=not.is.null&limit=5000", { headers: serverHeaders(serverKey) });
  if (!response.ok) throw new AlertError(503, `Households couldn't be read (HTTP ${response.status}).`);
  const rows: unknown = await response.json().catch(() => null);
  const out: WatchRow[] = [];
  for (const row of (Array.isArray(rows) ? rows : []).map(obj)) {
    const profile = obj(row.profile);
    const p = obj(profile.alertPoint);
    if (typeof p.lat !== "number" || typeof p.lng !== "number") continue;
    const radius = Number(obj(profile.preferences).fireRadiusMiles);
    out.push({ userId: text(row.user_id), point: [p.lat, p.lng], radius: Number.isFinite(radius) && radius > 0 ? Math.min(radius, 100) : 50, profile });
  }
  return out;
}

/** Caregivers who opted in, each with the people they look after. */
function fireWatchers(profile: Obj, ownerName: string): (Recipient & { people: string[] })[] {
  const out = new Map<string, Recipient & { people: string[] }>();
  const people: [string, string][] = [["owner", ownerName], ...membersOf(profile).map((m): [string, string] => [text(m.id), displayName(m.name) || "a household member"])];
  for (const [id, label] of people) {
    const c = caregiverOf(profile, id);
    const to = text(c.email);
    if (c.fireAlerts !== true || !isEmail(to)) continue;
    const key = to.toLowerCase();
    const entry = out.get(key) ?? { to, name: displayName(c.name), people: [] };
    entry.people.push(label);
    out.set(key, entry);
  }
  return [...out.values()].slice(0, MAX_RECIPIENTS);
}

async function getAccountById(userId: string, serverKey: string): Promise<Account | null> {
  const response = await supabaseFetch(`/auth/v1/admin/users/${encodeURIComponent(userId)}`, { headers: serverHeaders(serverKey) });
  if (!response.ok) return null;
  const user = obj(await response.json().catch(() => null));
  if (!text(user.id) || !text(user.email)) return null;
  const meta = obj(user.user_metadata);
  return { id: text(user.id), email: text(user.email), name: text(meta.full_name) || text(meta.name), appMetadata: obj(user.app_metadata) };
}

const listNames = (names: string[]) => names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;

function fireEmail(account: string, w: Recipient & { people: string[] }, level: FireLevel, miles: number, dir: string, d: Detection, radius: number, approximate: boolean): Message {
  const where = `${Math.max(1, Math.round(miles))} miles ${dir} of ${account}'s home${approximate ? " (measured from their city)" : ""}`;
  const others = w.people.filter((p) => p !== account);
  return composeEmail({
    subject: level === "near" ? `Fire detected ${Math.round(miles)} mi from ${account}'s home` : `Fire activity within ${radius} mi of ${account}'s home`,
    greeting: w.name ? `Hi ${w.name},` : "Hi,",
    lead: `A NASA satellite detected fire activity about ${where}${d.place ? `, near ${d.place}` : ""}${d.acquiredAt ? `, at ${pacificTime(Date.parse(d.acquiredAt))}` : ""}.${d.note ? ` It's ${d.note.charAt(0).toLowerCase()}${d.note.slice(1)}.` : ""}`,
    sections: [
      { heading: "What this means", items: [
        others.length ? `You're the emergency caregiver for ${listNames(w.people)} in ReadyCA.` : `You're ${account}'s emergency caregiver in ReadyCA.`,
        "This is not an evacuation order. Satellites detect heat, which can also be a controlled burn.",
      ] },
      { heading: "What you can do", items: [
        `Check in with ${account} and make sure they know about it.`,
        "Check evacuation orders for their area at protect.genasys.com.",
        "See named fires and containment at fire.ca.gov/incidents.",
      ] },
    ],
    boxed: EMERGENCY,
    after: "",
    footer: `${account} turned on these alerts in ReadyCA and can turn them off at any time.`,
  });
}

async function runFireWatch(publicKey: string, serverKey: string) {
  const apiKey = resendKey();
  if (!apiKey || !serverKey) throw new AlertError(503, "RESEND_API_KEY or the Supabase server key is missing.");
  const [detections, households] = await Promise.all([loadDetections(publicKey), watchedHouseholds(serverKey)]);
  const summary = { detections: detections.length, households: households.length, alerted: 0, emails: 0, skipped: 0, failed: 0 };
  for (const h of households) {
    if (!fireWatchers(h.profile, "x").length) continue; // nobody opted in: skip before any lookup
    let nearest: { d: Detection; miles: number } | null = null;
    for (const d of detections) {
      const miles = milesBetween(h.point, [d.lat, d.lng]);
      if (miles <= h.radius && (!nearest || miles < nearest.miles)) nearest = { d, miles };
    }
    if (!nearest) continue;
    const level: FireLevel = nearest.miles <= NEAR_MILES ? "near" : "watch";
    const account = await getAccountById(h.userId, serverKey);
    if (!account) { summary.failed++; continue; }
    const name = displayName(account.name) || "A ReadyCA user";
    const ledger = readLedger(account.appMetadata);
    const now = Date.now();
    const due: (Recipient & { people: string[]; key: string })[] = [];
    for (const w of fireWatchers(h.profile, name)) {
      const key = LEDGER_PREFIX + await hashOf([account.id, "fire", level, w.to.toLowerCase()]);
      const last = ledger.get(key)?.sentAt ?? 0;
      // After a "near" email, skip the milder "watch" one for a day.
      const nearKey = LEDGER_PREFIX + await hashOf([account.id, "fire", "near", w.to.toLowerCase()]);
      const recentNear = level === "watch" && now - (ledger.get(nearKey)?.sentAt ?? 0) < 24 * HOUR;
      if (now - last < FIRE_COOLDOWN[level] || recentNear) { summary.skipped++; continue; }
      due.push({ ...w, key });
    }
    if (!due.length) continue;
    const approximate = obj(h.profile.alertPoint).approximate === true;
    const dir = directionTo(h.point, [nearest.d.lat, nearest.d.lng]);
    const bucket = Math.floor(now / FIRE_COOLDOWN[level]);
    const idempotencyKey = `fire-${level}/${await hashOf([account.id, due.map((w) => w.to.toLowerCase()).sort()])}/${bucket}`;
    const payload = JSON.stringify(due.map((w) => ({ from: sendFrom(), to: [w.to], reply_to: account.email, ...fireEmail(name, w, level, nearest!.miles, dir, nearest!.d, h.radius, approximate) })));
    try {
      if (await sendEmail(apiKey, idempotencyKey, payload, "emails/batch") === "in_progress") continue;
    } catch (error) {
      console.error(`[caregiver-alert] fire alert failed: ${error instanceof Error ? error.message : "unknown"}`);
      summary.failed++;
      continue;
    }
    await recordMany(account.id, serverKey, due.map((w) => ({ key: w.key, event: "fire", sub: level })), Date.now(), ledger);
    summary.alerted++;
    summary.emails += due.length;
  }
  console.log(`[caregiver-alert] fire check: ${JSON.stringify(summary)}`);
  return summary;
}

/** Compares secrets without leaking how much of them matched through timing. */
function sameSecret(a: string, b: string) {
  const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json(405, { error: "Method not allowed." });
  try {
    const publicKey = supabaseKey("SUPABASE_PUBLISHABLE_KEYS", "SUPABASE_ANON_KEY");
    const serverKey = supabaseKey("SUPABASE_SECRET_KEYS", "SUPABASE_SERVICE_ROLE_KEY");
    // CHANGE 37: The scheduled fire check identifies itself with a shared secret, not a user.
    const cronSecret = req.headers.get("x-cron-secret");
    if (cronSecret !== null) {
      const expected = (Deno.env.get("CAREGIVER_CRON_SECRET") ?? "").trim();
      if (expected.length < 16 || !sameSecret(cronSecret.trim(), expected)) return json(401, { error: "Not allowed." });
      return json(200, await runFireWatch(publicKey, serverKey));
    }
    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
    const account = await getAccount(token, publicKey);
    const request = await readRequest(req);
    if (request.kind === "checkin") return json(200, await sendCheckin(account, request.status, token, publicKey, serverKey));
    const recipient = await getRecipient(account, request.personId, token, publicKey);
    return json(200, await sendAlert(DESIGNATION, account, request.personId, recipient, serverKey));
  } catch (error) {
    if (error instanceof AlertError) return json(error.status, { error: error.message });
    console.error(`[caregiver-alert] ${error instanceof Error ? error.message : "unknown error"}`);
    return json(500, { error: "Unexpected error while emailing the caregiver." });
  }
});
