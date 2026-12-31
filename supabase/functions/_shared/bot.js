// The computer player. It only gets viewFor(state, seat), so it never sees hidden cards.
import {
  rulesOf, firstLap, canastasNeeded, spareWild, rankOf, isWild, isRed3, isBlack3, sum, pointsOf, teamOf, minimumFor, isCanasta, canastasOf,
  hasOpened, isFrozen, pileBlocked, mustTake, canOpen, canPick
} from './engine.js';

export const byRank = cards => {
  const out = {};
  for (const c of cards) if (!isWild(c) && rankOf(c) !== '3') (out[rankOf(c)] ||= []).push(c);
  return out;
};

// The cards that may be used now: not those just picked up with the pile, where the rules say so.
export const free = v => (v.locked?.length ? v.hand.filter(c => !v.locked.includes(c)) : v.hand);

// Groups worth at least the minimum, spending as few wild cards as possible.
function opening(v, need, start = null) {
  const { hand } = v, top = start ? [v.pile.at(-1)] : [];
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
  if (points < need && first && wild.length && spareWild(v, first === start ? [...first.cards, ...top] : first.cards) > 0) {
    const w = wild.pop();
    points += pointsOf(w);
    first.cards.push(w);
  }
  return points >= need ? groups : null;
}

function takeMove(v, team) {
  if (pileBlocked(v)) return null;
  const top = v.pile.at(-1), rank = rankOf(top), mine = v.hand.filter(c => rankOf(c) === rank);
  if (canPick(v)) return mine.length > 1 ? { type: 'take', cards: [] } : null; // three of a kind at once
  if (!hasOpened(v, team)) {
    if (mine.length < 2) return null;
    const start = { rank, cards: [...mine], points: sum(mine) + pointsOf(top) };
    const extra = opening(v, minimumFor(v.scores[team]), start);
    return extra && { type: 'take', cards: start.cards, extra };
  }
  if (mine.length >= 2) return { type: 'take', cards: mine };
  if (isFrozen(v.pile) || rulesOf(v).pairOnly) return null; // takes a pair
  if (v.melds[team][rank]) return { type: 'take', cards: mine };
  const wild = v.hand.filter(isWild).sort((a, b) => pointsOf(a) - pointsOf(b));
  if (mine.length && wild.length && v.pile.length >= 4) return { type: 'take', cards: [mine[0], wild[0]] };
  return null;
}

// A wild card on a finished canasta is wasted, unless it empties the hand. This is the canasta that may take one
// because the player can close the round in this very turn; a pure canasta is never spoiled.
export function closingSpot(v, team) {
  if (canastasOf(v, team) < canastasNeeded(v) || v.locked?.length) return null;
  const { closeByDiscard, keepWild } = rulesOf(v);
  const melds = Object.entries(v.melds[team]).filter(([r]) => r !== '3'), hand = free(v), wild = hand.filter(isWild).length;
  const spare = m => spareWild(v, m);
  // Where the last card must be a discard, any meld will do to be rid of the wild cards.
  const spots = melds.filter(([, m]) => (isCanasta(m) ? m.some(isWild) : closeByDiscard) && spare(m) > 0);
  if (!wild || !spots.length) return null;
  const sets = Object.entries(byRank(hand)).filter(([r, cards]) => !v.melds[team][r] && cards.length < 3).map(([, cards]) => cards.length);
  const pairs = Math.min(wild, sets.filter(n => n === 2).length); // a pair and a wild card make a meld
  const left = sets.reduce((t, n) => t + n, 0) - 2 * pairs + hand.filter(c => rankOf(c) === '3').length + v.hand.length - hand.length;
  // Where wild cards are never discarded, one natural card must be left to close with.
  if (keepWild && !left && !Object.entries(byRank(v.hand)).some(([r, cards]) => v.melds[team][r] || cards.length > 3)) return null;
  const room = spots.reduce((t, [, m]) => t + spare(m), 0);
  return left <= 1 && wild - pairs <= room ? spots[0][0] : null;
}

