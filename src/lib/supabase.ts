import { createClient } from "@supabase/supabase-js";
import { fetchWithTimeout } from "./network";

// Values come from .env.local (see .env.example). The anon key is safe to ship
// to the browser: row level security in supabase/schema.sql protects the data.
const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const supabaseConfigured = Boolean(url && anonKey);

// Every request gives up after 20 seconds, so a connection that accepts requests but never
// answers can't leave the app waiting forever (loads and saves use shorter limits of their own).
export const supabase = supabaseConfigured ? createClient(url!, anonKey!, { global: { fetch: fetchWithTimeout(20_000) } }) : null;

/** Where supabase-js keeps the session in localStorage ("sb-<project>-auth-token"). */
export const authStorageKey: string | null = supabase
  ? ((supabase.auth as unknown as { storageKey?: string }).storageKey ?? `sb-${new URL(url!).hostname.split(".")[0]}-auth-token`)
  : null;

export type Progress = { score: number; completed_tasks: string[]; household: string[] };

export async function loadProgress(userId: string): Promise<Progress | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.from("readiness_progress").select("score, completed_tasks, household").eq("user_id", userId).maybeSingle();
  if (error) console.error("Could not load progress:", error.message);
  return data;
}

export async function saveProgress(userId: string, progress: Partial<Progress>) {
  if (!supabase) return;
  const { error } = await supabase.from("readiness_progress").upsert({ user_id: userId, ...progress, updated_at: new Date().toISOString() });
  if (error) console.error("Could not save progress:", error.message);
}
