-- Canasta: players and their finished games. Each player only sees and writes their own rows.
create table if not exists public.canasta_players (
  id          uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  first_name  text not null check (char_length(btrim(first_name)) between 1 and 40),
  last_name   text not null check (char_length(btrim(last_name)) between 1 and 60),
  experience  text not null check (experience in ('new', 'beginner', 'casual', 'regular', 'expert')),
  start_level numeric(5,2) not null check (start_level between 1 and 100),
  level       numeric(5,2) not null check (level between 1 and 100),
  current     jsonb,        -- the game in progress, so that it can be continued on another device
  created_at  timestamptz not null default now()
);

create table if not exists public.canasta_games (
  id           uuid primary key,  -- made when the game starts, so that sending a result twice counts once
  player_id    uuid not null default auth.uid() references public.canasta_players(id) on delete cascade,
  finished_at  timestamptz not null default now(),
  players      smallint not null check (players in (2, 4)),
  difficulty   smallint not null check (difficulty between 1 and 100),
  won          boolean not null,
  score_us     integer not null,
  score_them   integer not null,
  rounds       smallint not null,
  canastas     smallint not null default 0,
  closed       smallint not null default 0,   -- rounds the player closed
  level_before numeric(5,2) not null check (level_before between 1 and 100),
  level_after  numeric(5,2) not null check (level_after between 1 and 100)
);
create index if not exists canasta_games_player on public.canasta_games (player_id, finished_at desc);

alter table public.canasta_players enable row level security;
alter table public.canasta_games enable row level security;

drop policy if exists "own player" on public.canasta_players;
create policy "own player" on public.canasta_players for select to authenticated using (id = auth.uid());
drop policy if exists "create own player" on public.canasta_players;
create policy "create own player" on public.canasta_players for insert to authenticated with check (id = auth.uid());
drop policy if exists "change own player" on public.canasta_players;
create policy "change own player" on public.canasta_players for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
drop policy if exists "own games" on public.canasta_games;
create policy "own games" on public.canasta_games for select to authenticated using (player_id = auth.uid());
drop policy if exists "add own games" on public.canasta_games;
create policy "add own games" on public.canasta_games for insert to authenticated with check (player_id = auth.uid());

revoke all on public.canasta_players, public.canasta_games from anon, authenticated;
grant select, insert on public.canasta_players, public.canasta_games to authenticated;
grant update (first_name, last_name, current) on public.canasta_players to authenticated;

-- A finished game moves the player's level in the same step, and clears the game in progress.
create or replace function public.canasta_game_done() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.canasta_players set level = new.level_after, current = null where id = new.player_id;
  return new;
end $$;
revoke all on function public.canasta_game_done() from public, anon, authenticated;
drop trigger if exists canasta_game_done on public.canasta_games;
create trigger canasta_game_done after insert on public.canasta_games for each row execute function public.canasta_game_done();
