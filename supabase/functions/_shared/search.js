// The look-ahead of the strong computer players. It imagines hands the others could hold, given everything
// that has been on the table, plays each possible move to the end of the round in many such deals,
// and picks the move that wins the game most often. It only gets viewFor(state, seat).
import {
  RULES, act, rankOf, isWild, isCanasta, isRed3, isBlack3, pointsOf, teamOf, hasOpened, minimumFor, pileBlocked, sum, spareWild, rulesOf, firstLap, canPick
} from './engine.js';
import { ruleMove, byRank, closingSpot, free } from './bot.js';

const copy = s => ({
  ...s, scores: [...s.scores], stock: [...s.stock], pile: [...s.pile], hands: s.hands.map(h => [...h]),
  melds: s.melds.map(m => { const o = {}; for (const r in m) o[r] = [...m[r]]; return o; }),
  reds: s.reds.map(r => [...r]), locked: s.locked || [], laid: [...s.laid], before: [...s.before], known: undefined
});
const view = s => ({ ...s, seat: s.turn, hand: s.hands[s.turn], counts: s.hands.map(h => h.length), stockCount: s.stock.length });

// One way the hidden cards could lie.
export function imagine(v, rng) {
  const known = v.known || v.counts.map(() => []), gone = new Set([...v.hand, ...v.pile, ...v.reds.flat()]);
  for (const m of v.melds) for (const r in m) for (const c of m[r]) gone.add(c);
  known.forEach((cs, i) => i !== v.seat && cs.forEach(c => gone.add(c)));
  const reds = [], free = [];
  for (let c = 0; c < 108; c++) if (!gone.has(c)) (isRed3(c) ? reds : free).push(c);
  for (let i = free.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1)), t = free[i];
    free[i] = free[j]; free[j] = t;
  }
  const hands = v.counts.map((n, i) => (i === v.seat ? [...v.hand] : [...known[i], ...free.splice(0, n - known[i].length)]));
  for (const c of reds) free.splice(Math.floor(rng() * (free.length + 1)), 0, c); // red threes are never in a hand
  return { ...v, hands, stock: free };
}

// How good the score is for a team: roughly the chance of winning the game from here.
function worth(s, team) {
  if (s.winner !== null) return s.winner === team ? 1 : 0;
  const mine = s.scores[team], theirs = s.scores[1 - team], left = Math.max(0, RULES.GOAL - Math.max(mine, theirs));
  return 1 / (1 + Math.exp((theirs - mine) / (450 + left * 0.22)));
}

