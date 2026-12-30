// Shared households (supabase/sharing.sql): invite family members to view or edit this
// household's plan, and open households others shared with you.

import { createContext, useContext } from "react";
import { supabase } from "./supabase";
import { deviceKey } from "./deviceStorage";
import { appRoot } from "./router";

export type Access = "viewer" | "editor";
/** A household someone else owns and shared with the signed-in person. */
export type SharedHousehold = { ownerId: string; ownerName: string; ownerEmail: string; role: Access };
export type HouseholdPerson = { id: string; name: string; email: string; role: Access; since: string };
export type Invite = { code: string; role: Access; expiresAt: string };

export const NOT_SET_UP = "Sharing isn't set up on this site yet. Run supabase/sharing.sql in the Supabase SQL Editor to turn it on.";

type DbError = { code?: string; message?: string; status?: number } | null;
/** Turns database errors into something a person can act on. */
function explain(error: DbError, fallback: string): string {
  if (!error) return fallback;
  // The table or function doesn't exist yet (sharing.sql hasn't been run).
  if (error.code === "PGRST202" || error.code === "PGRST205" || error.code === "42P01" || error.code === "42883") return NOT_SET_UP;
  if (error.code === "P0002" || error.code === "22023" || error.code === "28000") return error.message ?? fallback; // our own messages
  if (error.code === "42501") return "You don't have permission to do that.";
  return fallback;
}
const access = (v: unknown): Access => (v === "editor" ? "editor" : "viewer");
const need = () => { if (!supabase) throw new Error("Sharing needs an account service."); return supabase; };

export async function sharedWithMe(): Promise<SharedHousehold[]> {
  const { data, error } = await need().rpc("households_shared_with_me");
  if (error) throw new Error(explain(error, "Couldn't load the households shared with you."));
  return (Array.isArray(data) ? data : []).map((r) => ({ ownerId: String(r.household_owner), ownerName: String(r.owner_name ?? ""), ownerEmail: String(r.owner_email ?? ""), role: access(r.access) }));
}

export async function myHouseholdPeople(): Promise<HouseholdPerson[]> {
  const { data, error } = await need().rpc("my_household_people");
  if (error) throw new Error(explain(error, "Couldn't load who you've shared with."));
  return (Array.isArray(data) ? data : []).map((r) => ({ id: String(r.person), name: String(r.person_name ?? ""), email: String(r.person_email ?? ""), role: access(r.access), since: String(r.since ?? "") }));
}

export async function myInvites(): Promise<Invite[]> {
  const { data, error } = await need().from("household_invites").select("code, role, expires_at").gt("expires_at", new Date().toISOString()).order("created_at");
  if (error) throw new Error(explain(error, "Couldn't load your invite links."));
  return (data ?? []).map((r) => ({ code: r.code, role: access(r.role), expiresAt: r.expires_at }));
}

export async function createInvite(role: Access): Promise<Invite> {
  const { data, error } = await need().from("household_invites").insert({ role }).select("code, role, expires_at").single();
  if (error) throw new Error(error.code === "42501" ? "You already have 10 open invite links. Revoke one first." : explain(error, "Couldn't create an invite link."));
  return { code: data.code, role: access(data.role), expiresAt: data.expires_at };
}

export async function revokeInvite(code: string) {
  const { error } = await need().from("household_invites").delete().eq("code", code);
  if (error) throw new Error(explain(error, "Couldn't revoke the link."));
}

export async function setPersonRole(personId: string, role: Access) {
  const { error } = await need().from("household_members").update({ role }).eq("member_id", personId);
  if (error) throw new Error(explain(error, "Couldn't change their access."));
}

/** The owner removes someone, or a member leaves (pass the owner's id). */
export async function removeMembership(ownerId: string, memberId: string) {
  const { error } = await need().from("household_members").delete().eq("owner_id", ownerId).eq("member_id", memberId);
  if (error) throw new Error(explain(error, "Couldn't remove access."));
}

export async function acceptInvite(code: string): Promise<SharedHousehold> {
  const { data, error } = await need().rpc("accept_household_invite", { invite_code: code });
  if (error) throw new Error(explain(error, "Couldn't accept the invite. Try the link again."));
  const r = Array.isArray(data) ? data[0] : null;
  if (!r) throw new Error("Couldn't accept the invite. Try the link again.");
  return { ownerId: String(r.household_owner), ownerName: String(r.owner_name ?? ""), ownerEmail: "", role: access(r.access) };
}

// ---- invite links -------------------------------------------------------------------
const CODE = /^[0-9a-f]{32,128}$/;
const PENDING = deviceKey("invite");
const PENDING_MS = 24 * 3_600_000;
export const inviteLink = (code: string) => `${appRoot()}signin?invite=${code}`;
/** An invite code from the address bar is kept on this device for a day (so it survives signing up
 *  and confirming the email in another tab) and removed from the URL. */
export function captureInvite(): string | null {
  try {
    const url = new URL(window.location.href);
    const code = url.searchParams.get("invite");
    if (code && CODE.test(code)) localStorage.setItem(PENDING, JSON.stringify({ code, at: Date.now() }));
    if (code) { url.searchParams.delete("invite"); window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash); }
  } catch { /* storage unavailable */ }
  return pendingInvite();
}
export function pendingInvite(): string | null {
  try {
    const v = JSON.parse(localStorage.getItem(PENDING) ?? "null");
    if (v && typeof v.code === "string" && CODE.test(v.code) && Date.now() - v.at < PENDING_MS) return v.code;
    localStorage.removeItem(PENDING);
  } catch { /* unreadable */ }
  return null;
}
export const clearPendingInvite = () => { try { localStorage.removeItem(PENDING); } catch { /* unavailable */ } };

// ---- which household this device shows, per account ----------------------------------
// Stored whole, so the right household loads first after a reload; the list from the server then
// corrects the role or name, or switches back if access was removed.
//
// The role isn't trusted from here, since anyone can edit localStorage: a saved choice opens as
// view-only until households_shared_with_me() confirms the role. That's only for what the screen
// offers. What protects the owner's plan is the row level security in supabase/sharing.sql.
const choiceKey = (userId: string) => deviceKey("householdChoice", userId);
export function savedChoice(userId: string): SharedHousehold | null {
  try {
    const v = JSON.parse(localStorage.getItem(choiceKey(userId)) ?? "null");
    return v && typeof v.ownerId === "string" && v.ownerId !== userId ? { ownerId: v.ownerId, ownerName: String(v.ownerName ?? ""), ownerEmail: String(v.ownerEmail ?? ""), role: "viewer" } : null;
  } catch { return null; }
}
export const saveChoice = (userId: string, h: SharedHousehold | null) => { try { if (h) localStorage.setItem(choiceKey(userId), JSON.stringify(h)); else localStorage.removeItem(choiceKey(userId)); } catch { /* unavailable */ } };

// ---- context --------------------------------------------------------------------------
export type SharingState = {
  /** The household on screen when it's someone else's; null for your own. */
  viewing: SharedHousehold | null;
  /** Households shared with you (empty until loaded, or when sharing isn't set up). */
  shared: SharedHousehold[];
  /** Open someone's shared household, or your own (null). */
  open: (h: SharedHousehold | null) => void;
  /** Reload the list after accepting or leaving. */
  refresh: () => void;
};
export const SharingContext = createContext<SharingState>({ viewing: null, shared: [], open: () => {}, refresh: () => {} });
export const useSharing = () => useContext(SharingContext);
