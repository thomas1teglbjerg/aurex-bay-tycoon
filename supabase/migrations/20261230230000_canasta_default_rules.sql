-- Canasta: Søndergaard regler are the default, also for everyone who already plays. Anyone can change it under Profil.
-- A game in progress keeps its rules.
alter table public.canasta_players alter column rules set default 'cs';
update public.canasta_players set rules = 'cs' where rules <> 'cs';
