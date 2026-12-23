import { useState, type FormEvent } from "react";
import { supabase, supabaseConfigured } from "./lib/supabase";
import { appRoot } from "./lib/router";
import logo from "./assets/CAReady128x.png";

const MIN_PASSWORD = 8;

// CHANGE 32: TEMPORARY test login. Typing test / test on the sign-in form signs in to a shared
// test account. Supabase needs a real email format and a longer password, so the form swaps them
// in. These values are public (they ship to every browser): keep no real data in that account.
// To turn this off, delete this block and its use in submit(), and delete the user in Supabase.
const TEST_LOGIN = { typed: "test", email: "test@example.com", password: "readyca-test-login" };
const resolveLogin = (email: string, password: string) =>
  email.trim().toLowerCase() === TEST_LOGIN.typed && password === TEST_LOGIN.typed ? { email: TEST_LOGIN.email, password: TEST_LOGIN.password } : { email, password };

/** Where password-reset emails send people back to: the app root, which finishes the reset. */
const resetRedirect = () => appRoot();

// Rough strength hint shown while typing a new password (guidance only, not a gate beyond length).
function strength(pw: string): { label: string; tone: "weak" | "ok" | "strong" } {
  const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(pw)).length;
  if (pw.length < MIN_PASSWORD) return { label: `At least ${MIN_PASSWORD} characters`, tone: "weak" };
  if (pw.length >= 12 && kinds >= 3) return { label: "Strong password", tone: "strong" };
  return { label: kinds >= 2 ? "Good. Longer is stronger." : "Add numbers or symbols to make it stronger", tone: "ok" };
}

// New-password form shared by the reset screen and Settings → Change password. Requires the
// person to be signed in (a recovery link signs them in), then updates their password.
export function NewPasswordForm({ submitLabel, onDone }: { submitLabel: string; onDone?: () => void }) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{ tone: "error" | "info"; text: string } | null>(null);
  const hint = strength(password);
  const mismatch = confirm.length > 0 && confirm !== password;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    if (password.length < MIN_PASSWORD) { setMessage({ tone: "error", text: `Use at least ${MIN_PASSWORD} characters.` }); return; }
    if (password !== confirm) { setMessage({ tone: "error", text: "The passwords don't match." }); return; }
    setLoading(true); setMessage(null);
    const { error } = await supabase.auth.updateUser({ password });
    setLoading(false);
    if (error) {
      // An expired or already-used recovery link leaves no session to update.
      const expired = /session|jwt|auth/i.test(error.message) && !/same|different/i.test(error.message);
      setMessage({ tone: "error", text: expired ? "This reset link has expired. Request a new one from the sign-in page." : error.message });
      return;
    }
    setPassword(""); setConfirm("");
    setMessage({ tone: "info", text: "Password updated." });
    onDone?.();
  };

  return <form className="password-form" onSubmit={submit}>
    <label>New password
      <span className="password-field"><input type={show ? "text" : "password"} required minLength={MIN_PASSWORD} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)}/>
        <button type="button" className="text-button" onClick={() => setShow(!show)} aria-pressed={show}>{show ? "Hide" : "Show"}</button></span>
    </label>
    {password && <span className={`password-hint ${hint.tone}`}>{hint.label}</span>}
    <label>Confirm new password<input type={show ? "text" : "password"} required autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} aria-invalid={mismatch}/></label>
    {mismatch && <span className="password-hint weak">The passwords don't match yet.</span>}
    {message && <div className={`auth-message ${message.tone}`} role={message.tone === "error" ? "alert" : "status"}>{message.text}</div>}
    <button className="btn btn-primary" type="submit" disabled={loading || !supabaseConfigured || password.length < MIN_PASSWORD || password !== confirm}><span>{loading ? "Saving…" : submitLabel}</span></button>
  </form>;
}

function AuthShell({ children }: { children: React.ReactNode }) {
  return <div className="auth-page" role="main"><div className="auth-card">
    <div className="brand"><img className="brand-mark brand-logo" src={logo} alt="" width={38} height={38}/><div><b>ReadyCA</b><small>WILDFIRE READINESS</small></div></div>
    {children}
  </div></div>;
}

