-- Canasta: the yearly league. Each game brings points (leaguePoints in level.js), sent with the result.
alter table public.canasta_games add column if not exists points smallint
  check (points is null or (won and points between 1 and 20) or (not won and points between -10 and 0));

-- The standings of a year, or of one month in it. A player's first 10 games only find the level;
-- after that the first 3 games of each day count. The sum never falls below 0.
-- What players learn about each other: first name, level, number of league games, points and place.
create or replace function public.canasta_league(in_year integer, in_month integer default null)
returns table (place integer, key text, name text, level integer, games integer, points integer, moved integer, me boolean)
language sql stable security definer set search_path = '' as $$
  with numbered as (
    select g.id, g.player_id, g.finished_at, g.finished_at at time zone 'Europe/Copenhagen' as at,
      coalesce(g.points, case when g.won then 10 else -5 end) as pts,
      row_number() over (partition by g.player_id order by g.finished_at, g.id) as nr
    from public.canasta_games g
  ), daily as (
    select n.*, row_number() over (partition by n.player_id, n.at::date order by n.finished_at, n.id) as of_day
    from numbered n
    where n.nr > 10 and extract(year from n.at) = in_year and (in_month is null or extract(month from n.at) = in_month)
  ), running as (
    select d.*, sum(d.pts) over (partition by d.player_id order by d.nr) as s from daily d where d.of_day <= 3
  ), floored as (
    select r.*, r.s - least(0, min(r.s) over (partition by r.player_id order by r.nr)) as total from running r
  ), sums as (
    select f.player_id, count(*) as n, (array_agg(f.total order by f.nr desc))[1] as total,
      (array_agg(f.total order by f.nr desc) filter (where f.finished_at < now() - interval '7 days'))[1] as earlier
    from floored f group by f.player_id
  ), ranked as (
    select p.id, p.first_name, p.level as lvl, x.n, x.total, x.earlier,
      rank() over (order by x.total desc) as now_at, rank() over (order by x.earlier desc nulls last) as was_at
    from sums x join public.canasta_players p on p.id = x.player_id
    where p.visible or p.id = auth.uid()
  )
  select r.now_at::integer, md5('canasta-' || r.id::text), btrim(r.first_name), round(r.lvl)::integer, r.n::integer, r.total::integer,
    case when r.earlier is not null then (r.was_at - r.now_at)::integer end, r.id = auth.uid()
  from ranked r order by r.now_at, r.n, btrim(r.first_name), r.id
$$;
revoke all on function public.canasta_league(integer, integer) from public, anon;
grant execute on function public.canasta_league(integer, integer) to authenticated;
