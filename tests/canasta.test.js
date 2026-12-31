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

/* ---------- Søndergaard rules ---------- */

const soendergaard = (over = {}) => table({ rules: 'cs', turnNo: 8, ...over });

test('Søndergaard: 13 cards, draw one, nothing in the first lap, more natural cards than wild ones', () => {
  let s = E.newGame(4, seeded(3), 'cs');
  assert.ok(s.hands.every(h => h.length === 13));
  assert.equal(E.pileBlocked(s), null, 'the first player may take the card');
  s = E.apply(s, s.turn, { type: 'draw' });
  assert.equal(s.hands[s.turn].length, 14);
  assert.throws(() => E.apply(s, s.turn, { type: 'meld', groups: [] }), /første omgang/);
  const h = soendergaard({ melds: [{ 9: many('9', 3) }, {}], hands: hand([...many('2', 3), c('6'), c('7')]) });
  assert.throws(() => E.apply(h, 0, { type: 'meld', groups: [{ rank: '9', cards: many('2', 3) }] }), /flere ægte/);
});

test('Søndergaard: a discarded wild card blocks the pile, and then freezes it', () => {
  const s = E.apply(soendergaard({ melds: [{}, { 9: many('9', 3) }], hands: hand([c('2'), c('6'), c('7')], [c('9', 4), c('K'), c('5')]) }), 0, { type: 'discard', card: c('2') });
  assert.match(E.pileBlocked(s), /spærrer/);
  const later = { ...s, pile: [c('2'), c('9', 3)] };
  assert.throws(() => E.apply(later, 1, { type: 'take', cards: [] }), /frossen/);
  assert.throws(() => E.apply(later, 1, { type: 'take', cards: [c('9', 4)] }), /frossen/);
});