function meldMove(v, team) {
  if (firstLap(v)) return null;
  if (!hasOpened(v, team)) {
    const groups = opening(v, minimumFor(v.scores[team]));
    if (groups?.length) return { type: 'meld', groups };
    // The whole hand at once needs no minimum.
    const all = Object.entries(byRank(v.hand)).filter(([, c]) => c.length >= 3).map(([rank, cards]) => ({ rank, cards }));
    return all.some(g => isCanasta(g.cards)) && canOpen(v, team, all, v.hand.length) ? { type: 'meld', groups: all } : null;
  }
  const hand = free(v), melds = v.melds[team], need = canastasNeeded(v), keep = rulesOf(v).closeByDiscard ? 1 : 0; // the card to close with
  const ready = canastasOf(v, team) >= need;
  const room = v.locked?.length ? hand.length - 1 : v.hand.length - (ready ? keep : 2); // cards that may leave the hand
  // With 2 players and one card per turn, spreading out leaves no canasta, and then everything is minus. Wait with new
  // ranks: they are also the pairs that take the pile.
  const wait = !ready && v.players === 2 && rulesOf(v).allMinus && v.stockCount >= 20;
  const most = rulesOf(v).keepWild ? v.hand.filter(c => !isWild(c)).length - keep : room;
  for (const [rank, cards] of Object.entries(byRank(hand))) {
    const n = Math.min(cards.length, room, most);
    if (n > 0 && (melds[rank] || n >= (wait ? 5 : 3))) return { type: 'meld', groups: [{ rank, cards: cards.slice(0, n) }] };
  }
  const wild = hand.filter(isWild).sort((a, b) => pointsOf(a) - pointsOf(b));
  if (!wild.length) return null;
  // Can close now: pairs first, since they need a wild card each.
  const spot = closingSpot(v, team);
  if (spot) for (const [rank, cards] of Object.entries(byRank(hand))) {
    if (cards.length === 2) return { type: 'meld', groups: [{ rank, cards: [...cards, wild[0]] }] };
  }
  const open = Object.entries(melds).filter(([r]) => r !== '3').sort((a, b) => b[1].length - a[1].length);
  for (const [rank, cards] of open) {
    const missing = 7 - cards.length, spare = spareWild(v, cards);
    // Finishing a canasta may use up the hand if it is the one that lets us go out.
    const limit = canastasOf(v, team) + 1 >= need && !v.locked?.length ? v.hand.length - keep : room;
    if (missing > 0 && missing <= Math.min(spare, wild.length, limit)) {
      return { type: 'meld', groups: [{ rank, cards: wild.slice(0, missing) }] };
    }
  }
  // Nearly out: turn the last cards into melds instead of keeping them.
  if (ready && v.hand.length <= 4) {
    for (const [rank, cards] of Object.entries(byRank(hand))) {
      if (cards.length === 2) return { type: 'meld', groups: [{ rank, cards: [...cards, wild[0]] }] };
    }
  }
  if (spot && v.hand.length > keep) return { type: 'meld', groups: [{ rank: spot, cards: [wild[0]] }] };
  return null;
}

function discardMove(v, team) {
  const theirs = v.melds[1 - team], sets = byRank(v.hand), seen = {}, { pairOnly, keepWild, canastaShuts } = rulesOf(v);
  for (const c of v.pile) seen[rankOf(c)] = (seen[rankOf(c)] || 0) + 1;
  const cost = c => {
    if (isBlack3(c)) return v.pile.length > 5 ? -20 : 5;
    if (isWild(c)) return 200 + pointsOf(c);
    const r = rankOf(c), n = sets[r].length;
    // Where the pile takes a pair from the hand, few hold back a pair they could lay on their meld.
    const risk = !theirs[r] ? 0 : pairOnly || (canastaShuts && isCanasta(theirs[r])) ? -25 : 40 + v.pile.length * 5;
    return (n - 1) * 30 + pointsOf(c) / 2 + risk - (seen[r] || 0) * 6;
  };
  const hand = free(v), natural = hand.filter(c => !isWild(c));
  return { type: 'discard', card: (keepWild && natural.length ? natural : [...hand]).sort((a, b) => cost(a) - cost(b))[0] };
}

// Would this leave too few cards in the hand without the canastas needed to go out?
function strands(v, team, move) {
  if (canPick(v)) return false;
  const groups = move.type === 'take'
    ? [{ rank: rankOf(v.pile.at(-1)), cards: [...move.cards, v.pile.at(-1)] }, ...(move.extra || [])] : move.groups;
  const used = groups.reduce((t, g) => t + g.cards.length, 0);
  const left = v.hand.length + (move.type === 'take' ? v.pile.filter(c => !isRed3(c)).length : 0) - used;
  if (rulesOf(v).closeByDiscard && left < 1) return true;
  // One of the player's own cards must be left to discard.
  if (move.type === 'take' ? rulesOf(v).topOnly && v.pile.length > 1 && v.hand.length - used + 1 < 1 : v.locked?.length && free(v).length - used < 1) return true;
  if (rulesOf(v).keepWild) {
    const gone = new Set(groups.flatMap(g => g.cards));
    if (![...v.hand, ...(move.type === 'take' ? v.pile : [])].some(c => !gone.has(c) && !isWild(c) && !isRed3(c))) return true;
  }
  const done = groups.filter(g => {
    const before = v.melds[team][g.rank] || [];
    return !isCanasta(before) && before.length + g.cards.length >= 7;
  }).length;
  return left < 2 && canastasOf(v, team) + done < canastasNeeded(v);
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
  const cards = free(v).filter(c => !isWild(c));
  return cards.length ? { type: 'discard', card: cards[Math.floor(rng() * cards.length)] } : discardMove(v, teamOf(v.seat));
}
