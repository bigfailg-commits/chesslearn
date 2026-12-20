-- Run this once in Supabase SQL Editor.
-- Supabase Auth handles passwords and Google OAuth; this table stores public profile data only.

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique check (char_length(username) between 3 and 20),
  avatar_url text,
  rapid_elo integer not null default 1200,
  games_played integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

drop policy if exists "Profiles are publicly readable" on public.profiles;
create policy "Profiles are publicly readable"
  on public.profiles for select
  using (true);

drop policy if exists "Players can update their own profile" on public.profiles;
create policy "Players can update their own profile"
  on public.profiles for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

drop policy if exists "Players can insert their own profile" on public.profiles;
create policy "Players can insert their own profile"
  on public.profiles for insert
  with check (auth.uid() = id);

create or replace function public.handle_new_chesslearn_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  requested_username text;
  safe_username text;
begin
  requested_username := coalesce(
    new.raw_user_meta_data ->> 'username',
    split_part(coalesce(new.email, 'player'), '@', 1)
  );
  safe_username := lower(regexp_replace(requested_username, '[^a-zA-Z0-9_]', '', 'g'));
  safe_username := left(safe_username, 20);

  if char_length(safe_username) < 3 then
    safe_username := 'player_' || left(new.id::text, 6);
  end if;

  if exists (select 1 from public.profiles where username = safe_username) then
    safe_username := left(safe_username, 13) || '_' || left(new.id::text, 6);
  end if;

  insert into public.profiles (id, username, avatar_url)
  values (
    new.id,
    safe_username,
    new.raw_user_meta_data ->> 'avatar_url'
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_chesslearn_auth_user_created on auth.users;
create trigger on_chesslearn_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_chesslearn_user();

-- Keep updated_at current when players edit their public profile.
create or replace function public.set_chesslearn_profile_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists chesslearn_profile_updated_at on public.profiles;
create trigger chesslearn_profile_updated_at
  before update on public.profiles
  for each row execute procedure public.set_chesslearn_profile_updated_at();

grant select, insert, update on public.profiles to authenticated;
