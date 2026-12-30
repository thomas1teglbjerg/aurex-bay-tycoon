-- Canasta: a third set of rules, 'cs' (Søndergaard regler).
alter table public.canasta_players drop constraint if exists canasta_players_rules_check;
alter table public.canasta_players add constraint canasta_players_rules_check check (rules in ('dk', 'us', 'cs'));
alter table public.canasta_games drop constraint if exists canasta_games_rules_check;
alter table public.canasta_games add constraint canasta_games_rules_check check (rules in ('dk', 'us', 'cs'));
