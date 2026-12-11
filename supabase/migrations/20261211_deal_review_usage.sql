-- Deal review (the AI write-up on the results page).
--
-- deal_review_usage: AI write-ups per user per day (London date), so one
--   account can't run up the AI bill. The review comes with the analysis
--   and uses no credit, so this daily cap is the only limit.
--
-- Server-only: RLS on with no policies; the counting function can only be
-- called with the service role.

create table if not exists public.deal_review_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  reviews integer not null default 0,
  primary key (user_id, day)
);
create index if not exists deal_review_usage_day_idx
  on public.deal_review_usage (day);

alter table public.deal_review_usage enable row level security;

-- Count one write-up for p_user today, unless that would pass the user's
-- daily limit or everyone's combined daily limit.
create or replace function public.deal_review_take(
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
  select coalesce(sum(u.reviews), 0) into v_total
  from public.deal_review_usage u
  where u.day = v_day;

  if v_total >= p_global_limit then
    select coalesce(max(u.reviews), 0) into v_used
    from public.deal_review_usage u
    where u.user_id = p_user and u.day = v_day;
    return query select false, v_used, 'global_limit'::text;
    return;
  end if;

  insert into public.deal_review_usage as u (user_id, day, reviews)
  values (p_user, v_day, 1)
  on conflict (user_id, day) do update
    set reviews = u.reviews + 1
    where u.reviews < p_user_limit
  returning u.reviews into v_used;

  if v_used is null then
    return query select false, p_user_limit, 'user_limit'::text;
  else
    return query select true, v_used, null::text;
  end if;
end;
$$;

revoke all on function public.deal_review_take(uuid, integer, integer) from public;
revoke all on function public.deal_review_take(uuid, integer, integer) from anon, authenticated;
grant execute on function public.deal_review_take(uuid, integer, integer) to service_role;
