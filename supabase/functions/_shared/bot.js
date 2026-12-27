// The computer player. It only gets viewFor(state, seat), so it never sees hidden cards.
import {
  RULES, rankOf, isWild, isRed3, isBlack3, sum, pointsOf, teamOf, minimumFor, isCanasta, canastasOf,
  hasOpened, isFrozen, pileBlocked, mustTake, canOpen
} from './engine.js';

export const byRank = cards => {
  const out = {};
  for (const c of cards) if (!isWild(c) && rankOf(c) !== '3') (out[rankOf(c)] ||= []).push(c);
  return out;
};

// Groups worth at least the minimum, spending as few wild cards as possible.
function opening(hand, need, start = null) {
  const used = new Set(start?.cards), rest = hand.filter(c => !used.has(c));
  const wild = rest.filter(isWild).sort((a, b) => pointsOf(a) - pointsOf(b));
  const groups = [];
  let points = start ? start.points : 0;
  const sets = Object.entries(byRank(rest)).filter(([r]) => r !== start?.rank)
    .sort((a, b) => sum(b[1]) - sum(a[1]));
  for (const [rank, cards] of sets) if (cards.length >= 3) {
    groups.push({ rank, cards });
    points += sum(cards);
  }
  for (const [rank, cards] of sets) {
    if (points >= need || !wild.length) break;
    if (cards.length !== 2) continue;
    const w = wild.pop();
    groups.push({ rank, cards: [...cards, w] });
    points += sum(cards) + pointsOf(w);
  }
  const first = groups[0] || start;
  if (points < need && first && wild.length) {
    const w = wild.pop();
    points += pointsOf(w);
    first.cards.push(w);
  }
  return points >= need ? groups : null;
}

function takeMove(v, team) {
  if (pileBlocked(v)) return null;
  const top = v.pile.at(-1), rank = rankOf(top), mine = v.hand.filter(c => rankOf(c) === rank);
  if (!hasOpened(v, team)) {
    if (mine.length < 2) return null;
    const start = { rank, cards: [...mine], points: sum(mine) + pointsOf(top) };
    const extra = opening(v.hand, minimumFor(v.scores[team]), start);
    return extra && { type: 'take', cards: start.cards, extra };
  }
  if (mine.length >= 2) return { type: 'take', cards: mine };
  if (isFrozen(v.pile)) return null;
  if (v.melds[team][rank]) return { type: 'take', cards: mine };
  const wild = v.hand.filter(isWild).sort((a, b) => pointsOf(a) - pointsOf(b));
  if (mine.length && wild.length && v.pile.length >= 4) return { type: 'take', cards: [mine[0], wild[0]] };
  return null;
}

// A wild card on a finished canasta is wasted, unless it empties the hand. This is the canasta that may take one
// because the player can close the round in this very turn; a pure canasta is never spoiled.
export function closingSpot(v, team) {
  if (canastasOf(v, team) < RULES.CANASTAS_TO_GO_OUT[v.players]) return null;
  const melds = Object.entries(v.melds[team]).filter(([r]) => r !== '3'), wild = v.hand.filter(isWild).length;
  const spare = m => RULES.MAX_WILD - m.filter(isWild).length;
  const spots = melds.filter(([, m]) => isCanasta(m) && m.some(isWild) && spare(m) > 0);
  if (!wild || !spots.length) return null;
  const sets = Object.entries(byRank(v.hand)).filter(([r, cards]) => !v.melds[team][r] && cards.length < 3).map(([, cards]) => cards.length);
  const pairs = Math.min(wild, sets.filter(n => n === 2).length); // a pair and a wild card make a meld
  const left = sets.reduce((t, n) => t + n, 0) - 2 * pairs + v.hand.filter(c => rankOf(c) === '3').length;
  const room = spots.reduce((t, [, m]) => t + spare(m), 0);
  return left <= 1 && wild - pairs <= room ? spots[0][0] : null;
}

