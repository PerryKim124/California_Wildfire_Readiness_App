import { useEffect, useState, type FormEvent } from "react";
import { supabase, supabaseConfigured } from "./lib/supabase";
import { appRoot, navigate } from "./lib/router";
import logo from "./assets/logo-mark.png";

const MIN_PASSWORD = 8;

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

/** Supabase's messages, in plain words that say what to do next. */
function friendlyError(message: string) {
  if (/invalid login credentials/i.test(message)) return "That email and password don't match. Try again, or reset your password.";
  if (/not confirmed/i.test(message)) return "Your email isn't confirmed yet. Open the link we emailed you, then sign in.";
  if (/already registered|already exists/i.test(message)) return "There's already an account with this email. Sign in instead.";
  if (/rate limit|too many|security purposes/i.test(message)) return "Too many attempts. Wait a minute, then try again.";
  if (/fetch|network/i.test(message)) return "Couldn't reach ReadyCA. Check your internet connection and try again.";
  return message;
}

function Auth({ initialMode = "signin", onBack, onGuest }: { initialMode?: "signin" | "signup"; onBack: () => void; onGuest: () => void }) {
  const [mode, setMode] = useState<"signin" | "signup" | "forgot">(initialMode);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{ tone: "error" | "info"; text: string } | null>(null);
  // The address follows the form (/signin or /signup), and what's typed is kept when switching.
  const switchTo = (next: typeof mode) => { setMode(next); setMessage(null); if (next !== "forgot") navigate(next === "signup" ? "/signup" : "/signin", { replace: true, quiet: true }); };
  useEffect(() => { setMode(initialMode); setMessage(null); }, [initialMode]);
  const hint = strength(password);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    setLoading(true);
    setMessage(null);
    if (mode === "forgot") {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: resetRedirect() });
      // Same message whether or not the account exists, so the form can't reveal who's registered.
      if (error && !/not found|no user/i.test(error.message)) setMessage({ tone: "error", text: friendlyError(error.message) });
      else setMessage({ tone: "info", text: `If an account exists for ${email.trim()}, we've sent a link to reset your password. It may take a minute; check your spam folder too.` });
    } else if (mode === "signup") {
      // full_name is stored on the account and read by userFromSession() in lib/currentUser.ts.
      const { data, error } = await supabase.auth.signUp({ email: email.trim(), password, options: { data: { full_name: name.trim().replace(/\s+/g, " ") } } });
      if (error) setMessage({ tone: "error", text: friendlyError(error.message) });
      // With email confirmation on, Supabase returns a user but no session yet.
      else if (!data.session) setMessage({ tone: "info", text: "Check your email for a confirmation link, then sign in." });
    } else {
      const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (error) setMessage({ tone: "error", text: friendlyError(error.message) });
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
      <label>Email<input type="email" required autoComplete="email" value={email} onChange={e => setEmail(e.target.value)}/></label>
      {mode !== "forgot" && <label>Password
        <span className="password-field"><input type={show ? "text" : "password"} required minLength={mode === "signup" ? MIN_PASSWORD : undefined} autoComplete={mode === "signin" ? "current-password" : "new-password"} value={password} onChange={e => setPassword(e.target.value)}/>
          <button type="button" className="text-button" onClick={() => setShow(!show)} aria-label={show ? "Hide password" : "Show password"}>{show ? "Hide" : "Show"}</button></span>
      </label>}
      {mode === "signup" && <span className={`password-hint ${password ? hint.tone : ""}`}>{password ? hint.label : `At least ${MIN_PASSWORD} characters`}</span>}
      {mode === "signin" && <button type="button" className="text-button forgot-link" onClick={() => switchTo("forgot")}>Forgot password?</button>}
      {message && <div className={`auth-message ${message.tone}`} role={message.tone === "error" ? "alert" : "status"}>{message.text}</div>}
      <button className="btn btn-primary" type="submit" disabled={loading || !supabaseConfigured}><span>{loading ? "Please wait…" : mode === "signin" ? "Sign in" : mode === "signup" ? "Create account" : "Send reset link"}</span></button>
      {mode === "forgot"
        ? <button type="button" className="text-button" onClick={() => switchTo("signin")}>Back to sign in</button>
        : <button type="button" className="text-button" onClick={() => switchTo(mode === "signin" ? "signup" : "signin")}>{mode === "signin" ? "New here? Create an account" : "Already have an account? Sign in"}</button>}
      <div className="auth-or"><span>or</span></div>
      <button type="button" className="btn btn-secondary" onClick={onGuest}><span>Explore as guest</span></button>
      <button type="button" className="text-button" onClick={onBack}>← Back to home page</button>
    </form>
  </div>;
}

export default Auth;
