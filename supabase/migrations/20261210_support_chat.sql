-- Metalyzi live chat with the Metusa team ("Talk to a person"), replacing Crisp.
--
-- Metalyzi's server writes the user's side with the service role. Metusa
-- Studio (same Supabase project) reads chats and writes the team's replies
-- as a signed-in studio member, through the policies below. Nobody else can
-- read or write either table.
--
-- Additive only. Mirrored in metusa-studio/supabase/migrations.

create table if not exists public.support_threads (
  id uuid primary key default gen_random_uuid(),
  -- a signed-in Metalyzi user, or a visitor known by a random key in a cookie (hashed here)
  user_id uuid references auth.users (id) on delete cascade,
  visitor_key_hash text unique,
  email text not null check (char_length(email) between 3 and 254),
  name text check (name is null or char_length(name) <= 80),
  page text check (page is null or char_length(page) <= 120),
  ip_hash text,
  status text not null default 'open' check (status in ('open', 'closed')),
  last_message_at timestamptz not null default now(),
  user_last_read_at timestamptz,
  owner_last_read_at timestamptz,
  owner_notified_at timestamptz,
  created_at timestamptz not null default now(),
  constraint support_threads_who check (user_id is not null or visitor_key_hash is not null)
);
create unique index if not exists support_threads_one_open_per_user
  on public.support_threads (user_id) where status = 'open' and user_id is not null;
create index if not exists support_threads_recent_idx on public.support_threads (last_message_at desc);
create index if not exists support_threads_ip_idx on public.support_threads (ip_hash, created_at desc);

create table if not exists public.support_messages (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null references public.support_threads (id) on delete cascade,
  sender text not null check (sender in ('user', 'owner')),
  body text not null check (char_length(body) between 1 and 4000),
  created_at timestamptz not null default now(),
  -- for the team's replies: when Studio emailed it to the user, or found
  -- they had already seen it on the site (so no email was needed)
  emailed_at timestamptz
);
create index if not exists support_messages_thread_idx on public.support_messages (thread_id, created_at);
create index if not exists support_messages_unemailed_idx on public.support_messages (created_at)
  where sender = 'owner' and emailed_at is null;

alter table public.support_threads enable row level security;
alter table public.support_messages enable row level security;
revoke all on table public.support_threads from anon, authenticated;
revoke all on table public.support_messages from anon, authenticated;

-- Studio members read every chat, mark chats read or closed, and reply.
grant select, update on public.support_threads to authenticated;
grant select, insert on public.support_messages to authenticated;

create policy support_threads_studio_read on public.support_threads
  for select to authenticated using ((select public.studio_is_member()));
create policy support_threads_studio_update on public.support_threads
  for update to authenticated
  using ((select public.studio_is_member()))
  with check ((select public.studio_is_member()));
create policy support_messages_studio_read on public.support_messages
  for select to authenticated using ((select public.studio_is_member()));
create policy support_messages_studio_reply on public.support_messages
  for insert to authenticated
  with check ((select public.studio_is_member()) and sender = 'owner');

-- A reply moves the chat to the top of the list and counts as the team having read it.
create or replace function public.support_messages_touch_thread()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.support_threads
     set last_message_at = new.created_at,
         owner_last_read_at = case when new.sender = 'owner' then new.created_at else owner_last_read_at end,
         user_last_read_at = case when new.sender = 'user' then new.created_at else user_last_read_at end
   where id = new.thread_id;
  return new;
end;
$$;
revoke all on function public.support_messages_touch_thread() from public, anon, authenticated;
drop trigger if exists support_messages_touch_thread on public.support_messages;
create trigger support_messages_touch_thread after insert on public.support_messages
  for each row execute function public.support_messages_touch_thread();