function meldMove(v, team) {
  if (!hasOpened(v, team)) {
    const groups = opening(v.hand, minimumFor(v.scores[team]));
    if (groups?.length) return { type: 'meld', groups };
    // The whole hand at once needs no minimum.
    const all = Object.entries(byRank(v.hand)).filter(([, c]) => c.length >= 3).map(([rank, cards]) => ({ rank, cards }));
    return all.some(g => isCanasta(g.cards)) && canOpen(v, team, all, v.hand.length) ? { type: 'meld', groups: all } : null;
  }
  const melds = v.melds[team], need = RULES.CANASTAS_TO_GO_OUT[v.players];
  const ready = canastasOf(v, team) >= need;
  const room = ready ? v.hand.length : v.hand.length - 2; // cards that may leave the hand
  for (const [rank, cards] of Object.entries(byRank(v.hand))) {
    const n = Math.min(cards.length, room);
    if (n > 0 && (melds[rank] || n >= 3)) return { type: 'meld', groups: [{ rank, cards: cards.slice(0, n) }] };
  }
  const wild = v.hand.filter(isWild).sort((a, b) => pointsOf(a) - pointsOf(b));
  if (!wild.length) return null;
  // Can close now: pairs first, since they need a wild card each.
  const spot = closingSpot(v, team);
  if (spot) for (const [rank, cards] of Object.entries(byRank(v.hand))) {
    if (cards.length === 2) return { type: 'meld', groups: [{ rank, cards: [...cards, wild[0]] }] };
  }
  const open = Object.entries(melds).filter(([r]) => r !== '3').sort((a, b) => b[1].length - a[1].length);
  for (const [rank, cards] of open) {
    const missing = 7 - cards.length, spare = RULES.MAX_WILD - cards.filter(isWild).length;
    // Finishing a canasta may use up the hand if it is the one that lets us go out.
    const limit = canastasOf(v, team) + 1 >= need ? v.hand.length : room;
    if (missing > 0 && missing <= Math.min(spare, wild.length, limit)) {
      return { type: 'meld', groups: [{ rank, cards: wild.slice(0, missing) }] };
    }
  }
  // Nearly out: turn the last cards into melds instead of keeping them.
  if (ready && v.hand.length <= 4) {
    for (const [rank, cards] of Object.entries(byRank(v.hand))) {
      if (cards.length === 2) return { type: 'meld', groups: [{ rank, cards: [...cards, wild[0]] }] };
    }
  }
  if (spot) return { type: 'meld', groups: [{ rank: spot, cards: [wild[0]] }] };
  return null;
}

function discardMove(v, team) {
  const theirs = v.melds[1 - team], sets = byRank(v.hand), seen = {};
  for (const c of v.pile) seen[rankOf(c)] = (seen[rankOf(c)] || 0) + 1;
  const cost = c => {
    if (isBlack3(c)) return v.pile.length > 5 ? -20 : 5;
    if (isWild(c)) return 200 + pointsOf(c);
    const r = rankOf(c), n = sets[r].length;
    return (n - 1) * 30 + pointsOf(c) / 2 + (theirs[r] ? 40 + v.pile.length * 5 : 0) - (seen[r] || 0) * 6;
  };
  return { type: 'discard', card: [...v.hand].sort((a, b) => cost(a) - cost(b))[0] };
}

// Would this leave too few cards in the hand without the canastas needed to go out?
function strands(v, team, move) {
  const groups = move.type === 'take'
    ? [{ rank: rankOf(v.pile.at(-1)), cards: [...move.cards, v.pile.at(-1)] }, ...(move.extra || [])] : move.groups;
  const used = groups.reduce((t, g) => t + g.cards.length, 0);
  const left = v.hand.length + (move.type === 'take' ? v.pile.filter(c => !isRed3(c)).length : 0) - used;
  const done = groups.filter(g => {
    const before = v.melds[team][g.rank] || [];
    return !isCanasta(before) && before.length + g.cards.length >= 7;
  }).length;
  return left < 2 && canastasOf(v, team) + done < RULES.CANASTAS_TO_GO_OUT[v.players];
}

const draw = v => (mustTake(v) ? { type: 'take', cards: [] } : { type: 'draw' });

// Plays well by fixed rules, at once.
export function ruleMove(v) {
  const team = teamOf(v.seat);
  if (v.phase === 'draw') {
    const take = takeMove(v, team);
    return take && !strands(v, team, take) ? take : draw(v);
  }
  const meld = meldMove(v, team);
  return meld && !strands(v, team, meld) ? meld : discardMove(v, team);
}

// A move that is always legal, should the plan above be refused.
export const safeMove = v => (v.phase === 'draw' ? draw(v) : discardMove(v, teamOf(v.seat)));

// A weaker player: at each step it overlooks the good move with this probability (0-1).
export function carelessMove(v, mistakes, rng = Math.random) {
  const good = ruleMove(v);
  if (rng() >= mistakes || (v.phase === 'play' && closingSpot(v, teamOf(v.seat)))) return good; // never stops halfway through closing
  if (v.phase === 'draw') return draw(v);
  const cards = v.hand.filter(c => !isWild(c));
  return cards.length ? { type: 'discard', card: cards[Math.floor(rng() * cards.length)] } : discardMove(v, teamOf(v.seat));
}
