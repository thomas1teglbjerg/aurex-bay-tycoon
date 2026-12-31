// Canasta by three sets of rules: 'us' (classic American), 'dk' (as commonly played in Denmark) and 'cs' (Søndergaard). Pure: apply() returns a new state and throws on an illegal move.
// Cards are numbers 0-107: two 52-card decks (0-103) and four jokers (104-107).

export const RULES = {
  GOAL: 5000,
  DEAL: { 2: 15, 4: 11 },
  DRAW: { 2: 2, 4: 1 },
  CANASTAS_TO_GO_OUT: { 2: 2, 4: 1 },
  maxWild: () => 3, // in a meld with this many natural cards
  NATURAL: 500, MIXED: 300, OUT: 100, CONCEALED: 200, RED3: 100, ALL_RED3: 800
};

// Danish: always more natural cards than wild ones, wild cards are never discarded, the pile takes a pair,
// nobody melds or takes the pile in the first lap, and the round is closed with a card on the pile.
const DANISH = {
  ...RULES, DEAL: { 2: 15, 4: 13 }, DRAW: { 2: 2, 4: 2 }, CANASTAS_TO_GO_OUT: { 2: 2, 4: 2 }, maxWild: natural => natural - 1,
  majority: true, firstLap: true, closeByDiscard: true, keepWild: true, pairOnly: true
};
// Christian Søndergaard's own rules: the Danish ones, but wild cards may be discarded (and freeze the pile), the pile
// also goes on a meld that is not a canasta yet, and a side without a canasta counts everything it has as minus.
// A rank that is a canasta closes the pile for that side. The first player may take the card turned up at the start into
// the hand instead of drawing. Of a pile that is taken only the top card may be used in the same turn: the
// rest is neither melded nor discarded.
const SOENDERGAARD = {
  ...DANISH, DRAW: { 2: 1, 4: 1 }, CANASTAS_TO_GO_OUT: { 2: 1, 4: 1 },
  keepWild: false, pairOnly: false, canastaShuts: true, allMinus: true, firstPick: true, topOnly: true
};
const SETS = { us: RULES, dk: DANISH, cs: SOENDERGAARD };
export const rulesOf = s => SETS[s.rules] || RULES;
// The very first turn: may the card turned up at the start be taken into the hand?
export const canPick = s => !!rulesOf(s).firstPick && s.turnNo === 0 && s.phase === 'draw' && s.pile.length > 0;
export const firstLap = s => !!rulesOf(s).firstLap && s.turnNo < s.players;

const NAMES = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
export const rankOf = c => (c >= 104 ? 'JOKER' : NAMES[c % 13]);
const PLURAL = { A: 'esser', J: 'knægte', Q: 'damer', K: 'konger', JOKER: 'jokere' };
export const pluralRank = r => PLURAL[r] || `${r}'ere`;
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

// How many more wild cards a meld may take.
export function spareWild(s, cards) {
  const wild = cards.filter(isWild).length;
  return rulesOf(s).maxWild(cards.length - wild) - wild;
}
export const canastasNeeded = s => rulesOf(s).CANASTAS_TO_GO_OUT[s.players];

const wanted = s => (canastasNeeded(s) === 1 ? 'en canasta' : `${canastasNeeded(s)} canastaer`);

const fail = msg => { throw new Error(msg); };

