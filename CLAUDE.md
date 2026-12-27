# Canasta — notes for Claude Code

A web app for classic Canasta against the computer: 4 players in partnerships or 2 players. It replaced the game Aurex Bay Tycoon in the same repo, Vercel project and Supabase project. The last Aurex version is commit `886c7f6`.

- No build step. Plain ES modules served statically by Vercel (`index.html`, `css/`, `js/`). Keep it that way unless asked.
- Rules: `supabase/functions/_shared/engine.js`. Pure: `apply(state, seat, move)` returns a new state and throws an `Error` with a player-readable message on an illegal move. Numbers live in `RULES`. Never duplicate rules in the UI.
- Computer player: `supabase/functions/_shared/bot.js`. It only gets `viewFor(state, seat)`, which hides other hands and the stock. Keep it that way.
- Both files sit under `supabase/functions/_shared` so that a Supabase Edge Function can import them when online play is built.
- UI: `js/main.js` renders the whole table from the state. The player is seat 0; teams are `seat % 2`. `ui.draft` collects groups until the side's first meld is worth enough. The game is saved in localStorage as `canasta-game`.
- iPad in landscape is the primary screen, then iPad portrait, then phone. One player sits on each side of the table: you at the bottom, then clockwise left, top (partner), right. With 2 players the opponent sits at the top.
- The table is `img/table.jpg`, the owner's artwork with the pile slots and lines removed. It is a `border-image` on `#app` (corners keep their shape at any screen size); slots, labels and lines are drawn in CSS in the same gold.
- Melds are vertical stacks: the front card is face up and each card under it shows only a blank edge (owner's wish); `fitMelds` shrinks the edges, then the cards, to fit. No commentary in the middle of the table (owner's wish): status text is for screen readers only, and refused moves show a short message above the hand.
- Every move is animated by `js/anim.js`: it compares where each card was and is, so new moves need no extra code. `show()` in main.js locks input (`busy`) while cards move. Keep the pace calm; the player picks a tempo in the menu, and can turn animations off there. The device's reduced-motion setting does not turn them off: the owner needs them to follow the game.
- Going out is called "at lukke spillet" / "lukning" (owner's wish), never "gå ud". A last card that is discarded (`closedByDiscard`) lies face down and askew on the pile.
- Whose turn it is shows only on the name plates (yours sits above the buttons and says what to do). No glowing rings around the piles or melds (owner's wish).
- A new game waits (`game.waiting`) until the player presses Klar, and round 1 is played slower than the chosen tempo (`FIRST` in main.js); both are the owner's wish.
- Keep the card faces as they are (owner's decision): A K Q J, JO, same sizes.
- Card backs are the owner's artwork: `img/back.jpg`, `back-small.jpg` (other players' hands) and `back-side.jpg` (rotated, for left and right).
- The players are mainly older people: large, plain card faces and easy reading come before decoration.
- Cards are numbers 0–107 (two decks, then four jokers).
- `js/config.js` holds the Supabase URL and public anon key. Nothing uses it yet.
- `supabase/migrations` is the history of the live database (Aurex tables). Never edit or delete those files; add new ones.
- After changing the rules or the bot run `npm test`.
- Everything the player sees is in Danish (also the error messages in engine.js), short and concrete. Touch targets at least 44 px (overlapped cards in the hand may show less).

Simplified: you don't ask your partner before going out, and taking the pile is never forced when the stock is empty.
