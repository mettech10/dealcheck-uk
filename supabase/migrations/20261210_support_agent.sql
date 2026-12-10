-- Metalyzi assistant (the Kimi support agent behind the chat icon).
--
-- support_agent_sessions: which signed-in user owns each Kimi chat session,
--   so nobody can read or stop someone else's chat by guessing its id.
-- support_agent_usage: messages sent per user per day (London date), so
--   one account can't run up the Kimi bill.
--
-- Both tables are server-only: RLS is on with no policies, and the
-- counting function can only be called with the service role.

create table if not exists public.support_agent_sessions (
  session_id text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists support_agent_sessions_user_idx
  on public.support_agent_sessions (user_id, created_at desc);

create table if not exists public.support_agent_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  messages integer not null default 0,
  primary key (user_id, day)
);
create index if not exists support_agent_usage_day_idx
  on public.support_agent_usage (day);

alter table public.support_agent_sessions enable row level security;
alter table public.support_agent_usage enable row level security;

-- Count one message for p_user today, unless that would pass the user's
-- daily limit or everyone's combined daily limit. Returns whether the
-- message is allowed and how many the user has now sent today.
create or replace function public.support_agent_take_message(
  p_user uuid,
  p_user_limit integer,
  p_global_limit integer
)
returns table (allowed boolean, used integer, reason text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_day date := (now() at time zone 'Europe/London')::date;
  v_total integer;
  v_used integer;
begin
  select coalesce(sum(u.messages), 0) into v_total
  from public.support_agent_usage u
  where u.day = v_day;

  if v_total >= p_global_limit then
    select coalesce(max(u.messages), 0) into v_used
    from public.support_agent_usage u
    where u.user_id = p_user and u.day = v_day;
    return query select false, v_used, 'global_limit'::text;
    return;
  end if;

  insert into public.support_agent_usage as u (user_id, day, messages)
  values (p_user, v_day, 1)
  on conflict (user_id, day) do update
    set messages = u.messages + 1
    where u.messages < p_user_limit
  returning u.messages into v_used;

  if v_used is null then
    return query select false, p_user_limit, 'user_limit'::text;
  else
    return query select true, v_used, null::text;
  end if;
end;
$$;

revoke all on function public.support_agent_take_message(uuid, integer, integer) from public;
revoke all on function public.support_agent_take_message(uuid, integer, integer) from anon, authenticated;
grant execute on function public.support_agent_take_message(uuid, integer, integer) to service_role;