function shuffle(cards, rng) {
  for (let i = cards.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  return cards;
}

export function newGame(players, rng = Math.random, rules = 'us') {
  if (players !== 2 && players !== 4) fail('Canasta er for 2 eller 4 spillere');
  return deal({ players, rules, scores: [0, 0], round: 0, dealer: Math.floor(rng() * players) }, rng);
}

function deal(prev, rng) {
  const { players } = prev;
  const s = {
    players, rules: prev.rules, scores: [...prev.scores], round: prev.round + 1, dealer: (prev.dealer + 1) % players,
    stock: shuffle(Array.from({ length: 108 }, (_, i) => i), rng), pile: [],
    hands: Array.from({ length: players }, () => []),
    melds: [{}, {}], reds: [[], []],
    turnNo: 0, locked: [], // locked: cards from the pile that may not be used this turn
    // For going out concealed: the turn each player first melded (-1 once they added to a partner's meld),
    // and the ranks their team had on the table when the current turn began.
    laid: Array(players).fill(null), before: [],
    phase: 'draw', last: null, result: null, winner: null,
    known: Array.from({ length: players }, () => []) // cards everyone saw a player pick up with the pile
  };
  for (let i = 0; i < players; i++) drawInto(s, i, rulesOf(s).DEAL[players]);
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

export function checkMeld(s, cards, rank) {
  const wild = cards.filter(isWild).length, natural = cards.length - wild;
  if (rank === '3') {
    if (wild || cards.some(isRed3) || cards.length < 3) fail('Sorte treere kræver mindst 3 kort og ingen jokere');
    return;
  }
  if (cards.length < 3) fail('En udlægning skal have mindst 3 kort');
  if (natural < 2) fail('En udlægning skal have mindst 2 ægte kort');
  if (spareWild(s, cards) < 0) fail(rulesOf(s).majority ? 'Der skal være flere ægte kort end jokere og toere' : 'En udlægning må højst have 3 jokere eller toere');
}

// Closing the round in one go from the stock: such a hand needs no minimum for the first meld.
const closesAtOnce = (s, groups, handSize) => !rulesOf(s).closeByDiscard && handSize - groups.reduce((n, g) => n + g.cards.length, 0) < 2
  && groups.filter(g => isCanasta(g.cards)).length >= canastasNeeded(s);

// Are these groups enough for the side's first meld, laid from the hand after drawing?
export const canOpen = (s, team, groups, handSize) =>
  sum(groups.flatMap(g => g.cards)) >= minimumFor(s.scores[team]) || closesAtOnce(s, groups, handSize);

// Puts cards from the pile in a hand and empties the pile.
function pickUp(s, seat, cards) {
  const rest = cards.filter(c => !isRed3(c));
  s.reds[teamOf(seat)].push(...cards.filter(isRed3));
  s.hands[seat].push(...rest);
  s.known?.[seat].push(...rest);
  s.pile = [];
  return rest;
}

// Lays groups [{ rank, cards }] for a seat. `top` is the discard being taken, if any.
function lay(s, seat, groups, top = null) {
  const team = teamOf(seat), hand = s.hands[seat], opened = hasOpened(s, team);
  const used = groups.flatMap(g => g.cards);
  if (!used.length && top === null) fail('Vælg nogle kort først');
  if (new Set(used).size !== used.length) fail('Det samme kort er brugt to gange');
  if (used.some(c => !hand.includes(c))) fail('Kortet er ikke på din hånd');
  if (s.locked?.length && used.some(c => s.locked.includes(c))) fail('Kort fra bunken må først lægges ud i din næste tur');
  if (new Set(groups.map(g => g.rank)).size !== groups.length) fail('Der kan kun være én udlægning af hver værdi');
  let points = 0;
  const threes = groups.some(g => g.rank === '3');
  for (const g of groups) {
    const cards = top !== null && rankOf(top) === g.rank ? [...g.cards, top] : g.cards;
    if (!NAMES.includes(g.rank) || g.rank === '2') fail('Jokere og toere skal lægges til en udlægning');
    if (cards.some(c => !isWild(c) && rankOf(c) !== g.rank)) fail('En udlægning skal have kort af samme værdi');
    const before = s.melds[team][g.rank] || [];
    if (s.before.includes(g.rank)) s.laid[seat] = -1;
    checkMeld(s, [...before, ...cards], g.rank);
    points += sum(cards);
    s.melds[team][g.rank] = [...before, ...cards];
  }
  const need = minimumFor(s.scores[team]);
  if (!opened && points < need && !(top === null && closesAtOnce(s, groups, hand.length))) fail(`Første udlægning kræver ${need} point, du har ${points}${top === null ? '' : '. Vælg alle de kort, du vil lægge ud, også jokere og toere, og tryk på bunken'}`);
  s.hands[seat] = hand.filter(c => !used.includes(c));
  if (top !== null) {
    const rest = pickUp(s, seat, s.pile.slice(0, -1));
    if (rulesOf(s).topOnly) s.locked = rest;
  }
  if (s.locked?.length && s.hands[seat].every(c => s.locked.includes(c))) fail('Behold et af dine egne kort at kassere. Kort fra bunken må først bruges i din næste tur');
  if (s.laid[seat] === null) s.laid[seat] = s.turnNo;
  const left = s.hands[seat].length, ready = canastasOf(s, team) >= canastasNeeded(s);
  if (rulesOf(s).closeByDiscard && !left) fail(ready ? 'Behold ét kort at lukke med' : `Behold mindst 2 kort, indtil I har ${wanted(s)}`);
  if (rulesOf(s).keepWild) {
    if (s.hands[seat].every(isWild)) fail('Behold et ægte kort, for jokere og toere må ikke kasseres');
  }
  if (threes && (left > 1 || !ready)) fail('Sorte treere kan kun lægges ud, når du lukker spillet');
  if (left < 2 && !ready) fail(`Behold mindst 2 kort, indtil I har ${wanted(s)}`);
  if (left === 0) finish(s, seat);
}

function finish(s, out) {
  const teams = [0, 1].map(team => {
    const melds = Object.values(s.melds[team]), n = s.reds[team].length;
    const red = n === 4 ? RULES.ALL_RED3 : n * RULES.RED3;
    const concealed = !rulesOf(s).closeByDiscard && out !== null && s.laid[out] === s.turnNo
      && Object.entries(s.melds[teamOf(out)]).some(([r, m]) => isCanasta(m) && !s.before.includes(r));
    const minus = rulesOf(s).allMinus && !melds.some(isCanasta);
    const row = {
      cards: sum(melds.flat()) * (minus ? -1 : 1) || 0,
      canastas: melds.reduce((t, m) => t + canastaValue(m), 0),
      reds: melds.length && !minus ? red : -red || 0,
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

// The round was closed with a discard: that last card lies face down on the pile.
export const closedByDiscard = s => s.phase === 'over' && s.last?.type === 'discard';

// Why the pile cannot be taken at all, or null.
export function pileBlocked(s) {
  const top = s.pile.at(-1);
  if (top === undefined) return 'Bunken er tom';
  if (canPick(s)) return null;
  if (firstLap(s)) return 'I første omgang må ingen tage bunken';
  if (isWild(top)) return 'En joker eller toer øverst spærrer bunken';
  if (rankOf(top) === '3') return 'En treer øverst spærrer bunken';
  if (rulesOf(s).canastaShuts && isCanasta(s.melds[teamOf(s.turn)][rankOf(top)] || [])) return `I har canasta i ${pluralRank(rankOf(top))}. Så kan I ikke tage bunken`;
  if (s.pile.length === 1 && (s.hands ? s.hands[s.turn].length : s.counts[s.turn]) === 1) return 'Med ét kort på hånden må du ikke tage en bunke på ét kort';
  return null;
}

// With an empty stock a player must take the pile when its top card fits one of the side's melds.
export function mustTake(s) {
  const team = teamOf(s.turn);
  return !rulesOf(s).closeByDiscard && (s.stock ? s.stock.length : s.stockCount) === 0 && !pileBlocked(s) && !isFrozen(s.pile) && !!s.melds[team][rankOf(s.pile.at(-1))];
}

/* Moves:
   { type: 'draw' }                        from the stock (ends the round when the stock is empty)
   { type: 'take', cards, extra: groups }  take the pile: cards from hand that go with the top card.
                                           In the very first turn (canPick) it only goes into the hand
   { type: 'meld', groups: [{ rank, cards }] }
   { type: 'discard', card }
   { type: 'next' }                        deal the next round */
export function apply(state, seat, move, rng = Math.random) {
  if (move.type === 'next') {
    if (state.phase !== 'over' || state.winner !== null) fail('Runden er ikke slut');
    return { ...state, ...deal(state, rng) }; // keeps what the page has added, such as the difficulty
  }
  return act(structuredClone(state), seat, move);
}

// The same as apply(), but changes `s` itself. For the computer player's look-ahead; a refused move leaves `s` unusable.
export function act(s, seat, move) {
  if (s.phase === 'over') fail('Runden er slut');
  if (seat !== s.turn) fail('Det er ikke din tur');
  const team = teamOf(seat);
  s.last = { seat, type: move.type };
  if (move.type === 'draw') {
    if (s.phase !== 'draw') fail('Du har allerede trukket');
    if (mustTake(s)) fail('Trækbunken er tom. Du skal tage bunken, for det øverste kort passer til jeres udlægning');
    const got = drawInto(s, seat, rulesOf(s).DRAW[s.players]);
    s.last.cards = got;
    if (got.length) s.phase = 'play';
    else finish(s, null);
  } else if (move.type === 'take') {
    if (s.phase !== 'draw') fail('Du har allerede trukket');
    const blocked = pileBlocked(s);
    if (blocked) fail(blocked);
    if (canPick(s)) {
      s.last.count = s.pile.length;
      s.phase = 'play';
      pickUp(s, seat, s.pile);
      return s;
    }
    const top = s.pile.at(-1), rank = rankOf(top), cards = move.cards || [];
    const naturals = cards.filter(c => rankOf(c) === rank).length;
    if (rulesOf(s).pairOnly && naturals < 2) fail(`Du skal have to ægte ${pluralRank(rank)} på hånden for at tage bunken`);
    if (!hasOpened(s, team) && naturals < 2) fail(`Før første udlægning skal du have to ægte ${pluralRank(rank)} for at tage bunken`);
    if (isFrozen(s.pile) && naturals < 2) fail(`Bunken er frossen: du skal have to ægte ${pluralRank(rank)}`);
    s.last.count = s.pile.length;
    s.phase = 'play';
    lay(s, seat, [{ rank, cards }, ...(move.extra || [])], top);
  } else if (move.type === 'meld') {
    if (s.phase !== 'play') fail('Træk et kort først');
    if (firstLap(s)) fail('I første omgang må ingen lægge ud');
    s.last.ranks = move.groups.map(g => g.rank);
    lay(s, seat, move.groups);
  } else if (move.type === 'discard') {
    if (s.phase !== 'play') fail('Træk et kort først');
    const hand = s.hands[seat];
    if (!hand.includes(move.card)) fail('Kortet er ikke på din hånd');
    if (s.locked?.includes(move.card)) fail('Kort fra bunken må først kasseres i din næste tur');
    if (rulesOf(s).keepWild && isWild(move.card) && (hand.length === 1 || !hand.every(isWild))) fail('Jokere og toere må ikke kasseres');
    if (hand.length === 1 && canastasOf(s, team) < canastasNeeded(s)) fail('Du kan ikke lukke spillet endnu');
    s.hands[seat] = hand.filter(c => c !== move.card);
    s.pile.push(move.card);
    s.last.card = move.card;
    s.locked = [];
    if (!s.hands[seat].length) finish(s, seat);
    else {
      s.turn = (seat + 1) % s.players;
      s.turnNo++;
      s.before = Object.keys(s.melds[teamOf(s.turn)]);
      s.phase = 'draw';
    }
  } else fail('Ukendt træk');
  return s;
}

// What one seat may see: its own hand, and only the number of cards elsewhere.
export function viewFor(s, seat) {
  const v = structuredClone(s);
  v.seat = seat;
  v.counts = s.hands.map(h => h.length);
  v.hand = v.hands[seat];
  v.known = s.hands.map((h, i) => [...new Set(s.known?.[i])].filter(c => h.includes(c))); // public: they have not played them since. A card can be picked up twice.
  v.stockCount = s.stock.length;
  if (v.last?.type === 'draw' && v.last.seat !== seat) delete v.last.cards;
  delete v.hands;
  delete v.stock;
  return v;
}
