// Classic Canasta rules. Pure: apply() returns a new state and throws on an illegal move.
// Cards are numbers 0-107: two 52-card decks (0-103) and four jokers (104-107).

export const RULES = {
  GOAL: 5000,
  DEAL: { 2: 15, 4: 11 },
  DRAW: { 2: 2, 4: 1 },
  CANASTAS_TO_GO_OUT: { 2: 2, 4: 1 },
  MAX_WILD: 3,
  NATURAL: 500, MIXED: 300, OUT: 100, CONCEALED: 200, RED3: 100, ALL_RED3: 800
};

const NAMES = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
export const rankOf = c => (c >= 104 ? 'JOKER' : NAMES[c % 13]);
export const suitOf = c => (c >= 104 ? '' : 'SHDC'[Math.floor((c % 52) / 13)]);
export const isRed = c => 'HD'.includes(suitOf(c) || '-');
export const isWild = c => c >= 104 || rankOf(c) === '2';
export const isRed3 = c => rankOf(c) === '3' && isRed(c);
export const isBlack3 = c => rankOf(c) === '3' && !isRed(c);
export function pointsOf(c) {
  const r = rankOf(c);
  if (r === 'JOKER') return 50;
  if (r === 'A' || r === '2') return 20;
  if (isRed3(c)) return 100;
  return ['3', '4', '5', '6', '7'].includes(r) ? 5 : 10;
}
export const sum = cards => cards.reduce((t, c) => t + pointsOf(c), 0);
export const teamOf = seat => seat % 2;
export const minimumFor = score => (score < 0 ? 15 : score < 1500 ? 50 : score < 3000 ? 90 : 120);
export const isCanasta = cards => cards.length >= 7;
export const canastaValue = cards => (!isCanasta(cards) ? 0 : cards.some(isWild) ? RULES.MIXED : RULES.NATURAL);
export const hasOpened = (s, team) => Object.keys(s.melds[team]).length > 0;
export const canastasOf = (s, team) => Object.values(s.melds[team]).filter(isCanasta).length;
export const isFrozen = pile => pile.some(c => isWild(c) || isRed3(c));

const fail = msg => { throw new Error(msg); };

