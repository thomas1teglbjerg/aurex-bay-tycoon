import {
  RULES, newGame, apply, viewFor, rankOf, suitOf, isRed, isWild, sum, teamOf, minimumFor,
  isCanasta, hasOpened, isFrozen, pileBlocked
} from '../supabase/functions/_shared/engine.js';
import { botMove, safeMove } from '../supabase/functions/_shared/bot.js';

const ME = 0, KEY = 'canasta-game', PAUSE = 900;
const ORDER = ['JOKER', '2', 'A', 'K', 'Q', 'J', '10', '9', '8', '7', '6', '5', '4', '3'];
const SUITS = { S: '♠', H: '♥', D: '♦', C: '♣' }, SUIT_NAMES = { S: 'spades', H: 'hearts', D: 'diamonds', C: 'clubs' };
const FULL = { A: 'ace', J: 'jack', Q: 'queen', K: 'king' };
const app = document.getElementById('app'), dialog = document.getElementById('dialog');

let game = load();
let ui = fresh(), timer = 0;
function fresh() { return { sel: new Set(), draft: [], error: '', got: [] }; }

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    return s && s.hands && s.winner === null ? s : null;
  } catch { return null; }
}
function save() {
  try { game ? localStorage.setItem(KEY, JSON.stringify(game)) : localStorage.removeItem(KEY); } catch { /* private mode: play on without saving */ }
}

const names = () => (game.players === 2 ? ['You', 'Rosa'] : ['You', 'Hugo', 'Alma', 'Rosa']);
const teamNames = () => (game.players === 2 ? ['You', 'Rosa'] : ['You & Alma', 'Hugo & Rosa']);
const myTurn = () => game.turn === ME && game.phase !== 'over';
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const label = c => (c >= 104 ? 'Joker' : `${FULL[rankOf(c)] || rankOf(c)} of ${SUIT_NAMES[suitOf(c)]}`);
const short = c => (c >= 104 ? 'a joker' : rankOf(c) + SUITS[suitOf(c)] + '\uFE0E');

/* ---------- play ---------- */

function play(move) {
  try {
    game = apply(game, ME, move);
    ui = fresh();
    if (move.type === 'draw') ui.got = game.last.cards || [];
  } catch (e) {
    ui.error = e.message;
    render();
    return false;
  }
  step();
  return true;
}

function step() {
  save();
  render();
  clearTimeout(timer);
  if (game.phase === 'over') timer = setTimeout(showResult, 700);
  else if (game.turn !== ME) timer = setTimeout(botStep, PAUSE);
}

function botStep() {
  const v = viewFor(game, game.turn);
  try { game = apply(game, game.turn, botMove(v)); } catch { game = apply(game, game.turn, safeMove(v)); }
  step();
}

const handLeft = () => {
  const held = new Set(ui.draft.flatMap(g => g.cards));
  return game.hands[ME].filter(c => !held.has(c))
    .sort((a, b) => ORDER.indexOf(rankOf(a)) - ORDER.indexOf(rankOf(b)) || a - b);
};
const say = msg => { ui.error = msg; render(); };

// Turns the selected cards into melds. `target` is the rank of a meld that was tapped.
function meld(target = null) {
  const cards = [...ui.sel], wild = cards.filter(isWild), natural = cards.filter(c => !isWild(c));
  const ranks = [...new Set(natural.map(rankOf))];
  if (!cards.length) return say('Choose cards in your hand first');
  if (target && ranks.some(r => r !== target)) return say(`Only ${target}s and wild cards can go on that meld`);
  if (!target && !ranks.length) return say('Tap the meld you want to add the wild card to');
  if (!target && wild.length && ranks.length > 1) return say('With wild cards, meld one rank at a time');
  const groups = target ? [{ rank: target, cards }]
    : ranks.map(r => ({ rank: r, cards: [...natural.filter(c => rankOf(c) === r), ...wild] }));
  if (hasOpened(game, teamOf(ME))) return play({ type: 'meld', groups });

  // Before the first meld, collect groups until they are worth enough together.
  const draft = ui.draft.map(g => ({ ...g }));
  for (const g of groups) {
    const same = draft.find(d => d.rank === g.rank);
    if (same) same.cards = [...same.cards, ...g.cards];
    else draft.push(g);
  }
  for (const g of draft) {
    const w = g.cards.filter(isWild).length;
    if (g.cards.length - w < 2) return say('A meld needs at least 2 natural cards');
    if (w > RULES.MAX_WILD) return say('A meld can hold at most 3 wild cards');
    if (g.cards.length < 3) return say('A meld needs at least 3 cards');
  }
  ui.draft = draft;
  ui.sel.clear();
  ui.error = '';
  if (game.phase === 'play' && sum(draft.flatMap(g => g.cards)) >= minimumFor(game.scores[teamOf(ME)])) {
    return play({ type: 'meld', groups: draft });
  }
  render();
}

