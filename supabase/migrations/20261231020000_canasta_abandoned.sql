-- Canasta: a game that was left for a new one counts as a loss for the level, but not as a finished game.
-- Holds the whole ranking too (first name, level and place of everyone with 10 finished games), so this file is
-- enough by itself if 20261231010000_canasta_ranking.sql has not been run.
alter table public.canasta_games add column if not exists abandoned boolean not null default false;

create or replace function public.canasta_ranking()
returns table (place integer, name text, level integer, moved integer, me boolean)
language sql stable security definer set search_path = '' as $$
  with played as (
    select g.player_id, count(*) filter (where not g.abandoned) as n,
      count(*) filter (where not g.abandoned and g.finished_at < now() - interval '7 days') as n_then,
      (array_agg(g.level_before order by g.finished_at, g.id) filter (where g.finished_at >= now() - interval '7 days'))[1] as level_then
    from public.canasta_games g group by g.player_id
  ), listed as (
    select p.id, btrim(p.first_name) as first_name, p.level as now_level,
      case when x.n_then >= 10 then coalesce(x.level_then, p.level) end as then_level
    from played x join public.canasta_players p on p.id = x.player_id
    where x.n >= 10 and (p.visible or p.id = auth.uid())
  ), ranked as (
    select l.*, rank() over (order by l.now_level desc) as now_at, rank() over (order by l.then_level desc nulls last) as then_at
    from listed l
  )
  select r.now_at::integer, r.first_name, round(r.now_level)::integer,
    case when r.then_level is not null then (r.then_at - r.now_at)::integer end, r.id = auth.uid()
  from ranked r order by r.now_at, r.first_name, r.id
$$;
revoke all on function public.canasta_ranking() from public, anon;
grant execute on function public.canasta_ranking() to authenticated;
