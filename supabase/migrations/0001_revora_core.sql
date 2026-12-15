-- =====================================================================
-- REVORA · Supabase migration 0001 · roles, proposals, reviews, preferences
-- Run once in the Supabase SQL editor (or `supabase db push`). Idempotent.
--
-- Security model
--   * Every table has row-level security ON. Access exists only through the policies below.
--   * Application roles live in public.user_roles, which no client role (anon, authenticated)
--     can read or write. They reach tokens only through the Custom Access Token Hook, as the
--     top-level claim `revora_roles`. user_metadata (user-editable) is never consulted.
--   * Proposals and reviews are append-only: there are no UPDATE or DELETE policies or grants.
--   * Anyone may read proposals and reviews (the public demo is read-only).
--   * Inserts carry the caller's own token: author_id / reviewer_id must equal auth.uid(), so a
--     user can never write as someone else, and the backend holds no secret key.
-- =====================================================================

-- 1 · Application roles (managed by an administrator in the SQL editor only)
create table if not exists public.user_roles (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  role       text not null check (role in ('viewer', 'analyst', 'semantic_model_editor', 'administrator')),
  granted_at timestamptz not null default now()
);
alter table public.user_roles enable row level security;
revoke all on table public.user_roles from anon, authenticated, public;
grant select on table public.user_roles to supabase_auth_admin;
drop policy if exists "auth hook reads roles" on public.user_roles;
create policy "auth hook reads roles" on public.user_roles
  as permissive for select to supabase_auth_admin using (true);

-- 2 · Custom Access Token Hook: adds revora_roles to every access token. A signed-in user with
--     no row gets ["viewer"]. Enable it in Authentication → Hooks (Customize Access Token).
create or replace function public.revora_access_token_hook(event jsonb)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  claims jsonb;
  granted text;
begin
  select ur.role into granted from public.user_roles ur where ur.user_id = (event ->> 'user_id')::uuid;
  claims := coalesce(event -> 'claims', '{}'::jsonb);
  claims := jsonb_set(claims, '{revora_roles}', jsonb_build_array(coalesce(granted, 'viewer')));
  return jsonb_set(event, '{claims}', claims);
end;
$$;
grant usage on schema public to supabase_auth_admin;
grant execute on function public.revora_access_token_hook(jsonb) to supabase_auth_admin;
revoke execute on function public.revora_access_token_hook(jsonb) from authenticated, anon, public;

-- Role check used by the policies: reads the verified token, never user_metadata.
create or replace function public.revora_has_role(wanted text[])
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce((auth.jwt() -> 'revora_roles') ?| wanted, false);
$$;

-- 3 · Proposals: immutable proposed versions of Ossie models
create table if not exists public.proposals (
  id            text primary key check (id ~ '^prop_[0-9a-f]{16}$'),
  root_model_id text not null check (char_length(root_model_id) between 1 and 300),
  parent_id     text not null check (char_length(parent_id) between 1 and 300),
  parent_sha256 text not null check (parent_sha256 ~ '^[0-9a-f]{64}$'),
  sha256        text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  yaml_text     text not null check (octet_length(yaml_text) <= 262144),
  author_id     uuid not null references auth.users (id),
  message       text not null default '' check (char_length(message) <= 500),
  generation    integer not null check (generation >= 1),
  validation    jsonb not null,
  created_at    timestamptz not null default now(),
  unique (parent_id, sha256)
);
alter table public.proposals enable row level security;
revoke all on table public.proposals from anon, authenticated, public;
grant select on table public.proposals to anon, authenticated;
grant insert on table public.proposals to authenticated;
drop policy if exists "proposals are public" on public.proposals;
create policy "proposals are public" on public.proposals
  for select to anon, authenticated using (true);
drop policy if exists "editors propose as themselves" on public.proposals;
create policy "editors propose as themselves" on public.proposals
  for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and public.revora_has_role(array['semantic_model_editor', 'administrator'])
  );

-- 4 · Reviews: append-only decisions; the latest one is the proposal's review state
create table if not exists public.proposal_reviews (
  id          bigint generated always as identity primary key,
  proposal_id text not null references public.proposals (id),
  decision    text not null check (decision in ('approved', 'changes_requested', 'rejected')),
  comment     text not null default '' check (char_length(comment) <= 1000),
  reviewer_id uuid not null references auth.users (id),
  created_at  timestamptz not null default now()
);
create index if not exists proposal_reviews_proposal on public.proposal_reviews (proposal_id, created_at);
alter table public.proposal_reviews enable row level security;
revoke all on table public.proposal_reviews from anon, authenticated, public;
grant select on table public.proposal_reviews to anon, authenticated;
grant insert (proposal_id, decision, comment, reviewer_id) on table public.proposal_reviews to authenticated;
drop policy if exists "reviews are public" on public.proposal_reviews;
create policy "reviews are public" on public.proposal_reviews
  for select to anon, authenticated using (true);
drop policy if exists "administrators review others' proposals" on public.proposal_reviews;
create policy "administrators review others' proposals" on public.proposal_reviews
  for insert to authenticated
  with check (
    reviewer_id = (select auth.uid())
    and public.revora_has_role(array['administrator'])
    and not exists (
      select 1 from public.proposals p where p.id = proposal_id and p.author_id = (select auth.uid())
    )
  );

-- 5 · Preferences: each user reads and writes only their own row
create table if not exists public.user_preferences (
  user_id       uuid primary key references auth.users (id) on delete cascade,
  theme         text not null default 'system' check (theme in ('light', 'dark', 'system')),
  explorer_mode text not null default 'simple' check (explorer_mode in ('simple', 'explore', 'expert')),
  updated_at    timestamptz not null default now()
);
alter table public.user_preferences enable row level security;
revoke all on table public.user_preferences from anon, authenticated, public;
grant select, insert, update (theme, explorer_mode, updated_at) on table public.user_preferences to authenticated;
drop policy if exists "own preferences: read" on public.user_preferences;
create policy "own preferences: read" on public.user_preferences
  for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "own preferences: create" on public.user_preferences;
create policy "own preferences: create" on public.user_preferences
  for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "own preferences: change" on public.user_preferences;
create policy "own preferences: change" on public.user_preferences
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
