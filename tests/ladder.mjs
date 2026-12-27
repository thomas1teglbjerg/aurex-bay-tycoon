// Measures the levels: lets two levels play whole games. node tests/ladder.mjs <players> <level a> <level b> <games>
import * as E from '../supabase/functions/_shared/engine.js';
import { chooseMove, chance } from '../supabase/functions/_shared/level.js';
const [players, a, b, games] = process.argv.slice(2).map(Number);
let won = 0;
for (let g = 0; g < games; g++) {
  let s = E.newGame(players);
  while (s.winner === null) s = s.phase === 'over' ? E.apply(s, 0, { type: 'next' }) : E.apply(s, s.turn, chooseMove(E.viewFor(s, s.turn), (s.turn + g) % 2 ? b : a));
  if ((s.winner + g) % 2 === 0) won++;
}
// chance() counts a player as half of a side of two; here both partners have level a.
const p = chance(a, b, players), scale = players === 4 ? p * p / (p * p + (1 - p) * (1 - p)) : p;
console.log(`${players} players: level ${a} won ${won} of ${games} against level ${b}. The scale says ${(scale * 100).toFixed(0)} %.`);
