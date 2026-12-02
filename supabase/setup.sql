-- Porchlight backend setup for Supabase.
-- Paste this whole file into Supabase → SQL Editor → New query → Run.
-- Safe to run again: it updates existing objects instead of failing.

------------------------------------------------------------
-- Tables
------------------------------------------------------------
create table if not exists public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.agents (
  slug text primary key check (slug ~ '^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$'),
  name text not null check (char_length(name) between 1 and 120),
  email text check (email is null or char_length(email) <= 200),
  brokerage text check (brokerage is null or char_length(brokerage) <= 160),
  photo text,
  status text not null default 'invited' check (status in ('invited', 'active', 'disabled')),
  owner_id uuid references auth.users (id) on delete set null,
  profile jsonb not null default '{}'::jsonb,
  invited_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists agents_owner_idx on public.agents (owner_id);

-- Invite codes are kept apart from agents so the public can never read them.
create table if not exists public.invites (
  slug text primary key references public.agents (slug) on delete cascade on update cascade,
  code text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.leads (
  id bigint generated always as identity primary key,
  agent_slug text not null references public.agents (slug) on delete cascade on update cascade,
  name text not null check (char_length(name) between 1 and 200),
  contact text not null check (char_length(contact) between 1 and 200),
  home text check (home is null or char_length(home) <= 300),
  created_at timestamptz not null default now()
);
create index if not exists leads_agent_idx on public.leads (agent_slug, created_at desc);

create table if not exists public.settings (
  id int primary key default 1 check (id = 1),
  google_maps_key text not null default '',
  admin_email text not null default '',
  updated_at timestamptz not null default now()
);
insert into public.settings (id) values (1) on conflict (id) do nothing;

------------------------------------------------------------
-- Helpers
------------------------------------------------------------
create or replace function public.is_admin()
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;

-- Agents can edit their own page but not who owns it, its address or whether it's on.
create or replace function public.agents_guard()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if not public.is_admin() and coalesce(current_setting('porchlight.claim', true), '') <> 'on' then
    new.slug := old.slug;
    new.status := old.status;
    new.owner_id := old.owner_id;
    new.invited_at := old.invited_at;
    new.created_at := old.created_at;
  end if;
  new.updated_at := now();
  return new;
end;
$$;
drop trigger if exists agents_guard on public.agents;
create trigger agents_guard before update on public.agents
  for each row execute function public.agents_guard();

-- An agent signs in, then exchanges their invite code for ownership of their page.
-- A fresh code also lets an agent who lost access set up a new login.
create or replace function public.claim_invite(p_slug text, p_code text)
returns text
language plpgsql security definer set search_path = public
as $$
declare
  v public.invites%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Sign in first.';
  end if;
  select * into v from public.invites where slug = p_slug and code = p_code;
  if not found then
    raise exception 'This invite link isn''t valid anymore. Ask for a new one.';
  end if;
  if v.created_at < now() - interval '30 days' then
    raise exception 'This invite link has expired. Ask for a new one.';
  end if;
  perform set_config('porchlight.claim', 'on', true);
  update public.agents
     set owner_id = auth.uid(),
         status = case when status = 'invited' then 'active' else status end
   where slug = p_slug;
  delete from public.invites where slug = p_slug;
  return p_slug;
end;
$$;

-- Lets a signed-in agent find the page they own.
create or replace function public.my_agents()
returns setof public.agents
language sql stable security definer set search_path = public
as $$
  select * from public.agents where owner_id = auth.uid() order by created_at;
$$;

------------------------------------------------------------
-- Row level security
------------------------------------------------------------
alter table public.admins enable row level security;
alter table public.agents enable row level security;
alter table public.invites enable row level security;
alter table public.leads enable row level security;
alter table public.settings enable row level security;

drop policy if exists "admins see themselves" on public.admins;
create policy "admins see themselves" on public.admins
  for select to authenticated using (user_id = auth.uid());

drop policy if exists "public reads pages that are on" on public.agents;
create policy "public reads pages that are on" on public.agents
  for select using (status <> 'disabled' or owner_id = auth.uid() or public.is_admin());

drop policy if exists "admins add agents" on public.agents;
create policy "admins add agents" on public.agents
  for insert to authenticated with check (public.is_admin());

drop policy if exists "owners and admins edit" on public.agents;
create policy "owners and admins edit" on public.agents
  for update to authenticated
  using (owner_id = auth.uid() or public.is_admin())
  with check (owner_id = auth.uid() or public.is_admin());

drop policy if exists "admins delete agents" on public.agents;
create policy "admins delete agents" on public.agents
  for delete to authenticated using (public.is_admin());

drop policy if exists "admins manage invites" on public.invites;
create policy "admins manage invites" on public.invites
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "visitors sign in at open houses" on public.leads;
create policy "visitors sign in at open houses" on public.leads
  for insert to anon, authenticated
  with check (exists (select 1 from public.agents a where a.slug = agent_slug and a.status <> 'disabled'));

drop policy if exists "owners and admins read leads" on public.leads;
create policy "owners and admins read leads" on public.leads
  for select to authenticated
  using (public.is_admin() or exists (select 1 from public.agents a where a.slug = agent_slug and a.owner_id = auth.uid()));

drop policy if exists "owners and admins delete leads" on public.leads;
create policy "owners and admins delete leads" on public.leads
  for delete to authenticated
  using (public.is_admin() or exists (select 1 from public.agents a where a.slug = agent_slug and a.owner_id = auth.uid()));

drop policy if exists "anyone reads settings" on public.settings;
create policy "anyone reads settings" on public.settings for select using (true);

drop policy if exists "admins change settings" on public.settings;
create policy "admins change settings" on public.settings
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

------------------------------------------------------------
-- API access (explicit, in case automatic grants are off)
------------------------------------------------------------
grant usage on schema public to anon, authenticated;
grant select on public.agents, public.settings to anon, authenticated;
grant insert, update, delete on public.agents to authenticated;
grant select on public.admins to authenticated;
grant select, insert, update, delete on public.invites to authenticated;
grant insert on public.leads to anon, authenticated;
grant select, delete on public.leads to authenticated;
grant update on public.settings to authenticated;
revoke all on function public.claim_invite(text, text) from public, anon;
grant execute on function public.claim_invite(text, text) to authenticated;
grant execute on function public.my_agents() to authenticated;
grant execute on function public.is_admin() to anon, authenticated;

------------------------------------------------------------
-- File storage: headshots, home photos and videos, one folder per agent
------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('media', 'media', true, 52428800,
        array['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/quicktime', 'video/webm'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "porchlight media read" on storage.objects;
create policy "porchlight media read" on storage.objects
  for select using (bucket_id = 'media');

drop policy if exists "porchlight media upload" on storage.objects;
create policy "porchlight media upload" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'media' and (public.is_admin() or exists (
    select 1 from public.agents a where a.slug = (storage.foldername(objects.name))[1] and a.owner_id = auth.uid())));

drop policy if exists "porchlight media update" on storage.objects;
create policy "porchlight media update" on storage.objects
  for update to authenticated
  using (bucket_id = 'media' and (public.is_admin() or exists (
    select 1 from public.agents a where a.slug = (storage.foldername(objects.name))[1] and a.owner_id = auth.uid())));

drop policy if exists "porchlight media delete" on storage.objects;
create policy "porchlight media delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'media' and (public.is_admin() or exists (
    select 1 from public.agents a where a.slug = (storage.foldername(objects.name))[1] and a.owner_id = auth.uid())));

------------------------------------------------------------
-- Make yourself the admin (run AFTER creating your account on the site's sign-in page):
--   insert into public.admins (user_id)
--   select id from auth.users where email = 'you@example.com';
------------------------------------------------------------