function takePile() {
  const blocked = pileBlocked(game);
  if (blocked) return say(blocked);
  const rank = rankOf(game.pile.at(-1)), staged = ui.draft.find(g => g.rank === rank);
  let cards = [...(staged?.cards || []), ...ui.sel];
  if (!cards.length) cards = handLeft().filter(c => rankOf(c) === rank);
  if (cards.some(c => !isWild(c) && rankOf(c) !== rank)) return say(`Choose only ${rank}s and wild cards to go with the ${rank}`);
  if (!cards.length && !game.melds[teamOf(ME)][rank]) return say(`You have no ${rank} to go with the top card`);
  play({ type: 'take', cards, extra: ui.draft.filter(g => g !== staged) });
}

function discard() {
  if (ui.sel.size !== 1) return say('Choose one card to discard');
  play({ type: 'discard', card: [...ui.sel][0] });
}

/* ---------- drawing ---------- */

const face = c => (c >= 104
  ? '<span class="c">JO</span><span class="m">★</span>'
  : `<span class="c">${rankOf(c)}</span><span class="s">${SUITS[suitOf(c)]}&#xFE0E;</span><span class="m">${SUITS[suitOf(c)]}&#xFE0E;</span>`);
const cls = c => `card${isRed(c) ? ' red' : ''}${isWild(c) ? ' wild' : ''}`;

function meldHTML(rank, cards, { mine, draft } = {}) {
  const wild = cards.filter(isWild).length, full = isCanasta(cards);
  const what = `${rank}s, ${plural(cards.length, 'card')}, ${wild} wild${full ? (wild ? ', mixed canasta' : ', natural canasta') : ''}`;
  const inner = `<b>${rank}</b><small>×${cards.length}</small><i>${'<u></u>'.repeat(wild)}</i>`;
  const css = `meld${full ? ' canasta' : ''}${full && wild ? ' mixed' : ''}${draft ? ' draft' : ''}`;
  return mine ? `<button class="${css}${ui.sel.size ? ' target' : ''}" data-meld="${rank}" aria-label="Add to ${what}">${inner}</button>`
    : `<div class="${css}" role="img" aria-label="${what}">${inner}</div>`;
}

function sideHTML(team) {
  const mine = team === teamOf(ME), reds = game.reds[team].length;
  const list = Object.entries(game.melds[team]).sort((a, b) => ORDER.indexOf(a[0]) - ORDER.indexOf(b[0]));
  const draft = mine ? ui.draft : [];
  const body = list.map(([r, m]) => meldHTML(r, m, { mine: mine && myTurn() })).join('')
    + draft.map(g => meldHTML(g.rank, g.cards, { mine: true, draft: true })).join('')
    + (reds ? `<div class="meld red3" role="img" aria-label="${plural(reds, 'red three')}"><b>3♥&#xFE0E;</b><small>×${reds}</small></div>` : '');
  const need = !list.length ? `First meld: ${minimumFor(game.scores[team])} points` : '';
  return `<section class="side"><h2>${teamNames()[team]}</h2><div class="melds">${body}${need && !draft.length ? `<span class="empty">${need}</span>` : ''}</div></section>`;
}

function lastText() {
  const l = game.last;
  if (!l) return game.turn === ME ? 'You start' : `${names()[game.turn]} starts`;
  const who = names()[l.seat], you = l.seat === ME;
  if (l.type === 'draw') return you ? '' : `${who} drew from the stock`;
  if (l.type === 'take') return `${who} took the pile (${plural(l.count, 'card')})`;
  if (l.type === 'meld') return `${who} melded ${l.ranks.map(r => r + 's').join(' and ')}`;
  return `${who} discarded ${short(l.card)}`;
}

function statusHTML() {
  const draft = sum(ui.draft.flatMap(g => g.cards));
  let main, sub = lastText();
  if (game.phase === 'over') main = 'Round over';
  else if (game.turn !== ME) main = `${names()[game.turn]} is playing`;
  else if (game.phase === 'draw') main = game.stock.length ? 'Draw, or take the pile' : 'The stock is empty: take the pile or end the round';
  else main = 'Meld, then discard';
  if (ui.draft.length) sub = `${draft} of ${minimumFor(game.scores[teamOf(ME)])} points for your first meld`;
  if (ui.error) sub = `<span class="error">${ui.error}</span>`;
  return `${main}<small>${sub}</small>`;
}