function shuffle(cards, rng) {
  for (let i = cards.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  return cards;
}

export function newGame(players, rng = Math.random) {
  if (players !== 2 && players !== 4) fail('Canasta is for 2 or 4 players');
  return deal({ players, scores: [0, 0], round: 0, dealer: Math.floor(rng() * players) }, rng);
}

function deal(prev, rng) {
  const { players } = prev;
  const s = {
    players, scores: [...prev.scores], round: prev.round + 1, dealer: (prev.dealer + 1) % players,
    stock: shuffle(Array.from({ length: 108 }, (_, i) => i), rng), pile: [],
    hands: Array.from({ length: players }, () => []),
    melds: [{}, {}], reds: [[], []],
    turnNo: 0,
    // For going out concealed: the turn each player first melded (-1 once they added to a partner's meld),
    // and the ranks their team had on the table when the current turn began.
    laid: Array(players).fill(null), before: [],
    phase: 'draw', last: null, result: null, winner: null
  };
  for (let i = 0; i < players; i++) drawInto(s, i, RULES.DEAL[players]);
  do s.pile.push(s.stock.pop()); while (isWild(s.pile.at(-1)) || isRed3(s.pile.at(-1)));
  s.turn = (s.dealer + 1) % players;
  return s;
}

// Red threes go straight to the table and are replaced from the stock.
function drawInto(s, seat, n) {
  const got = [];
  while (got.length < n && s.stock.length) {
    const c = s.stock.pop();
    if (isRed3(c)) s.reds[teamOf(seat)].push(c);
    else got.push(c);
  }
  s.hands[seat].push(...got);
  return got;
}

function checkMeld(cards, rank) {
  const wild = cards.filter(isWild).length, natural = cards.length - wild;
  if (rank === '3') {
    if (wild || cards.some(isRed3) || cards.length < 3) fail('Black threes need three or more, without wild cards');
    return;
  }
  if (cards.length < 3) fail('A meld needs at least 3 cards');
  if (natural < 2) fail('A meld needs at least 2 natural cards');
  if (wild > RULES.MAX_WILD) fail('A meld can hold at most 3 wild cards');
}

// Lays groups [{ rank, cards }] for a seat. `top` is the discard being taken, if any.
function lay(s, seat, groups, top = null) {
  const team = teamOf(seat), hand = s.hands[seat], opened = hasOpened(s, team);
  const used = groups.flatMap(g => g.cards);
  if (!used.length && top === null) fail('Choose some cards first');
  if (new Set(used).size !== used.length) fail('The same card is used twice');
  if (used.some(c => !hand.includes(c))) fail('That card is not in your hand');
  if (new Set(groups.map(g => g.rank)).size !== groups.length) fail('Only one meld of each rank');
  let points = 0;
  const threes = groups.some(g => g.rank === '3');
  for (const g of groups) {
    const cards = top !== null && rankOf(top) === g.rank ? [...g.cards, top] : g.cards;
    if (!NAMES.includes(g.rank) || g.rank === '2') fail('Wild cards need a meld to go on');
    if (cards.some(c => !isWild(c) && rankOf(c) !== g.rank)) fail('A meld holds cards of one rank');
    const before = s.melds[team][g.rank] || [];
    if (s.before.includes(g.rank)) s.laid[seat] = -1;
    checkMeld([...before, ...cards], g.rank);
    points += sum(cards);
    s.melds[team][g.rank] = [...before, ...cards];
  }
  const need = minimumFor(s.scores[team]);
  if (!opened && points < need) fail(`Your first meld needs ${need} points, this is ${points}`);
  s.hands[seat] = hand.filter(c => !used.includes(c));
  if (top !== null) {
    const rest = s.pile.slice(0, -1);
    s.reds[team].push(...rest.filter(isRed3));
    s.hands[seat].push(...rest.filter(c => !isRed3(c)));
    s.pile = [];
  }
  if (s.laid[seat] === null) s.laid[seat] = s.turnNo;
  const left = s.hands[seat].length, ready = canastasOf(s, team) >= RULES.CANASTAS_TO_GO_OUT[s.players];
  if (threes && (left > 1 || !ready)) fail('Black threes can only be melded when you go out');
  if (left < 2 && !ready) {
    const n = RULES.CANASTAS_TO_GO_OUT[s.players];
    fail(`Keep at least 2 cards until you have ${n === 1 ? 'a canasta' : n + ' canastas'}`);
  }
  if (left === 0) finish(s, seat);
}

function finish(s, out) {
  const teams = [0, 1].map(team => {
    const melds = Object.values(s.melds[team]), n = s.reds[team].length;
    const red = n === 4 ? RULES.ALL_RED3 : n * RULES.RED3;
    const concealed = out !== null && s.laid[out] === s.turnNo
      && Object.entries(s.melds[teamOf(out)]).some(([r, m]) => isCanasta(m) && !s.before.includes(r));
    const row = {
      cards: sum(melds.flat()),
      canastas: melds.reduce((t, m) => t + canastaValue(m), 0),
      reds: melds.length ? red : -red || 0,
      out: out !== null && teamOf(out) === team ? (concealed ? RULES.CONCEALED : RULES.OUT) : 0,
      hand: -s.hands.reduce((t, h, i) => t + (teamOf(i) === team ? sum(h) : 0), 0) || 0
    };
    row.total = row.cards + row.canastas + row.reds + row.out + row.hand;
    return row;
  });
  s.scores = s.scores.map((v, t) => v + teams[t].total);
  s.result = { out, teams };
  s.phase = 'over';
  const [a, b] = s.scores;
  if (Math.max(a, b) >= RULES.GOAL && a !== b) s.winner = a > b ? 0 : 1;
}

// Why the pile cannot be taken at all, or null.
export function pileBlocked(s) {
  const top = s.pile.at(-1);
  if (top === undefined) return 'The pile is empty';
  if (isWild(top)) return 'A wild card on top blocks the pile';
  if (rankOf(top) === '3') return 'A three on top blocks the pile';
  return null;
}

/* Moves:
   { type: 'draw' }                        from the stock (ends the round when the stock is empty)
   { type: 'take', cards, extra: groups }  take the pile: cards from hand that go with the top card
   { type: 'meld', groups: [{ rank, cards }] }
   { type: 'discard', card }
   { type: 'next' }                        deal the next round */
export function apply(state, seat, move, rng = Math.random) {
  if (move.type === 'next') {
    if (state.phase !== 'over' || state.winner !== null) fail('The round is not over');
    return deal(state, rng);
  }
  if (state.phase === 'over') fail('The round is over');
  if (seat !== state.turn) fail('It is not your turn');
  const s = structuredClone(state), team = teamOf(seat);
  s.last = { seat, type: move.type };
  if (move.type === 'draw') {
    if (s.phase !== 'draw') fail('You have already drawn');
    const got = drawInto(s, seat, RULES.DRAW[s.players]);
    s.last.cards = got;
    if (got.length) s.phase = 'play';
    else finish(s, null);
  } else if (move.type === 'take') {
    if (s.phase !== 'draw') fail('You have already drawn');
    const blocked = pileBlocked(s);
    if (blocked) fail(blocked);
    const top = s.pile.at(-1), rank = rankOf(top), cards = move.cards || [];
    const naturals = cards.filter(c => rankOf(c) === rank).length;
    if (!hasOpened(s, team) && naturals < 2) fail(`Before your first meld you need two natural ${rank}s to take the pile`);
    if (isFrozen(s.pile) && naturals < 2) fail(`The pile is frozen: you need two natural ${rank}s`);
    s.last.count = s.pile.length;
    s.phase = 'play';
    lay(s, seat, [{ rank, cards }, ...(move.extra || [])], top);
  } else if (move.type === 'meld') {
    if (s.phase !== 'play') fail('Draw a card first');
    s.last.ranks = move.groups.map(g => g.rank);
    lay(s, seat, move.groups);
  } else if (move.type === 'discard') {
    if (s.phase !== 'play') fail('Draw a card first');
    const hand = s.hands[seat];
    if (!hand.includes(move.card)) fail('That card is not in your hand');
    if (hand.length === 1 && canastasOf(s, team) < RULES.CANASTAS_TO_GO_OUT[s.players]) fail('You cannot go out yet');
    s.hands[seat] = hand.filter(c => c !== move.card);
    s.pile.push(move.card);
    s.last.card = move.card;
    if (!s.hands[seat].length) finish(s, seat);
    else {
      s.turn = (seat + 1) % s.players;
      s.turnNo++;
      s.before = Object.keys(s.melds[teamOf(s.turn)]);
      s.phase = 'draw';
    }
  } else fail('Unknown move');
  return s;
}

// What one seat may see: its own hand, and only the number of cards elsewhere.
export function viewFor(s, seat) {
  const v = structuredClone(s);
  v.seat = seat;
  v.counts = s.hands.map(h => h.length);
  v.hand = v.hands[seat];
  v.stockCount = s.stock.length;
  if (v.last?.type === 'draw' && v.last.seat !== seat) delete v.last.cards;
  delete v.hands;
  delete v.stock;
  return v;
}
