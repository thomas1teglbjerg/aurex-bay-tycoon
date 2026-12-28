-- Canasta: each player chooses which rules to play by: 'dk' (Danish) or 'us' (American).
alter table public.canasta_players add column if not exists rules text not null default 'us' check (rules in ('dk', 'us'));
alter table public.canasta_games add column if not exists rules text not null default 'us' check (rules in ('dk', 'us'));
grant update (rules) on public.canasta_players to authenticated;