function handHTML() {
  const cards = handLeft(), width = Math.min(app.clientWidth || innerWidth, 820) - 24;
  const cw = innerWidth >= 700 ? 64 : 52, rows = Math.max(1, Math.ceil(cards.length / (width >= 600 ? 16 : cards.length > 18 ? 10 : 8)));
  const per = Math.ceil(cards.length / rows), step = per > 1 ? Math.min(cw + 4, (width - cw) / (per - 1)) : 0;
  let html = '';
  for (let r = 0; r < rows; r++) {
    html += '<div class="row">' + cards.slice(r * per, (r + 1) * per).map((c, i) =>
      `<button class="${cls(c)}${ui.sel.has(c) ? ' sel' : ''}${ui.got.includes(c) ? ' new' : ''}" data-card="${c}" aria-pressed="${ui.sel.has(c)}" aria-label="${label(c)}${ui.got.includes(c) ? ', just drawn' : ''}" style="${i ? `margin-left:${(step - cw).toFixed(1)}px` : ''}">${face(c)}</button>`).join('') + '</div>';
  }
  return html;
}

const ICON = {
  help: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.6 2.2c-.8.4-1.1.9-1.1 1.8M12 17h.01"/></svg>',
  menu: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>'
};

function render() {
  if (!game) return renderStart();
  const focus = document.activeElement?.dataset || {}, key = Object.keys(focus)[0];
  const turn = myTurn(), draw = turn && game.phase === 'draw', playing = turn && game.phase === 'play';
  const top = game.pile.at(-1), canTake = draw && !pileBlocked(game);
  const frozen = game.pile.length > 0 && isFrozen(game.pile);
  app.innerHTML = `
    <header class="top">
      ${[0, 1].map(t => `<div class="score"><span>${teamNames()[t]}</span><b>${game.scores[t].toLocaleString('en')}</b></div>`).join('')}
      <button class="icon" data-act="rules" aria-label="Rules">${ICON.help}</button>
      <button class="icon" data-act="menu" aria-label="Menu">${ICON.menu}</button>
    </header>
    <div class="players">${names().map((n, i) => (i === ME ? '' : `<div class="player${game.turn === i && game.phase !== 'over' ? ' on' : ''}"><span>${n}</span><span aria-label="${plural(game.hands[i].length, 'card')}">${game.hands[i].length}</span></div>`)).join('')}</div>
    ${sideHTML(1)}
    <div class="middle">
      <div class="stack"><button data-act="draw" ${draw ? 'class="live"' : 'disabled'} aria-label="${game.stock.length ? 'Draw from the stock' : 'End the round'}"><span class="card ${game.stock.length ? 'back' : 'none'}"></span></button><span>${game.stock.length} left</span></div>
      <div class="stack"><button data-act="take" ${canTake ? 'class="live"' : 'disabled'} aria-label="Take the pile${top === undefined ? '' : `, top card ${label(top)}`}">${top === undefined ? '<span class="card none"></span>' : `<span class="${cls(top)}">${face(top)}</span>`}</button><span>${game.pile.length}${frozen ? ', frozen' : ' in pile'}</span></div>
      <p class="status" role="status">${statusHTML()}</p>
    </div>
    ${sideHTML(0)}
    <section class="mine" aria-label="Your hand">
      <div class="hand">${handHTML()}</div>
      <div class="actions">
        ${ui.draft.length ? '<button class="btn" data-act="undo">Take back</button>' : ''}
        <button class="btn${playing && ui.sel.size > 1 ? ' main' : ''}" data-act="meld" ${turn && ui.sel.size && (playing || !hasOpened(game, teamOf(ME))) ? '' : 'disabled'}>Meld</button>
        <button class="btn${playing && ui.sel.size === 1 ? ' main' : ''}" data-act="discard" ${playing && ui.sel.size === 1 ? '' : 'disabled'}>Discard</button>
      </div>
    </section>`;
  if (key) app.querySelector(`[data-${key}="${focus[key]}"]`)?.focus({ preventScroll: true });
}

function renderStart() {
  app.innerHTML = `<main class="start">
    <div class="fan" aria-hidden="true">${[12, 25, 38, 51, 104].map(c => `<span class="${cls(c)}">${face(c)}</span>`).join('')}</div>
    <h1>Canasta</h1>
    <p>Collect cards of the same rank. Seven of them make a canasta. First to 5,000 points wins.</p>
    <div class="choices">
      <button class="btn main" data-act="new4">4 players<small>You and Alma against Hugo and Rosa</small></button>
      <button class="btn" data-act="new2">2 players<small>You against Rosa, with 15 cards each</small></button>
      <button class="link" data-act="rules">How to play</button>
    </div></main>`;
}

/* ---------- dialogs ---------- */

function open(html, closable = true) {
  dialog.innerHTML = html;
  dialog.oncancel = e => { if (!closable) e.preventDefault(); };
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
}