function candidates(v) {
  const team = teamOf(v.seat), list = [ruleMove(v)], hand = free(v), wild = hand.filter(isWild).sort((a, b) => pointsOf(a) - pointsOf(b));
  const sets = Object.entries(byRank(hand));
  if (v.phase === 'draw') {
    list.push({ type: 'draw' });
    if (canPick(v)) list.push({ type: 'take', cards: [] });
    else if (!pileBlocked(v)) {
      const rank = rankOf(v.pile.at(-1)), mine = v.hand.filter(c => rankOf(c) === rank);
      if (hasOpened(v, team)) {
        if (mine.length > 1) list.push({ type: 'take', cards: mine }, { type: 'take', cards: mine.slice(0, 2) });
        if (v.melds[team][rank]) list.push({ type: 'take', cards: [] });
        if (mine.length && wild.length && !isCanasta(v.melds[team][rank] || [])) list.push({ type: 'take', cards: [mine[0], wild[0]] });
      } else if (mine.length > 1 && wild.length) {
        for (let n = 1; n <= Math.min(3, wild.length); n++) list.push({ type: 'take', cards: [...mine, ...wild.slice(-n)] });
      }
    }
    return list;
  }
  const melds = v.melds[team];
  if (firstLap(v)) { /* only a discard */ } else if (hasOpened(v, team)) {
    for (const [rank, cards] of sets) {
      if (melds[rank] || cards.length >= 3) list.push({ type: 'meld', groups: [{ rank, cards }] });
      else if (cards.length === 2 && wild.length) list.push({ type: 'meld', groups: [{ rank, cards: [...cards, wild[0]] }] });
    }
    const spot = closingSpot(v, team);
    if (wild.length) for (const rank in melds) if (rank !== '3' && (!isCanasta(melds[rank]) || rank === spot)) {
      const missing = 7 - melds[rank].length;
      list.push({ type: 'meld', groups: [{ rank, cards: [wild[0]] }] });
      if (missing > 1 && missing <= Math.min(3, wild.length)) list.push({ type: 'meld', groups: [{ rank, cards: wild.slice(0, missing) }] });
    }
    const threes = hand.filter(isBlack3);
    if (threes.length > 2) list.push({ type: 'meld', groups: [{ rank: '3', cards: threes }] });
  } else {
    // First meld: every single set, and every pair of sets, that is worth enough.
    const need = minimumFor(v.scores[team]), sizes = [];
    for (const [rank, cards] of sets) {
      if (cards.length >= 3) sizes.push({ rank, cards });
      if (cards.length >= 2) for (let n = 1; n <= Math.min(3, wild.length); n++) sizes.push({ rank, cards: [...cards, ...wild.slice(-n)] });
    }
    for (let i = sizes.length; i--;) if (spareWild(v, sizes[i].cards) < 0) sizes.splice(i, 1);
    const ok = [];
    sizes.forEach((a, i) => {
      if (sum(a.cards) >= need) ok.push([a]);
      sizes.slice(i + 1).forEach(b => {
        if (a.rank !== b.rank && !a.cards.some(c => b.cards.includes(c)) && sum(a.cards) < need && sum(b.cards) < need && sum(a.cards) + sum(b.cards) >= need) ok.push([a, b]);
      });
    });
    const spent = g => g.flatMap(x => x.cards).reduce((t, c) => t + (isWild(c) ? 3 : 1), 0);
    ok.sort((a, b) => spent(a) - spent(b)).slice(0, 5).forEach(groups => list.push({ type: 'meld', groups }));
  }
  const seen = new Set();
  for (const c of v.hand) {
    const r = isBlack3(c) ? 'black' : rankOf(c);
    if (rulesOf(v).keepWild && isWild(c) && !v.hand.every(isWild)) continue;
    if (!seen.has(r)) { seen.add(r); list.push({ type: 'discard', card: c }); }
  }
  return list;
}

const key = m => JSON.stringify([m.type, m.card === undefined ? '' : rankOf(m.card),
  [...(m.cards || [])].sort(), [...(m.groups || m.extra || [])].map(g => [g.rank, [...g.cards].sort()]).sort()]);

export function searchMove(v, { sims = 400, ms = 2500, rng = Math.random } = {}) {
  const team = teamOf(v.seat), seen = new Set(), until = Date.now() + ms;
  const start = () => { const s = copy(imagine(v, rng)); s.seat = undefined; return s; };
  let alive = [];
  for (const move of candidates(v)) {
    const k = key(move);
    if (seen.has(k)) continue;
    seen.add(k);
    try { act(start(), v.seat, move); alive.push({ move, total: 0, n: 0 }); } catch { /* not allowed */ }
  }
  if (alive.length < 2) return alive[0]?.move || ruleMove(v);
  const passes = Math.ceil(Math.log2(alive.length));
  for (let p = 0; p < passes && alive.length > 1; p++) {
    const deals = Math.max(2, Math.round(sims / passes / alive.length));
    for (let i = 0; i < deals; i++) {
      if (Date.now() > until) break;
      const world = start(); // the same deal for every move, so that luck does not decide
      for (const a of alive) {
        const s = copy(world);
        try {
          act(s, v.seat, a.move);
          while (s.phase !== 'over') act(s, s.turn, ruleMove(view(s)));
          a.total += worth(s, team);
        } catch { a.total += 0.3; }
        a.n++;
      }
    }
    alive.sort((a, b) => b.total / b.n - a.total / a.n);
    alive = alive.slice(0, Math.ceil(alive.length / 2));
  }
  return alive[0].move;
}
