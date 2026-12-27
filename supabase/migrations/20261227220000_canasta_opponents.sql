-- Canasta: players can meet each other as computer players.
alter table public.canasta_players add column if not exists visible boolean not null default true; -- may others meet me?
alter table public.canasta_games add column if not exists opponents jsonb
  check (opponents is null or (jsonb_typeof(opponents) = 'array' and pg_column_size(opponents) < 2000)); -- [{ key, name, level }]
grant update (visible) on public.canasta_players to authenticated;

-- Up to 3 random players within 5 levels of the chosen difficulty. The only thing a player can learn about others:
-- first name, level and a key that only tells two players with the same name apart.
create or replace function public.canasta_opponents(difficulty integer)
returns table (key text, name text, level integer)
language sql volatile security definer set search_path = '' as $$
  select md5('canasta-' || p.id::text), btrim(p.first_name), round(p.level)::integer
  from public.canasta_players p
  where p.visible and p.id <> auth.uid() and abs(p.level - difficulty) <= 5
  order by random() limit 3
$$;
revoke all on function public.canasta_opponents(integer) from public, anon;
grant execute on function public.canasta_opponents(integer) to authenticated;