test('Søndergaard: the pile goes on a meld, but never on a canasta, not even with a pair in the hand', () => {
  const at = (n, h, cards) => () => E.apply(soendergaard({ phase: 'draw', melds: [{ 9: many('9', n) }, {}], pile: [c('5'), c('6'), c('9', 7)], hands: hand(h) }), 0, { type: 'take', cards });
  assert.doesNotThrow(at(3, [c('K'), c('Q')], []), 'the meld is enough');
  assert.throws(at(7, [c('K'), c('Q')], []), /canasta i 9'ere/);
  const K = soendergaard({ phase: 'draw', melds: [{ 9: many('9', 3) }, {}], pile: [c('5'), c('K', 7)], hands: hand([c('K'), c('2'), c('Q'), c('J')]) });
  assert.doesNotThrow(() => E.apply(K, 0, { type: 'take', cards: [c('K'), c('2')] }), 'one natural and a wild card, as in the American rules');
  const pair = soendergaard({ phase: 'draw', melds: [{ K: [...many('K', 5), c('2'), c('2', 1)] }, {}], pile: [c('5'), c('K', 7)], hands: hand([c('K', 5), c('K', 6), c('Q'), c('J')]) });
  assert.throws(() => E.apply(pair, 0, { type: 'take', cards: [c('K', 5), c('K', 6)] }), /canasta i konger/);
});

test('Søndergaard: the first player may take the card turned up into the hand, nobody else', () => {
  const s = E.newGame(4, seeded(5), 'cs'), n = s.pile.filter(x => !E.isRed3(x)).length, seat = s.turn;
  const got = E.apply(s, seat, { type: 'take', cards: [] });
  assert.equal(got.hands[seat].length, 13 + n);
  assert.deepEqual([got.pile, got.phase, got.melds], [[], 'play', [{}, {}]]);
  assert.throws(() => E.apply(got, seat, { type: 'draw' }), /allerede trukket/);
  const next = E.apply(got, seat, { type: 'discard', card: got.hands[seat].find(x => !E.isWild(x)) });
  assert.throws(() => E.apply(next, next.turn, { type: 'take', cards: [] }), /første omgang/);
  assert.throws(() => E.apply(E.newGame(4, seeded(5), 'dk'), seat, { type: 'take', cards: [] }), /første omgang/);
});

test('Søndergaard: only the top card of the pile is melded at once, the rest from the next turn', () => {
  let s = soendergaard({ phase: 'draw', melds: [{ 9: many('9', 3) }, {}], pile: [c('8'), c('8', 1), c('K', 1), c('9', 7)], hands: hand([c('8', 2), c('K'), c('Q'), c('7')]) });
  s = E.apply(s, 0, { type: 'take', cards: [] });
  const eights = { type: 'meld', groups: [{ rank: '8', cards: many('8', 3) }] };
  assert.throws(() => E.apply(s, 0, eights), /næste tur/);
  assert.throws(() => E.apply(s, 0, { type: 'discard', card: c('K', 1) }), /næste tur/);
  s = E.apply(s, 0, { type: 'discard', card: c('7') });
  for (let i = 0; i < 3; i++) { s = E.apply(s, s.turn, { type: 'draw' }); s = E.apply(s, s.turn, { type: 'discard', card: s.hands[s.turn][0] }); }
  s = E.apply(s, 0, { type: 'draw' });
  assert.doesNotThrow(() => E.apply(s, 0, eights));
});

test('Søndergaard: one own card must be left to discard after taking the pile', () => {
  const s = soendergaard({ phase: 'draw', melds: [{ 9: many('9', 3) }, {}], pile: [c('5'), c('6'), c('K', 7)], hands: hand([c('K'), c('K', 1)]) });
  assert.throws(() => E.apply(s, 0, { type: 'take', cards: [c('K'), c('K', 1)] }), /egne kort at kassere/);
  assert.doesNotThrow(() => E.apply({ ...s, hands: hand([c('K'), c('K', 1), c('Q')]) }, 0, { type: 'take', cards: [c('K'), c('K', 1)] }));
  const t = E.apply(soendergaard({ phase: 'draw', melds: [{ 9: many('9', 3) }, {}], pile: [c('5'), c('6'), c('9', 7)], hands: hand([c('9', 4)]) }), 0, { type: 'take', cards: [] });
  assert.throws(() => E.apply(t, 0, { type: 'meld', groups: [{ rank: '9', cards: [c('9', 4)] }] }), /egne kort at kassere/);
});

test('Søndergaard: one canasta and a last card on the pile close the round; before that a card must stay', () => {
  const lay = { type: 'meld', groups: [{ rank: '9', cards: [c('9', 6)] }] };
  const s = soendergaard({ melds: [{ 9: many('9', 6) }, {}], hands: hand([c('9', 6), c('2')]) });
  const closed = E.apply(E.apply(s, 0, lay), 0, { type: 'discard', card: c('2') });
  assert.equal(closed.phase, 'over');
  assert.equal(closed.result.teams[0].out, 100);
  assert.throws(() => E.apply({ ...s, hands: hand([c('9', 6)]) }, 0, lay), /lukke med/);
  assert.throws(() => E.apply({ ...s, melds: [{ 9: many('9', 3) }, {}] }, 0, lay), /mindst 2 kort, indtil I har en canasta/);
  assert.throws(() => E.apply({ ...s, melds: [{ 9: many('9', 3) }, {}], hands: hand([c('6')]) }, 0, { type: 'discard', card: c('6') }), /ikke lukke/);
});

test('Søndergaard: a side without a canasta counts everything as minus', () => {
  const reds = [[c('3', 1)], [c('3', 2)]];
  assert.ok(reds.flat().every(E.isRed3));
  const end = E.apply(soendergaard({ phase: 'draw', stock: [], pile: [c('4')], reds, melds: [{ 9: many('9', 3) }, { 8: many('8', 7) }], hands: hand([c('K')], [c('Q')]) }), 0, { type: 'draw' });
  const [us, them] = end.result.teams;
  assert.deepEqual([us.cards, us.reds, us.canastas], [-30, -100, 0]);
  assert.equal(us.total, -130 + us.hand);
  assert.ok(us.hand <= -10);
  assert.deepEqual([them.cards, them.reds, them.canastas], [70, 100, 500]);
});

test('Søndergaard: computer players only make legal moves, and every game ends', () => {
  for (const n of [2, 4]) for (let i = 0; i < 40; i++) {
    let s = E.newGame(n, seeded(i), 'cs'), moves = 0;
    while (s.winner === null && moves++ < 8000) s = s.phase === 'over' ? E.apply(s, 0, { type: 'next' }) : E.apply(s, s.turn, ruleMove(E.viewFor(s, s.turn)));
    assert.notEqual(s.winner, null);
  }
});
