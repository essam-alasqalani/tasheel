-- Run this once in your Supabase project's SQL Editor

create table if not exists public.tasheel_user_state (
  user_id uuid primary key references auth.users(id) on delete cascade,
  payload jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.tasheel_user_state enable row level security;

grant usage on schema public to authenticated;
grant select, insert, update, delete on table public.tasheel_user_state to authenticated;

drop policy if exists "Users can manage their own sync state" on public.tasheel_user_state;

create policy "Users can manage their own sync state"
  on public.tasheel_user_state
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
