-- Shared households: invite family members to view or edit your household's plan.
-- Run this once, after household.sql: Supabase Dashboard → SQL Editor → New query → paste → Run.
-- Safe to run more than once.
--
-- How it works:
--   * The owner creates an invite (viewer or editor). Its code is a long random string, it works
--     once, and it expires after 7 days.
--   * Whoever opens the link while signed in accepts it through accept_household_invite(), which
--     adds them to household_members. Nobody can add themselves any other way.
--   * Members can read the owner's row in household_profiles; editors can also update it. Only the
--     owner can create the row, delete invites, change roles, or remove people. Members can leave.

-- ---- who has access to whose household -------------------------------------------------
create table if not exists public.household_members (
  owner_id uuid not null references auth.users (id) on delete cascade,
  member_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('viewer', 'editor')),
  created_at timestamptz not null default now(),
  primary key (owner_id, member_id),
  check (owner_id <> member_id)
);
create index if not exists household_members_member_idx on public.household_members (member_id);

-- ---- invite links ---------------------------------------------------------------------
create table if not exists public.household_invites (
  -- 64 hex characters (two random UUIDs): not guessable.
  code text primary key default (replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')) check (length(code) >= 32),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  role text not null check (role in ('viewer', 'editor')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '7 days')
);
create index if not exists household_invites_owner_idx on public.household_invites (owner_id);

alter table public.household_members enable row level security;
alter table public.household_invites enable row level security;

-- Members: the owner sees everyone in their household; a member sees their own memberships.
drop policy if exists "Owners and members can see memberships" on public.household_members;
create policy "Owners and members can see memberships"
  on public.household_members for select
  using (auth.uid() = owner_id or auth.uid() = member_id);

drop policy if exists "Owners can change roles" on public.household_members;
create policy "Owners can change roles"
  on public.household_members for update
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

-- Only the role can change. Without this, an owner could point a membership at any other account.
revoke update on public.household_members from anon, authenticated;
grant update (role) on public.household_members to authenticated;

drop policy if exists "Owners can remove people and members can leave" on public.household_members;
create policy "Owners can remove people and members can leave"
  on public.household_members for delete
  using (auth.uid() = owner_id or auth.uid() = member_id);
-- No insert policy on purpose: people are added only by accept_household_invite().

-- Invites: only the owner sees, creates, and revokes them; at most 10 open at a time, 7 days each.
drop policy if exists "Owners can see their invites" on public.household_invites;
create policy "Owners can see their invites"
  on public.household_invites for select
  using (auth.uid() = owner_id);

drop policy if exists "Owners can create invites" on public.household_invites;
create policy "Owners can create invites"
  on public.household_invites for insert
  with check (
    auth.uid() = owner_id
    and expires_at <= now() + interval '7 days 1 minute'
    and (select count(*) from public.household_invites i where i.owner_id = auth.uid() and i.expires_at > now()) < 10
  );

drop policy if exists "Owners can revoke invites" on public.household_invites;
create policy "Owners can revoke invites"
  on public.household_invites for delete
  using (auth.uid() = owner_id);

-- ---- shared access to the household itself (adds to the policies in household.sql) ------
drop policy if exists "Members can read shared households" on public.household_profiles;
create policy "Members can read shared households"
  on public.household_profiles for select
  using (exists (select 1 from public.household_members m where m.owner_id = household_profiles.user_id and m.member_id = auth.uid()));

drop policy if exists "Editors can update shared households" on public.household_profiles;
create policy "Editors can update shared households"
  on public.household_profiles for update
  using (exists (select 1 from public.household_members m where m.owner_id = household_profiles.user_id and m.member_id = auth.uid() and m.role = 'editor'))
  with check (exists (select 1 from public.household_members m where m.owner_id = household_profiles.user_id and m.member_id = auth.uid() and m.role = 'editor'));

-- A household row can never change owner. Policies are combined with OR, so without this an
-- editor could pass the editor policy on the old row and the owner policy ("auth.uid() = user_id")
-- on a new row with their own id, and take the household over. (A column privilege can't be used
-- instead: the app's upsert writes user_id, unchanged, on every save.)
create or replace function public.keep_household_owner()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if new.user_id is distinct from old.user_id then
    raise exception 'A household can''t be moved to another account.' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists keep_household_owner on public.household_profiles;
create trigger keep_household_owner before update on public.household_profiles
  for each row execute function public.keep_household_owner();

-- ---- functions (they read names from auth.users, which the browser can't) ----------------
-- A display name: the account's full name, else the part of the email before the @.
create or replace function public.household_display_name(u auth.users)
returns text language sql stable set search_path = ''
as $$ select coalesce(nullif(trim(u.raw_user_meta_data->>'full_name'), ''), nullif(trim(u.raw_user_meta_data->>'name'), ''), split_part(u.email::text, '@', 1)) $$;
revoke all on function public.household_display_name(auth.users) from public, anon, authenticated;

-- Accept an invite: single use, not expired, not your own. Returns the household you joined.
create or replace function public.accept_household_invite(invite_code text)
returns table (household_owner uuid, owner_name text, access text)
language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  inv public.household_invites%rowtype;
begin
  if me is null then raise exception 'Sign in to accept this invite.' using errcode = '28000'; end if;
  select * into inv from public.household_invites i where i.code = invite_code and i.expires_at > now() for update;
  if inv.code is null then raise exception 'This invite link is invalid, has expired, or was already used. Ask for a new one.' using errcode = 'P0002'; end if;
  if inv.owner_id = me then raise exception 'This is your own invite link. Send it to the person you want to share with.' using errcode = '22023'; end if;
  delete from public.household_invites i where i.code = inv.code;
  insert into public.household_members (owner_id, member_id, role) values (inv.owner_id, me, inv.role)
    on conflict (owner_id, member_id) do update set role = excluded.role;
  return query select inv.owner_id, public.household_display_name(u), inv.role from auth.users u where u.id = inv.owner_id;
end $$;

-- Households shared with you.
create or replace function public.households_shared_with_me()
returns table (household_owner uuid, owner_name text, owner_email text, access text, since timestamptz)
language sql stable security definer set search_path = ''
as $$
  select m.owner_id, public.household_display_name(u), u.email::text, m.role, m.created_at
  from public.household_members m join auth.users u on u.id = m.owner_id
  where m.member_id = auth.uid()
  order by m.created_at
$$;

-- People you shared your household with.
create or replace function public.my_household_people()
returns table (person uuid, person_name text, person_email text, access text, since timestamptz)
language sql stable security definer set search_path = ''
as $$
  select m.member_id, public.household_display_name(u), u.email::text, m.role, m.created_at
  from public.household_members m join auth.users u on u.id = m.member_id
  where m.owner_id = auth.uid()
  order by m.created_at
$$;

revoke all on function public.accept_household_invite(text) from public, anon;
revoke all on function public.households_shared_with_me() from public, anon;
revoke all on function public.my_household_people() from public, anon;
grant execute on function public.accept_household_invite(text) to authenticated;
grant execute on function public.households_shared_with_me() to authenticated;
grant execute on function public.my_household_people() to authenticated;
