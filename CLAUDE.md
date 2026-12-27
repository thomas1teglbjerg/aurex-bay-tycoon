# Canasta — notes for Claude Code

A web app for classic Canasta against the computer: 4 players in partnerships or 2 players. It replaced the game Aurex Bay Tycoon in the same repo, Vercel project and Supabase project. The last Aurex version is commit `886c7f6`.

- No build step. Plain ES modules served statically by Vercel (`index.html`, `css/`, `js/`). Keep it that way unless asked.
- Rules: `supabase/functions/_shared/engine.js`. Pure: `apply(state, seat, move)` returns a new state and throws an `Error` with a player-readable message on an illegal move. Numbers live in `RULES`. Never duplicate rules in the UI.
- Computer players only get `viewFor(state, seat)`, which hides other hands and the stock. Keep it that way. `bot.js`: `ruleMove` (fixed rules, 3 µs, also the look-ahead's playout) and `carelessMove` (the same with mistakes). `search.js`: `searchMove` imagines deals that fit what has been seen (`v.known` = cards picked up with the pile), plays every candidate move to the end of the round in the same deals with `act()`, and halves the field until one is left.
- A computer player never puts a wild card on a finished canasta (owner's wish), except to close the round in the same turn: `closingSpot` in bot.js, used by the rules and by the look-ahead's candidates.
- Levels: `level.js`. One scale 1–100 for computer players and the player. `STEPS` holds how each step plays and its measured Elo rating for 2 and for 4 players; `chance()` turns two levels into odds. They come from whole games between bots (`node tests/ladder.mjs <players> <a> <b> <games>`); measure again after any change to the bots. `nextLevel` is an Elo-style update after each finished game (bigger steps in the first games). With 4 players the partner has the opponents' level. Games left unfinished do not count.
- The computer players think in `js/bot-worker.js`, never on the page's own thread.
- Login: `js/account.js` is a small fetch client for Supabase Auth and the tables `canasta_players` / `canasta_games` (own rows only, RLS). Mail + password, no confirmation mail ("Confirm email" is off in the dashboard). Everything is also in localStorage per user (`canasta-<name>-<user id>`): results that cannot be sent wait in `unsent`. A database trigger moves the player's level when a game is inserted. Screens are in `js/screens.js`; anything a player typed goes through `esc()`.
- Real players at the table: `canasta_opponents(difficulty)` (security definer) gives up to 3 random players within 5 levels: first name, level and a key, nothing more. `seating()` puts them in `game.seats`, opponents first; our own names fill up. Everyone still plays at the chosen difficulty, and the real player's level never changes. `visible` on the player turns it off (at the bottom of Statistik; the owner wants no Profil link on the front page). Never show more about other players than first name and level.
- Both files sit under `supabase/functions/_shared` so that a Supabase Edge Function can import them when online play is built.
- UI: `js/main.js` renders the whole table from the state. The player is seat 0; teams are `seat % 2`. `ui.draft` collects groups until the side's first meld is worth enough. A game in progress is saved on the device and in `canasta_players.current`; the newest (`at`) wins.
- iPad in landscape is the primary screen, then iPad portrait, then phone. One player sits on each side of the table: you at the bottom, then clockwise left, top (partner), right. With 2 players the opponent sits at the top.
- The table is `img/table.jpg`, the owner's artwork with the pile slots and lines removed. It is a `border-image` on `#app` (corners keep their shape at any screen size); slots, labels and lines are drawn in CSS in the same gold.
- Melds are vertical stacks: the front card is face up and each card under it shows only a blank edge (owner's wish); `fitMelds` shrinks the edges, then the cards, to fit. No commentary in the middle of the table (owner's wish): status text is for screen readers only, and refused moves show a short message above the hand.
- Taking the pile lays everything the player has chosen in one go (`takePile`, `sortOut`): cards of the top card's rank with it, other ranks as their own melds, wild cards first where they are needed.
- Every move is animated by `js/anim.js`: it compares where each card was and is, so new moves need no extra code. `show()` in main.js locks input (`busy`) while cards move. Keep the pace calm; the player picks a tempo in the menu, and can turn animations off there. The device's reduced-motion setting does not turn them off: the owner needs them to follow the game.
- A red three is turned over like any other drawn card, on top of the stock, and lies on the table before the next card is drawn.
- Going out is called "at lukke spillet" / "lukning" (owner's wish), never "gå ud". A last card that is discarded (`closedByDiscard`) lies face down and askew on the pile.
- Whose turn it is shows only on the name plates (yours sits above the buttons and says what to do). No glowing rings around the piles or melds (owner's wish).
- Every round waits (`game.waiting`) until the player presses Klar, and everyone's first turn in a round is played slower than the chosen tempo (`FIRST` in main.js); both are the owner's wish.
- Winning the whole game shows `showWin()`: a full-screen celebration (`js/party.js`: the cup and the confetti on a canvas), with the points one tap away. With animations off it stands still. Losing shows the ordinary result.
- Keep the card faces as they are (owner's decision): A K Q J, JO, same sizes.
- The app is called Kanasta, as in the owner's logo (`img/logo.webp`, cut free of its background; login and front page). In the game and the rules it is still a "canasta".
- Card backs are the owner's artwork: `img/back.jpg`, `back-small.jpg` (other players' hands) and `back-side.jpg` (rotated, for left and right).
- The players are mainly older people: large, plain card faces and easy reading come before decoration.
- Cards are numbers 0–107 (two decks, then four jokers).
- `js/config.js` holds the Supabase URL and public anon key.
- `supabase/migrations` is the history of the live database (Aurex tables, then Canasta). They are run by hand in the SQL editor. Never edit or delete those files; add new ones.
- After changing the rules or the bot run `npm test`.
- Everything the player sees is in Danish (also the error messages in engine.js), short and concrete. Touch targets at least 44 px (overlapped cards in the hand may show less).

Rules checked against bicyclecards.com and pagat.com (Classic Canasta). Where they differ the game follows Pagat: a black three stops the next player but does not freeze the pile, and a side below zero opens with 15. The two-player rules are Pagat's. The only thing left out is the optional question to your partner before going out.
