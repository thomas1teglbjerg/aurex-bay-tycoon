import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../supabase/functions/_shared/engine.js';
import { ruleMove, safeMove } from '../supabase/functions/_shared/bot.js';

const seeded = a => () => {
  a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
// n-th copy of a rank: suits in the order S H D C, then the second deck
const c = (rank, n = 0) => (rank === 'JOKER' ? 104 + n : RANKS.indexOf(rank) + 13 * n);
const many = (rank, n, from = 0) => Array.from({ length: n }, (_, i) => c(rank, from + i));
const table = (over = {}) => ({
  ...E.newGame(4, seeded(1)), turn: 0, phase: 'play', pile: [c('9')], melds: [{}, {}], reds: [[], []],
  hands: [[], [c('4')], [c('4', 1)], [c('4', 2)]], ...over
});
const hand = h => [h, [c('4')], [c('4', 1)], [c('4', 2)]];

test('the deal: 108 cards, no red threes in hand, a playable top card', () => {
  for (const n of [2, 4]) for (let i = 0; i < 50; i++) {
    const s = E.newGame(n, seeded(i));
    assert.equal(new Set([...s.stock, ...s.pile, ...s.hands.flat(), ...s.reds.flat()]).size, 108);
    assert.ok(s.hands.every(h => h.length === E.RULES.DEAL[n] && !h.some(E.isRed3)));
    assert.ok(!E.isWild(s.pile.at(-1)) && !E.isRed3(s.pile.at(-1)));
  }
});

test('the first meld needs its minimum', () => {
  const s = table({ hands: hand([...many('5', 3), ...many('K', 4), c('6'), c('7')]) });
  assert.throws(() => E.apply(s, 0, { type: 'meld', groups: [{ rank: '5', cards: many('5', 3) }] }), /kræver 50/);
  const ok = E.apply(s, 0, { type: 'meld', groups: [{ rank: '5', cards: many('5', 3) }, { rank: 'K', cards: many('K', 4) }] });
  assert.equal(ok.hands[0].length, 2);
  assert.equal(s.hands[0].length, 9, 'the old state is untouched');
  assert.deepEqual([-5, 0, 1495, 1500, 2995, 3000].map(E.minimumFor), [15, 50, 50, 90, 90, 120]);
});

test('melds need two naturals and at most three wild cards', () => {
  const s = table({ hands: hand([...many('A', 2), ...many('2', 4), c('6'), c('7')]) });
  const meld = cards => E.apply(s, 0, { type: 'meld', groups: [{ rank: 'A', cards }] });
  assert.throws(() => meld([c('A'), c('2'), c('2', 1)]), /2 ægte/);
  assert.throws(() => meld([...many('A', 2), ...many('2', 4)]), /højst have 3/);
  assert.equal(meld([...many('A', 2), ...many('2', 3)]).melds[0].A.length, 5);
});

test('taking the pile: open, frozen and before the first meld', () => {
  const base = { phase: 'draw', pile: [c('7'), c('8'), c('9')] };
  const mine = [c('9', 1), c('2'), c('6'), c('5')];
  const opened = [{ K: many('K', 3) }, {}];
  const take = (s, cards, extra) => E.apply(s, 0, { type: 'take', cards, extra });
  const free = table({ ...base, melds: opened, hands: hand(mine) });
  assert.equal(take(free, [c('9', 1), c('2')]).melds[0]['9'].length, 3);
  const frozen = table({ ...base, pile: [c('2', 3), c('9')], melds: opened, hands: hand(mine) });
  assert.throws(() => take(frozen, [c('9', 1), c('2')]), /frossen/);
  assert.throws(() => take(table({ ...base, hands: hand(mine) }), [c('9', 1), c('2')]), /to ægte/);
  // only the top card counts towards the minimum, together with cards from the hand
  const first = table({ ...base, hands: hand([c('9', 1), c('9', 2), ...many('Q', 3)]) });
  assert.throws(() => take(first, [c('9', 1), c('9', 2)]), /kræver 50/);
  const done = take(first, [c('9', 1), c('9', 2)], [{ rank: 'Q', cards: many('Q', 3) }]);
  assert.deepEqual(done.hands[0], [c('7'), c('8')]);
  const joins = table({ ...base, melds: [{ 9: many('9', 3, 4) }, {}], hands: hand([c('5'), c('6')]) });
  assert.equal(take(joins, []).melds[0]['9'].length, 4);
  for (const top of [c('3'), c('2'), c('JOKER')]) {
    assert.throws(() => take(table({ ...base, pile: [top], melds: opened, hands: hand(mine) }), []), /spærrer/);
  }
});

test('going out needs a canasta and is scored', () => {
  const no = table({ melds: [{ K: many('K', 3) }, {}], hands: hand([c('K', 3), c('5')]) });
  assert.throws(() => E.apply(no, 0, { type: 'meld', groups: [{ rank: 'K', cards: [c('K', 3)] }] }), /Behold mindst 2/);
  const s = table({
    melds: [{ K: many('K', 6) }, {}], reds: [[c('3', 1)], [c('3', 2)]], laid: [0, null, null, null], turnNo: 8,
    hands: hand([c('K', 6), c('5')])
  });
  const mid = E.apply(s, 0, { type: 'meld', groups: [{ rank: 'K', cards: [c('K', 6)] }] });
  const end = E.apply(mid, 0, { type: 'discard', card: c('5') });
  assert.deepEqual(end.result.teams[0], { cards: 70, canastas: 500, reds: 100, out: 100, hand: -5, total: 765 });
  assert.deepEqual(end.result.teams[1], { cards: 0, canastas: 0, reds: -100, out: 0, hand: -10, total: -110 });
});

test('going out concealed is worth 200', () => {
  const s = table({ hands: hand([...many('K', 7), c('5')]) });
  const mid = E.apply(s, 0, { type: 'meld', groups: [{ rank: 'K', cards: many('K', 7) }] });
  assert.equal(E.apply(mid, 0, { type: 'discard', card: c('5') }).result.teams[0].out, 200);
  const partner = table({ melds: [{ K: many('K', 3) }, {}], before: ['K'], hands: hand([...many('K', 4, 3), c('5')]) });
  const added = E.apply(partner, 0, { type: 'meld', groups: [{ rank: 'K', cards: many('K', 4, 3) }] });
  assert.equal(E.apply(added, 0, { type: 'discard', card: c('5') }).result.teams[0].out, 100);
});

test('black threes only when going out', () => {
  const threes = [c('3', 0), c('3', 3), c('3', 4)], groups = [{ rank: '3', cards: threes }];
  const melds = [{ K: many('K', 7) }, {}];
  assert.throws(() => E.apply(table({ melds, hands: hand([...threes, c('5'), c('6')]) }), 0, { type: 'meld', groups }), /lukker spillet/);
  assert.equal(E.apply(table({ melds, hands: hand(threes) }), 0, { type: 'meld', groups }).phase, 'over');
});

test('an empty stock ends the round', () => {
  const s = E.apply(table({ phase: 'draw', stock: [] }), 0, { type: 'draw' });
  assert.equal(s.phase, 'over');
  assert.equal(s.result.out, null);
});

test('a view hides other hands and the stock', () => {
  const v = E.viewFor(E.newGame(4, seeded(3)), 2);
  assert.ok(!('hands' in v) && !('stock' in v));
  assert.equal(v.counts.length, 4);
});

test('bots play whole games to the end without illegal moves', () => {
  for (const n of [2, 4]) {
    let refused = 0, rounds = 0, outs = 0;
    for (let g = 0; g < 100; g++) {
      const rng = seeded(g * 7 + n);
      let s = E.newGame(n, rng), moves = 0;
      while (s.winner === null) {
        assert.ok(++moves < 30000, 'the game must end');
        if (s.phase === 'over') {
          s = E.apply(s, 0, { type: 'next' }, rng);
          continue;
        }
        const v = E.viewFor(s, s.turn);
        try { s = E.apply(s, s.turn, ruleMove(v), rng); } catch { refused++; s = E.apply(s, s.turn, safeMove(v), rng); }
        const all = [...s.stock, ...s.pile, ...s.hands.flat(), ...s.reds.flat(), ...s.melds.flatMap(m => Object.values(m).flat())];
        assert.equal(all.length, 108);
        assert.equal(new Set(all).size, 108);
        if (s.phase === 'over') { rounds++; if (s.result.out !== null) outs++; }
      }
    }
    console.log(`${n} players: ${rounds} rounds, ${outs} ended by going out, ${refused} refused bot moves`);
    assert.equal(refused, 0);
    assert.ok(outs > rounds / 2);
  }
});

test('closing at once from the stock needs no minimum', () => {
  const groups = [{ rank: '4', cards: many('4', 7) }]; // a canasta, but only 35 points
  const at = extra => table({ hands: hand([...many('4', 7), ...extra]) });
  const laid = E.apply(at([c('9')]), 0, { type: 'meld', groups });
  assert.equal(E.apply(laid, 0, { type: 'discard', card: c('9') }).result.teams[0].out, 200);
  assert.equal(E.apply(at([]), 0, { type: 'meld', groups }).result.teams[0].out, 200);
  assert.throws(() => E.apply(at([c('9'), c('10')]), 0, { type: 'meld', groups }), /kræver 50/);
});

test('one card in hand may not take a pile of one card', () => {
  const s = table({ phase: 'draw', pile: [c('K', 3)], melds: [{ K: many('K', 3) }, {}], hands: hand([c('5')]) });
  assert.throws(() => E.apply(s, 0, { type: 'take', cards: [] }), /ét kort/);
});

test('with an empty stock a fitting top card must be taken', () => {
  const at = (pile, melds = [{ K: many('K', 3) }, {}]) => table({ phase: 'draw', stock: [], pile, melds, hands: hand([c('5'), c('6')]) });
  assert.throws(() => E.apply(at([c('9'), c('K', 3)]), 0, { type: 'draw' }), /skal tage bunken/);
  assert.equal(E.apply(at([c('9'), c('K', 3)]), 0, { type: 'take', cards: [] }).phase, 'play');
  for (const s of [at([c('2'), c('K', 3)]), at([c('K', 3), c('9')]), at([c('9'), c('K', 3)], [{}, {}])]) assert.equal(E.apply(s, 0, { type: 'draw' }).phase, 'over');
});

test('bots only put a wild card on a finished canasta to close the round', () => {
  let laid = 0;
  for (const n of [2, 4]) for (let g = 0; g < 60; g++) {
    const rng = seeded(g * 11 + n);
    let s = E.newGame(n, rng), closing = -1;
    while (s.winner === null) {
      if (s.phase === 'over') {
        if (closing >= 0) assert.equal(s.result.out, closing, `did not close ${n} ${g}`);
        closing = -1;
        s = E.apply(s, 0, { type: 'next' }, rng);
        continue;
      }
      if (closing >= 0) assert.equal(s.turn, closing, `wasted ${n} ${g}, hand ${s.hands[closing].map(E.rankOf)}`);
      const move = ruleMove(E.viewFor(s, s.turn)), melds = s.melds[s.turn % 2];
      const groups = move.type === 'take' ? [{ rank: E.rankOf(s.pile.at(-1)), cards: move.cards }] : move.groups || [];
      if (groups.some(x => E.isCanasta(melds[x.rank] || []) && x.cards.some(E.isWild))) { closing = s.turn; laid++; }
      s = E.apply(s, s.turn, move, rng);
    }
  }
  assert.ok(laid > 0);
});

/* ---------- Danish rules ---------- */

const danish = (over = {}) => table({ rules: 'dk', turnNo: 8, ...over });

test('Danish: 13 cards, draw two, and nobody melds or takes the pile in the first lap', () => {
  let s = E.newGame(4, seeded(3), 'dk');
  assert.ok(s.hands.every(h => h.length === 13));
  for (let i = 0; i < 4; i++) {
    assert.match(E.pileBlocked(s), /første omgang/);
    s = E.apply(s, s.turn, { type: 'draw' });
    assert.equal(s.hands[s.turn].length, 15);
    assert.throws(() => E.apply(s, s.turn, { type: 'meld', groups: [] }), /første omgang/);
    s = E.apply(s, s.turn, { type: 'discard', card: s.hands[s.turn].find(x => !E.isWild(x)) });
  }
  assert.doesNotMatch(E.pileBlocked(s) || '', /første omgang/);
  s = E.apply({ ...s, phase: 'over' }, 0, { type: 'next' });
  assert.equal(s.rules, 'dk');
  assert.equal(s.hands[0].length, 13, 'the rules follow into the next round');
});

test('Danish: more natural cards than wild ones in every meld', () => {
  const s = danish({ melds: [{ 9: many('9', 3) }, {}], hands: hand([...many('K', 3), ...many('2', 4), c('6'), c('7')]) });
  const meld = (rank, cards) => () => E.apply(s, 0, { type: 'meld', groups: [{ rank, cards }] });
  assert.throws(meld('K', [...many('K', 2), ...many('2', 2)]), /flere ægte/);
  assert.throws(meld('9', many('2', 3)), /flere ægte/);
  assert.doesNotThrow(meld('9', many('2', 2)));
  assert.doesNotThrow(meld('K', [...many('K', 3), ...many('2', 2)]));
});

test('Danish: wild cards are not discarded, and the pile takes a pair from the hand', () => {
  const s = danish({ melds: [{ 9: many('9', 3) }, {}], hands: hand([c('2'), c('6'), c('7')]) });
  assert.throws(() => E.apply(s, 0, { type: 'discard', card: c('2') }), /må ikke kasseres/);
  assert.doesNotThrow(() => E.apply({ ...s, hands: hand([c('2'), c('2', 1)]) }, 0, { type: 'discard', card: c('2') }), 'nothing else to discard');
  const take = (h, cards) => () => E.apply({ ...s, phase: 'draw', pile: [c('5'), c('9', 3)], hands: hand(h) }, 0, { type: 'take', cards });
  assert.throws(take([c('9', 4), c('6'), c('7')], [c('9', 4)]), /to ægte/);
  assert.throws(take([c('9', 4), c('2'), c('7')], [c('9', 4), c('2')]), /to ægte/);
  assert.doesNotThrow(take([c('9', 4), c('9', 5), c('7')], [c('9', 4), c('9', 5)]));
});

test('Danish: two canastas and a last card on the pile close the round', () => {
  const two = [{ 9: many('9', 7), 8: many('8', 7) }, {}];
  const s = danish({ melds: two, hands: hand([c('9', 7), c('6')]) });
  const all = { type: 'meld', groups: [{ rank: '9', cards: [c('9', 7)] }] };
  const closed = E.apply(E.apply(s, 0, all), 0, { type: 'discard', card: c('6') });
  assert.equal(closed.phase, 'over');
  assert.equal(closed.result.teams[0].out, 100);
  assert.throws(() => E.apply({ ...s, hands: hand([c('9', 7)]) }, 0, all), /lukke med/);
  assert.throws(() => E.apply({ ...s, hands: hand([c('9', 7), c('2')]) }, 0, all), /ægte kort/);
  assert.throws(() => E.apply({ ...s, melds: [{ 9: many('9', 7) }, {}], hands: hand([c('6')]) }, 0, { type: 'discard', card: c('6') }), /ikke lukke/);
});

test('Danish: computer players only make legal moves, and every game ends', () => {
  for (const n of [2, 4]) for (let i = 0; i < 40; i++) {
    let s = E.newGame(n, seeded(i), 'dk'), moves = 0;
    while (s.winner === null && moves++ < 5000) s = s.phase === 'over' ? E.apply(s, 0, { type: 'next' }) : E.apply(s, s.turn, ruleMove(E.viewFor(s, s.turn)));
    assert.notEqual(s.winner, null);
  }
});
