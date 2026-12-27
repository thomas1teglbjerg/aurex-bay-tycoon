# Canasta

Klassisk Canasta i browseren mod computeren: 4 spillere (dig og en makker mod to andre) eller 2 spillere. Først til 5.000 point vinder. Spillet gemmes i browseren.

## Kør lokalt

```bash
npx serve .      # eller: python3 -m http.server
npm test         # regler, point og 200 hele spil mellem computerspillere
```

## Opsætning

- **Vercel:** hver push til `main` udgives automatisk. Ingen build.
- **Supabase:** projektet fra Aurex Bay er bevaret til senere onlinespil. Canasta bruger det ikke endnu.

## Luk Aurex Bay helt ned

Koden er fjernet her, men serveren i Supabase kører videre, indtil den stoppes i dashboardet:

1. Kør `select jobname, schedule from cron.job;` i SQL-editoren, og stop hvert Aurex-job med `select cron.unschedule('<jobname>');`.
2. Slet Edge Function'en `game`.
3. Tabellerne (`cities`, `city_players`, `city_snapshots`, `chat_messages`) og brugerne kan blive liggende. Tag en backup, før du sletter dem.

Den sidste version af Aurex Bay ligger i historikken som commit `886c7f6`.
