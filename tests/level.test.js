import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../supabase/functions/_shared/engine.js';
import { imagine } from '../supabase/functions/_shared/search.js';
import { chooseMove, strength, chance, leaguePoints, nextLevel, bandOf } from '../supabase/functions/_shared/level.js';

// Whole games between two levels. Returns how often the first one wins.
function duel(players, a, b, games, rules) {
  let won = 0;
  for (let g = 0; g < games; g++) {
    let s = E.newGame(players, Math.random, rules);
    while (s.winner === null) {
      if (s.phase === 'over') { s = E.apply(s, 0, { type: 'next' }); continue; }
      const v = E.viewFor(s, s.turn), move = chooseMove(v, (s.turn + g) % 2 ? b : a);
      try { s = E.apply(s, s.turn, move); } catch { assert.fail(`refused: ${JSON.stringify(move)}`); }
    }
    if ((s.winner + g) % 2 === 0) won++;
  }
  return won / games;
}

test('a higher level never has a weaker setting', () => {
  for (let l = 2; l <= 100; l++) {
    const a = strength(l - 1), b = strength(l);
    assert.ok(b.mistakes <= a.mistakes && b.search >= a.search && b.sims >= a.sims, `level ${l}`);
  }
});

test('league points: playing opponents of your own level pays best, at every level', () => {
  for (const rules of ['us', 'dk']) for (const players of [2, 4]) for (const level of [10, 48, 80]) {
    const worth = d => { const p = chance(level, d, players, rules), g = won => leaguePoints(level, { difficulty: d, players, rules, won }); return p * g(true) + (1 - p) * g(false); };
    assert.equal(leaguePoints(level, { difficulty: level, players, rules, won: true }), 10);
    assert.equal(leaguePoints(level, { difficulty: level, players, rules, won: false }), -5);
    for (let d = 1; d <= 100; d++) assert.ok(worth(d) <= worth(level) + 0.6 && worth(d) > -0.5, `${rules} ${players} ${level} v ${d}: ${worth(d)}`);
  }
});

test('higher levels beat lower ones in whole games', () => {
  for (const rules of ['us', 'dk']) for (const n of [2, 4]) {
    assert.ok(duel(n, 30, 5, 300, rules) > 0.58);
    assert.ok(duel(n, 75, 25, 12, rules) > 0.6);
  }
});

test('the player\'s level moves with the odds and finds the right place', () => {
  assert.equal(chance(50, 50, 4), 0.5);
  const after = (won, difficulty, played = 30) => nextLevel(50, { difficulty, players: 4, won, played });
  assert.ok(after(true, 80) - 50 > after(true, 50) - 50 && after(true, 50) - 50 > after(true, 20) - 50 && after(true, 20) > 50);
  assert.ok(50 - after(false, 20) > 50 - after(false, 50) && after(false, 80) < 50);
  assert.ok(nextLevel(100, { difficulty: 100, players: 2, won: true, played: 0 }) <= 100 && nextLevel(1, { difficulty: 1, players: 2, won: false, played: 0 }) >= 1);
  // Players who start 30 levels wrong and always meet opponents at their shown level.
  for (const rules of ['us', 'dk']) for (const players of [2, 4]) {
    let off = 0;
    for (let i = 0; i < 400; i++) {
      let shown = 40;
      for (let played = 0; played < 25; played++) {
        const difficulty = Math.round(shown);
        shown = nextLevel(shown, { difficulty, players, rules, played, won: Math.random() < chance(70, difficulty, players, rules) });
      }
      off += shown - 70;
    }
    console.log(`${rules}, ${players} players: after 25 games the average player is ${(off / 400).toFixed(1)} levels off`);
    assert.ok(Math.abs(off / 400) < 12);
  }
});

test('bands cover the scale', () => assert.deepEqual([1, 15.6, 50, 100].map(bandOf), ['Begynder', 'Let øvet', 'Øvet', 'Mester']));

test('imagined deals always hold every card once and fit what is known', () => {
  for (const n of [2, 4]) for (let g = 0; g < 15; g++) {
    let s = E.newGame(n);
    while (s.winner === null) {
      if (s.phase === 'over') { s = E.apply(s, 0, { type: 'next' }); continue; }
      const v = E.viewFor(s, s.turn), w = imagine(v, Math.random);
      const all = [...w.stock, ...w.pile, ...w.hands.flat(), ...w.reds.flat(), ...w.melds.flatMap(m => Object.values(m).flat())];
      assert.equal(new Set(all).size, 108);
      assert.equal(all.length, 108);
      assert.equal(w.stock.length, v.stockCount);
      assert.deepEqual(w.hands.map(h => h.length), v.counts);
      s = E.apply(s, s.turn, chooseMove(v, 20));
    }
  }
});