// Shown after someone opens a password-reset email link (Supabase signs them in for this).
export function ResetPassword({ email, onDone }: { email: string | null; onDone: () => void }) {
  const [done, setDone] = useState(false);
  return <AuthShell>
    <h1>{done ? "Password updated" : "Set a new password"}</h1>
    <p>{done ? "You're signed in with your new password." : `Choose a new password${email ? ` for ${email}` : ""}.`}</p>
    {done ? <button className="btn btn-primary" type="button" onClick={onDone}><span>Continue to ReadyCA</span></button>
      : <NewPasswordForm submitLabel="Save new password" onDone={() => setDone(true)}/>}
  </AuthShell>;
}

function Auth({ initialMode = "signin", onBack }: { initialMode?: "signin" | "signup"; onBack: () => void }) {
  const [mode, setMode] = useState<"signin" | "signup" | "forgot">(initialMode);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{ tone: "error" | "info"; text: string } | null>(null);
  const switchTo = (next: typeof mode) => { setMode(next); setMessage(null); };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    setLoading(true);
    setMessage(null);
    if (mode === "forgot") {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: resetRedirect() });
      // Same message whether or not the account exists, so the form can't reveal who's registered.
      if (error && !/not found|no user/i.test(error.message)) setMessage({ tone: "error", text: error.message });
      else setMessage({ tone: "info", text: `If an account exists for ${email.trim()}, we've sent a link to reset your password. It may take a minute; check your spam folder too.` });
    } else if (mode === "signup") {
      // full_name is stored on the account and read by userFromSession() in lib/currentUser.ts.
      const { data, error } = await supabase.auth.signUp({ email, password, options: { data: { full_name: name.trim().replace(/\s+/g, " ") } } });
      if (error) setMessage({ tone: "error", text: error.message });
      // With email confirmation on, Supabase returns a user but no session yet.
      else if (!data.session) setMessage({ tone: "info", text: "Check your email for a confirmation link, then sign in." });
    } else {
      const { error } = await supabase.auth.signInWithPassword(resolveLogin(email, password));
      if (error) setMessage({ tone: "error", text: error.message });
    }
    setLoading(false);
  };

  const title = mode === "signin" ? "Welcome back" : mode === "signup" ? "Create your account" : "Reset your password";
  const copy = mode === "signin" ? "Sign in to pick up your readiness plan where you left off." : mode === "signup" ? "Save your household plan and progress across devices." : "Enter your account email and we'll send you a link to choose a new password.";
  return <div className="auth-page" role="main">
    <form className="auth-card" onSubmit={submit}>
      <div className="brand"><img className="brand-mark brand-logo" src={logo} alt="" width={38} height={38}/><div><b>ReadyCA</b><small>WILDFIRE READINESS</small></div></div>
      <h1>{title}</h1>
      <p>{copy}</p>
      {!supabaseConfigured && <div className="auth-message error">Login isn't connected yet. Add your Supabase URL and anon key to <code>.env.local</code> and restart the dev server.</div>}
      {mode === "signup" && <label>Your name<input type="text" required maxLength={60} autoComplete="name" value={name} onChange={e => setName(e.target.value)}/></label>}
      {/* CHANGE 33: Sign-in allows plain text and 4 characters so "test" can be typed. Sign-up and password reset stay strict. */}
      <label>Email<input type={mode === "signin" ? "text" : "email"} inputMode="email" autoCapitalize="none" required autoComplete="email" value={email} onChange={e => setEmail(e.target.value)}/></label>
      {mode !== "forgot" && <label>Password<input type="password" required minLength={mode === "signin" ? 4 : 6} autoComplete={mode === "signin" ? "current-password" : "new-password"} value={password} onChange={e => setPassword(e.target.value)}/></label>}
      {mode === "signin" && <button type="button" className="text-button forgot-link" onClick={() => switchTo("forgot")}>Forgot password?</button>}
      {message && <div className={`auth-message ${message.tone}`} role={message.tone === "error" ? "alert" : "status"}>{message.text}</div>}
      <button className="btn btn-primary" type="submit" disabled={loading || !supabaseConfigured}><span>{loading ? "Please wait…" : mode === "signin" ? "Sign in" : mode === "signup" ? "Create account" : "Send reset link"}</span></button>
      {mode === "forgot"
        ? <button type="button" className="text-button" onClick={() => switchTo("signin")}>Back to sign in</button>
        : <button type="button" className="text-button" onClick={() => switchTo(mode === "signin" ? "signup" : "signin")}>{mode === "signin" ? "New here? Create an account" : "Already have an account? Sign in"}</button>}
      <button type="button" className="text-button" onClick={onBack}>← Back</button>
    </form>
  </div>;
}

export default Auth;