function showResult() {
  const { teams, out } = game.result, t = teamNames();
  const rows = [['Cards melded', 'cards'], ['Canastas', 'canastas'], ['Red threes', 'reds'], ['Going out', 'out'], ['Cards left in hand', 'hand']];
  const tr = (name, a, b, css = '') => `<tr class="${css}"><th scope="row">${name}</th><td>${a.toLocaleString('en')}</td><td>${b.toLocaleString('en')}</td></tr>`;
  const title = game.winner === 0 ? 'You win the game' : game.winner === 1 ? `${t[1]} ${game.players === 2 ? 'wins' : 'win'} the game`
    : out === null ? 'The stock ran out' : `${names()[out]} went out`;
  open(`<h2>${title}</h2><table><thead><tr><th scope="col">Round ${game.round}</th><th scope="col">${t[0]}</th><th scope="col">${t[1]}</th></tr></thead><tbody>
    ${rows.map(([n, k]) => tr(n, teams[0][k], teams[1][k])).join('')}
    ${tr('This round', teams[0].total, teams[1].total, 'sum')}${tr('Total', game.scores[0], game.scores[1], 'sum')}</tbody></table>
    <button class="btn main" data-act="${game.winner === null ? 'next' : 'quit'}">${game.winner === null ? 'Deal next round' : 'New game'}</button>`, false);
}

const showMenu = () => open(`<h2>Menu</h2><p>Your game is saved in this browser. You can close the page and carry on later.</p>
  <div class="buttons"><button class="btn main" data-act="close">Keep playing</button><button class="btn" data-act="quit">End this game</button></div>`);

const showRules = () => open(`<h2>How to play</h2>
  <p>Meld cards of the same rank on the table. Seven or more is a canasta. The first side to 5,000 points wins.</p>
  <h3>Your turn</h3>
  <ul><li>Draw from the stock: one card with 4 players, two with 2 players. Or take the whole pile.</li>
  <li>Meld if you want to. Choose cards and press Meld, or tap one of your melds to add to it.</li>
  <li>Choose one card and press Discard.</li></ul>
  <h3>Melds</h3>
  <ul><li>At least 3 cards of one rank, with at least 2 natural cards and at most 3 wild cards. Jokers and twos are wild.</li>
  <li>Your side's first meld of a round needs 50 points. It needs 90 from a score of 1,500, 120 from 3,000, and 15 if you are below zero. Several melds can count together.</li></ul>
  <h3>Taking the pile</h3>
  <ul><li>You must meld the top card at once: with two natural cards of the same rank, with one natural and one wild card, or on a meld you already have.</li>
  <li>The pile is frozen when it holds a wild card or a red three. Then you need two natural cards. The same goes until your side has melded.</li>
  <li>A black three or a wild card on top blocks the pile for the next player.</li></ul>
  <h3>Threes</h3>
  <ul><li>Red threes are laid down by themselves and replaced. They give 100 points each, or 800 for all four, but count against you if you have no melds.</li>
  <li>Black threes can only be melded when you go out.</li></ul>
  <h3>Going out</h3>
  <ul><li>Get rid of all your cards. Your side needs one canasta with 4 players, two with 2 players.</li></ul>
  <h3>Points</h3>
  <table><tbody>${[['Joker', 50], ['Ace, 2', 20], ['8 to king', 10], ['4 to 7, black 3', 5], ['Canasta without wild cards', 500], ['Canasta with wild cards', 300], ['Going out', 100], ['Going out in one turn (concealed)', 200]].map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join('')}</tbody></table>
  <p>Cards left in your hand count against you.</p>
  <div class="buttons"><button class="btn main" data-act="close">Close</button></div>`);

/* ---------- input ---------- */

const start = players => { game = newGame(players); ui = fresh(); step(); };
const ACTIONS = {
  new4: () => start(4), new2: () => start(2),
  draw: () => play({ type: 'draw' }), take: takePile, meld: () => meld(), discard,
  undo: () => { ui.draft = []; ui.error = ''; render(); },
  rules: showRules, menu: showMenu, close: () => dialog.close(),
  next: () => { dialog.close(); play({ type: 'next' }); },
  quit: () => { clearTimeout(timer); dialog.close(); game = null; ui = fresh(); save(); render(); }
};

document.addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b || b.disabled) return;
  if (b.dataset.act) ACTIONS[b.dataset.act]();
  else if (b.dataset.meld) meld(b.dataset.meld);
  else if (b.dataset.card) {
    const c = +b.dataset.card;
    ui.sel.has(c) ? ui.sel.delete(c) : ui.sel.add(c);
    ui.error = '';
    render();
  }
});
addEventListener('resize', () => game && render());

if (game) step();
else render();
