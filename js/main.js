import {
  newGame, apply, viewFor, rankOf, suitOf, isRed, isWild, sum, pointsOf, teamOf, minimumFor,
  isCanasta, hasOpened, pluralRank, isFrozen, pileBlocked, closedByDiscard, canOpen, mustTake, checkMeld, firstLap, rulesOf, canPick
} from '../supabase/functions/_shared/engine.js';
import { safeMove } from '../supabase/functions/_shared/bot.js';
import { chooseMove, nextLevel, bandOf, EXPERIENCE } from '../supabase/functions/_shared/level.js';
import * as account from './account.js';
import { CUP, confetti } from './party.js';
import { isBig, sizeText, esc, LOGO, loginHTML, homeHTML, statsHTML, oddsText, rulesName } from './screens.js';
import { stripHTML, rankingHTML, rankingHelpHTML } from './ranking.js';
import { snapshot, animate, clear, CLOSE_TURN } from './anim.js';

const ME = 0, PAUSE = 800; // ms before a computer player's next move
const ORDER = ['JOKER', '2', 'A', 'K', 'Q', 'J', '10', '9', '8', '7', '6', '5', '4', '3'];
const SUITS = { S: '♠', H: '♥', D: '♦', C: '♣' }, SUIT_NAMES = { S: 'spar', H: 'hjerter', D: 'ruder', C: 'klør' };
const FULL = { A: 'es', J: 'knægt', Q: 'dame', K: 'konge' };
const app = document.getElementById('app'), dialog = document.getElementById('dialog');

let game = null;
let player = null, form = null, offline = false; // form: the login screen, null when a player is in
let choice = { auto: true, difficulty: 50, players: 4, ...account.store.read('canasta-choice') };
let ui = fresh(), timer = 0;
let busy = false, run = 0; // busy: cards are moving; run: goes up when a game is started or left
const TEMPO = { slow: ['Roligt', 1.5], normal: ['Normalt', 1], fast: ['Hurtigt', 0.5] };
let tempo = 'normal', motion = true; // motion is the player's own choice in the menu, not the device setting
try { tempo = TEMPO[localStorage.getItem('canasta-tempo')] ? localStorage.getItem('canasta-tempo') : 'normal'; } catch { /* use the default */ }
try { motion = localStorage.getItem('canasta-motion') !== 'off'; } catch { /* use the default */ }
const FIRST = 1.6; // everyone's first turn in a round is played this much slower
// While a discard is on its way, turnNo already counts the next turn.
const speed = () => TEMPO[tempo][1] * (game && game.turnNo - (busy && game.phase === 'draw' ? 1 : 0) < game.players ? FIRST : 1);
function fresh() { return { sel: new Set(), draft: [], error: '', got: [] }; }

function save() {
  if (game) game.at = Date.now();
  account.saveGame(game && game.winner === null ? game : null);
}
// The newest of the game on this device and the one on the server, if it is still going.
function savedGame() {
  const over = new Set(account.cachedGames().map(g => g.id)); // given up here or on another device
  const list = [account.localGame(), player?.current].filter(g => g?.hands && g.difficulty && g.winner === null && !over.has(g.id));
  return list.sort((a, b) => (b.at || 0) - (a.at || 0))[0] || null;
}

const fullName = () => `${esc(player.first_name)} ${esc(player.last_name)}`;
// Who sits where: { name } for our own computer players, { key, name, level } for a real player's level and name.
const seats = () => game.seats || (game.players === 2 ? [null, { name: 'Rosa' }] : [null, { name: 'Hugo' }, { name: 'Alma' }, { name: 'Rosa' }]);
const names = () => seats().map((p, i) => (i === ME ? fullName() : esc(p.name)));
const teamNames = () => [0, 1].map(t => seats().map((p, i) => (i === ME ? esc(player.first_name) : esc(p.name))).filter((_, i) => teamOf(i) === t).join(' og '));
const myTurn = () => !busy && !game.waiting && game.turn === ME && game.phase !== 'over';
const num = n => n.toLocaleString('da');
const nameOf = r => FULL[r] || `${r}'er`;
const label = c => (c >= 104 ? 'Joker' : `${SUIT_NAMES[suitOf(c)]} ${FULL[rankOf(c)] || rankOf(c)}`);
const short = c => (c >= 104 ? 'en joker' : rankOf(c) + SUITS[suitOf(c)] + '\uFE0E');

/* ---------- play ---------- */

function play(move) {
  if (busy) return false;
  let next;
  try {
    next = apply(game, ME, move);
  } catch (e) {
    ui.error = e.message;
    render();
    return false;
  }
  show(next);
  return true;
}

// Puts a new state on the table and lets the cards travel there.
async function show(next) {
  const prev = game, mine = next.turn === ME || next.last?.seat === ME, id = run;
  const cardWidth = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--cw'));
  const before = snapshot(cardWidth);
  clearTimeout(timer);
  game = next;
  if (next.round !== prev.round) next.waiting = true;
  if (next.phase === 'over' && prev.phase !== 'over') count(next);
  const got = ui.got;
  ui = fresh();
  if (next.last?.seat === ME && next.last.type === 'draw') ui.got = next.last.cards || [];
  else if (mine && next.phase === 'play') ui.got = got;
  save();
  if (next.last && next.round === prev.round) {
    busy = true;
    render();
    await animate(prev, next, before, snapshot(cardWidth), {
      me: ME, cardWidth, motion, tempo: speed(), face: c => `<span class="${cls(c)}">${face(c)}</span>`
    });
    if (id !== run) return;
    busy = false;
  }
  step();
}

function step() {
  save();
  render();
  clear();
  clearTimeout(timer);
  if (game.waiting) return; // nothing moves until the player presses Klar
  if (game.phase === 'over') timer = setTimeout(game.winner === teamOf(ME) ? showWin : showResult, closedByDiscard(game) ? 2500 : 1200) /* time to see the closing card */;
  else if (game.turn !== ME) timer = setTimeout(botStep, PAUSE * speed());
}

async function botStep() {
  const id = run, state = game, v = viewFor(state, state.turn);
  const move = await think(v, state.difficulty);
  if (id !== run || state !== game) return;
  let next;
  try { next = apply(state, state.turn, move); } catch { next = apply(state, state.turn, safeMove(v)); }
  show(next);
}

// The computer players think in a worker. Without one (old browser) they think here.
let worker = null, asked = 0;
const answers = new Map();
try {
  worker = new Worker(new URL('./bot-worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }) => { answers.get(data.id)?.(data.move); answers.delete(data.id); };
  worker.onerror = () => { worker = null; answers.forEach(done => done(null)); answers.clear(); };
} catch { worker = null; }
async function think(view, level) {
  let move = null;
  if (worker) {
    const id = ++asked;
    move = await new Promise(done => {
      answers.set(id, done);
      worker.postMessage({ id, view, level });
      setTimeout(() => { if (answers.delete(id)) done(null); }, 10000);
    });
  }
  try { return move || (worker ? safeMove(view) : chooseMove(view, level)); } catch { return safeMove(view); } // a game never stops
}

// Adds a finished round to the game's own figures, and a finished game to the player's history.
function count(s) {
  s.canastas += Object.values(s.melds[teamOf(ME)]).filter(isCanasta).length;
  if (s.result.out === ME) s.closed++;
  if (s.winner === null) return;
  const won = s.winner === teamOf(ME), before = player.level, played = account.cachedGames().length;
  const after = nextLevel(before, { difficulty: s.difficulty, players: s.players, rules: s.rules, won, played });
  s.levels = [before, after];
  player = { ...player, level: after, current: null };
  account.saveResult({
    id: s.id, finished_at: new Date().toISOString(), players: s.players, rules: s.rules || 'us', difficulty: s.difficulty, won,
    score_us: s.scores[0], score_them: s.scores[1], rounds: s.round, canastas: s.canastas, closed: s.closed,
    opponents: (s.seats || []).filter((p, i) => p?.key && teamOf(i) !== teamOf(ME)),
    level_before: before, level_after: after
  });
}

const handLeft = () => {
  const held = new Set(ui.draft.flatMap(g => g.cards));
  return game.hands[ME].filter(c => !held.has(c))
    .sort((a, b) => ORDER.indexOf(rankOf(a)) - ORDER.indexOf(rankOf(b)) || a - b);
};
const say = msg => { ui.error = msg; render(); };

// Sorts chosen cards into one group per rank. Each group first gets the wild cards it cannot do without; the rest are `spare`.
function sortOut(cards) {
  const wild = cards.filter(isWild).sort((a, b) => pointsOf(a) - pointsOf(b)), natural = cards.filter(c => !isWild(c));
  const groups = [...new Set(natural.map(rankOf))].map(rank => {
    const own = natural.filter(c => rankOf(c) === rank);
    const missing = own.length < 2 || game.melds[teamOf(ME)][rank] ? 0 : Math.max(0, 3 - own.length);
    return { rank, cards: [...own, ...wild.splice(0, missing)] };
  });
  return { groups, spare: wild };
}

// Turns the selected cards into melds. `target` is the rank of a meld that was tapped.
function meld(target = null) {
  if (firstLap(game)) return say('I første omgang må ingen lægge ud');
  const cards = [...ui.sel], wild = cards.filter(isWild), natural = cards.filter(c => !isWild(c));
  const ranks = [...new Set(natural.map(rankOf))];
  if (!cards.length) return say('Vælg kort på din hånd først');
  if (target && ranks.some(r => r !== target)) return say(`Her kan kun lægges ${pluralRank(target)}, jokere og toere`);
  if (!target && !ranks.length) return say('Tryk på den udlægning, som jokeren eller toeren skal lægges til');
  const sorted = sortOut(cards);
  if (!target && ranks.length > 1 && sorted.spare.length) return say('Der er flere jokere og toere, end der er brug for. Læg én værdi ud ad gangen');
  const groups = target ? [{ rank: target, cards }]
    : ranks.length > 1 ? sorted.groups : [{ rank: ranks[0], cards: [...natural, ...wild] }];
  if (hasOpened(game, teamOf(ME))) return play({ type: 'meld', groups });

  // Before the first meld, collect groups until they are worth enough together.
  const draft = ui.draft.map(g => ({ ...g }));
  for (const g of groups) {
    const same = draft.find(d => d.rank === g.rank);
    if (same) same.cards = [...same.cards, ...g.cards];
    else draft.push(g);
  }
  try { for (const g of draft) checkMeld(game, g.cards, g.rank); } catch (e) { return say(e.message); }
  ui.draft = draft;
  ui.sel.clear();
  ui.error = '';
  if (game.phase === 'play' && canOpen(game, teamOf(ME), draft, game.hands[ME].length)) {
    return play({ type: 'meld', groups: draft });
  }
  render();
}

function takePile() {
  const blocked = pileBlocked(game);
  if (blocked) return say(blocked);
  if (canPick(game)) return play({ type: 'take', cards: [] });
  const rank = rankOf(game.pile.at(-1)), staged = ui.draft.find(g => g.rank === rank);
  // Everything chosen goes down together: cards of the top card's rank with it, other ranks as melds of their own.
  const chosen = [...ui.sel], others = sortOut(chosen.filter(c => isWild(c) || rankOf(c) !== rank));
  let cards = [...(staged?.cards || []), ...chosen.filter(c => rankOf(c) === rank), ...others.spare];
  if (!cards.some(c => rankOf(c) === rank) && (!cards.length || others.groups.length)) cards.push(...handLeft().filter(c => rankOf(c) === rank));
  if (!cards.length && !game.melds[teamOf(ME)][rank]) return say(`Du har ingen ${nameOf(rank)} til det øverste kort`);
  const extra = ui.draft.filter(g => g !== staged).map(g => ({ ...g }));
  for (const g of others.groups) {
    const same = extra.find(e => e.rank === g.rank);
    if (same) same.cards = [...same.cards, ...g.cards];
    else extra.push(g);
  }
  play({ type: 'take', cards, extra });
}

function discard() {
  if (ui.sel.size !== 1) return say('Vælg ét kort at kassere');
  play({ type: 'discard', card: [...ui.sel][0] });
}

/* ---------- drawing ---------- */

// The owner's drawings on aces, face cards and jokers, one for red and one for black.
const artOf = c => (c >= 104 ? 'JOKER' : 'AJQK'.includes(rankOf(c)) ? rankOf(c) + (isRed(c) ? 1 : 0) : '');
const face = c => {
  const art = artOf(c), suit = c >= 104 ? '' : `${SUITS[suitOf(c)]}&#xFE0E;`;
  return `<span class="c">${c >= 104 ? 'JO' : rankOf(c)}</span>${suit && `<span class="s">${suit}</span>`}${art ? `<span class="art ${art}"></span>` : `<span class="m">${suit}</span>`}`;
};
for (const a of ['A0', 'A1', 'J0', 'J1', 'Q0', 'Q1', 'K0', 'K1', 'JOKER']) new Image().src = `img/cards/${a}.webp`; // ready before the first deal
const cls = c => `card${isRed(c) ? ' red' : ''}${isWild(c) ? ' wild' : ''}`;

// One card face up; the ones under it only show their edge. Wild cards lie at the bottom.
const stackHTML = (cards, full = false) => cards.map((c, i) => (i < cards.length - 1
  ? `<span class="card${isWild(c) ? ' wild' : ''}" data-id="${c}"></span>` : `<span data-id="${c}" class="${cls(c)}${full ? ' front' : ''}">${face(c)}</span>`)).join('');

function meldHTML(rank, cards, { team, mine, draft } = {}) {
  const wild = cards.filter(isWild).length, full = isCanasta(cards);
  const what = `${pluralRank(rank)}, ${cards.length} kort, heraf ${wild} jokere eller toere${full ? (wild ? ', blandet canasta' : ', ren canasta') : ''}`;
  const inner = stackHTML([...cards.filter(isWild), ...cards.filter(c => !isWild(c))], full);
  const css = `meld${full ? ' canasta' : ''}${full && wild ? ' mixed' : ''}${draft ? ' draft' : ''}`;
  const id = draft ? '' : ` data-stack="${team}-${rank}"`;
  return mine ? `<button${id} class="${css}" data-n="${cards.length}" data-meld="${rank}" aria-label="Læg til ${what}">${inner}</button>`
    : `<div${id} class="${css}" data-n="${cards.length}" role="img" aria-label="${what}">${inner}</div>`;
}

function sideHTML(team) {
  const mine = team === teamOf(ME), reds = game.reds[team].length;
  const list = Object.entries(game.melds[team]).sort((a, b) => ORDER.indexOf(a[0]) - ORDER.indexOf(b[0]));
  const draft = mine ? ui.draft : [];
  const body = list.map(([r, m]) => meldHTML(r, m, { team, mine: mine && myTurn() })).join('')
    + draft.map(g => meldHTML(g.rank, g.cards, { mine: !busy, draft: true })).join('')
    + (reds ? `<div class="meld" data-stack="${team}-R" data-n="${reds}" role="img" aria-label="${reds} røde treere">${stackHTML(game.reds[team])}</div>` : '');
  return `<section class="side ${mine ? 'ours' : 'theirs'}"><h2>${teamNames()[team]}</h2><div class="melds">${body}</div></section>`;
}

function lastText() {
  const l = game.last;
  if (!l) return game.turn === ME ? 'Du begynder' : `${names()[game.turn]} begynder`;
  const who = l.seat === ME ? 'Du' : names()[l.seat];
  if (game.phase === 'over' && game.result.out !== null) return `${who} lukkede spillet`;
  if (l.type === 'draw') return `${who} trak fra trækbunken`;
  if (l.type === 'take') return `${who} tog bunken (${l.count} kort)`;
  if (l.type === 'meld') return `${who} lagde ${l.ranks.map(pluralRank).join(' og ')} ud`;
  return `${who} kasserede ${short(l.card)}`;
}

function statusText() {
  if (game.waiting) return 'Tryk på Klar for at begynde';
  if (game.phase === 'over') return 'Runden er slut';
  if (game.turn !== ME) return `${names()[game.turn]} spiller`;
  if (game.phase === 'draw') return game.stock.length ? 'Din tur: træk, eller tag bunken' : 'Trækbunken er tom: tag bunken, eller afslut runden';
  return firstLap(game) ? 'Kassér et kort' : 'Læg ud, og kassér et kort';
}

// The other players sit left, across and right, with their cards face down.
function seatHTML(seat) {
  const place = game.players === 2 ? 'top' : ['', 'left', 'top', 'right'][seat], n = game.hands[seat].length;
  const partner = game.players === 4 && seat === 2;
  const { level } = seats()[seat];
  return `<div data-seat="${seat}" class="seat ${place}${!game.waiting && (busy ? game.last?.seat : game.turn) === seat && (busy || game.phase !== 'over') ? ' on' : ''}" role="img" aria-label="${names()[seat]}${level ? `, niveau ${level}` : ''}${partner ? ', din makker' : ''}, ${n} kort">
    <div class="plate"><b>${names()[seat]}</b>${level ? `<span>Niveau ${level}</span>` : ''}<span>${n} kort</span></div>
    <div class="backs" style="--n:${Math.max(n - 1, 1)}">${'<i></i>'.repeat(n)}</div></div>`;
}

// Your own name plate lights up like the others' when it is your turn, and says what to do.
function myPlateHTML() {
  if (game.waiting) return `<div class="plate me" aria-hidden="true"><b>Er du klar?</b><span>${lastText()}</span></div>`;
  const on = game.turn === ME && game.phase !== 'over' && (!busy || game.last?.seat === ME);
  const todo = ui.draft.length ? `${sum(ui.draft.flatMap(g => g.cards))} af ${minimumFor(game.scores[teamOf(ME)])} point`
    : game.phase === 'play' ? (firstLap(game) ? 'Kassér et kort' : 'Læg ud eller kassér') : mustTake(game) ? 'Tag bunken' : !game.stock.length ? 'Trækbunken er tom'
    : canPick(game) ? 'Træk eller tag kortet' : pileBlocked(game) ? 'Træk fra trækbunken' : 'Træk eller tag bunken';
  return `<div class="plate me${on ? ' on' : ''}" aria-hidden="true"><b>${on ? 'Din tur' : fullName()}</b><span>${on ? todo : `${game.hands[ME].length} kort`}</span></div>`;
}

// Makes the stacks as large as the room allows: smaller edges first, then smaller cards.
function fitMelds(box) {
  const counts = [...box.children].map(e => +e.dataset.n);
  if (!counts.length) return;
  const side = box.parentElement, height = side.clientHeight - side.firstElementChild.offsetHeight - 8;
  const base = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--mw'));
  let w = base, off = 7;
  const fits = () => {
    const perRow = Math.max(1, Math.floor((box.clientWidth + 10) / (w + 10)));
    let total = -8;
    for (let i = 0; i < counts.length; i += perRow) total += w * 1.4 + (Math.max(...counts.slice(i, i + perRow)) - 1) * off + 8;
    return total <= height;
  };
  while (!fits() && w > (isBig() ? 34 : 24)) {
    if (off > 4) off--;
    else { w -= 2; off = 5; }
  }
  box.style.setProperty('--mw', `${w}px`);
  box.style.setProperty('--off', `${off}px`);
}

function handHTML() {
  const cards = handLeft(), css = getComputedStyle(document.documentElement);
  const cw = parseFloat(css.getPropertyValue('--cw')), wide = innerWidth >= 700;
  const width = (app.querySelector('.hand')?.clientWidth || innerWidth - 60);
  const rows = Math.max(1, Math.min(wide ? 2 : 4, Math.ceil(((cards.length - 1) * (isBig() ? (wide ? 48 : 37) : wide ? 38 : 34)) / (width - cw))));
  const per = Math.ceil(cards.length / rows), step = per > 1 ? Math.min(cw + 4, (width - cw) / (per - 1)) : 0;
  let html = '';
  for (let r = 0; r < rows; r++) {
    html += '<div class="row">' + cards.slice(r * per, (r + 1) * per).map((c, i) =>
      `<button class="${cls(c)}${ui.sel.has(c) ? ' sel' : ''}${ui.got.includes(c) ? ' new' : ''}${game.locked?.includes(c) ? ' later' : ''}" data-card="${c}" aria-pressed="${ui.sel.has(c)}" aria-label="${label(c)}${ui.got.includes(c) ? ', lige trukket' : ''}${game.locked?.includes(c) ? ', kan først bruges i næste tur' : ''}" style="${i ? `margin-left:${(step - cw).toFixed(1)}px` : ''}">${face(c)}</button>`).join('') + '</div>';
  }
  return html;
}

const ICON = {
  help: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.6 2.2c-.8.4-1.1.9-1.1 1.8M12 17h.01"/></svg>',
  menu: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>'
};

function render() {
  app.className = game ? 'table' : '';
  const focus = { ...document.activeElement?.dataset }, key = Object.keys(focus)[0];
  if (!game) {
    renderStart();
    if (key && !form) app.querySelector(`[data-${key}="${focus[key]}"]`)?.focus({ preventScroll: true });
    return;
  }
  const turn = myTurn(), draw = turn && game.phase === 'draw', playing = turn && game.phase === 'play';
  const closed = closedByDiscard(game), top = game.pile.at(closed ? -2 : -1), canTake = draw && !pileBlocked(game);
  const frozen = !closed && game.pile.length > 0 && !rulesOf(game).keepWild && isFrozen(game.pile);
  app.innerHTML = `
    <header class="scores">${[0, 1].map(t => `<div class="score"><span>${teamNames()[t]}</span><b>${num(game.scores[t])}</b></div>`).join('')}</header>
    <nav class="tools">
      <button class="icon" data-act="rules" aria-label="Regler">${ICON.help}</button>
      <button class="icon" data-act="menu" aria-label="Menu">${ICON.menu}</button>
    </nav>
    ${names().map((_, i) => (i === ME ? '' : seatHTML(i))).join('')}
    <main class="felt">
      ${sideHTML(1)}
      <div class="middle">
        <div class="stack"><button class="slot" data-act="draw" ${draw ? '' : 'disabled'} aria-label="${game.stock.length ? 'Træk fra trækbunken' : 'Afslut runden'}">${game.stock.length ? '<span class="card back"></span>' : ''}</button><span class="name">Trækbunke</span><small>${game.stock.length} kort</small></div>
        <div class="stack"><button class="slot" data-act="take" ${canTake ? '' : 'disabled'} aria-label="Tag kasseringsbunken${closed ? ', øverst ligger lukkekortet med bagsiden op' : top === undefined ? '' : `, øverst ligger ${label(top)}`}">${top === undefined ? '' : `<span class="${cls(top)}">${face(top)}</span>`}${closed ? `<span class="card back closing" style="transform:rotate(${CLOSE_TURN}deg)"></span>` : ''}</button><span class="name">Kasseringsbunke</span><small>${game.pile.length} kort${frozen ? ', frossen' : ''}</small></div>
      </div>
      ${sideHTML(0)}
    </main>
    <p class="sr" role="status">${statusText()}. ${lastText()}</p>
    <section class="mine" aria-label="Din hånd">
      ${ui.error ? `<p class="error" role="alert">${ui.error}</p>`
        : game.waiting ? `<p class="error info" role="status">Første udlægning: ${minimumFor(game.scores[teamOf(ME)])} point</p>` : ''}
      <div class="hand"></div>
      <div class="actions">
        ${myPlateHTML()}
        ${game.waiting ? '<button class="btn main ready" data-act="ready">Klar</button>' : `${ui.draft.length ? '<button class="btn" data-act="undo">Tag tilbage</button>' : ''}
        <button class="btn${playing && ui.sel.size > 1 ? ' main' : ''}" data-act="meld" ${turn && ui.sel.size && (playing || !hasOpened(game, teamOf(ME))) ? '' : 'disabled'}>Læg ud</button>
        <button class="btn${playing && ui.sel.size === 1 ? ' main' : ''}" data-act="discard" ${playing && ui.sel.size === 1 ? '' : 'disabled'}>Kassér</button>`}
      </div>
    </section>`;
  app.querySelector('.hand').innerHTML = handHTML(); // needs the measured width
  app.querySelectorAll('.melds').forEach(fitMelds);
  if (key) app.querySelector(`[data-${key}="${focus[key]}"]`)?.focus({ preventScroll: true });
}

// The ranking. `page`: null (front page) or { rows, error }.
let page = null, asking = 0, shown = '';
const played = () => account.cachedGames().filter(g => !g.abandoned).length;
async function fetchRanking() {
  const id = ++asking, who = account.userId();
  let rows, error;
  try { rows = await account.ranking(); } catch (e) { error = e.message; }
  if (id !== asking || who !== account.userId() || game || form) return;
  if (page) page = { rows: rows || page.rows, error: error || 'Ranglisten er ikke åben endnu.' };
  else if (error || JSON.stringify(rows) === shown) return;
  render();
  const list = page && app.querySelector('.list'), me = list?.querySelector('.you');
  if (me && me.offsetTop + me.offsetHeight > list.clientHeight) list.scrollTop = me.offsetTop - list.clientHeight / 2;
}

function renderStart() {
  if (page && !form) {
    app.innerHTML = rankingHTML(page, played());
    return;
  }
  const rows = form ? null : account.cachedRanking();
  shown = JSON.stringify(rows);
  const saved = form ? null : savedGame();
  app.innerHTML = form ? loginHTML(form) : homeHTML({ player, difficulty: difficulty(), auto: choice.auto, players: choice.players, saved, offline, ranking: stripHTML(rows, played(), !account.store.read('canasta-news-ranking')) });
  if (form?.wait === undefined && matchMedia('(hover: hover)').matches) app.querySelector('input:not([value])')?.focus();
}

/* ---------- dialogs ---------- */

function open(html, closable = true, css = '') {
  dialog.className = css;
  dialog.innerHTML = html;
  dialog.oncancel = e => { if (!closable) e.preventDefault(); };
  if (!dialog.open) {
    dialog.showModal();
    // Safari on iPad and iPhone scrolls the page behind instead of the dialog, so the page is held still meanwhile.
    document.body.style.top = `${-scrollY}px`;
    document.body.classList.add('still');
  }
  dialog.scrollTop = 0;
}
dialog.addEventListener('close', () => {
  if (dialog.open || !document.body.classList.contains('still')) return;
  const y = -parseFloat(document.body.style.top);
  document.body.classList.remove('still');
  document.body.style.top = '';
  scrollTo(0, y);
});

function showResult() {
  const { teams, out } = game.result, t = teamNames();
  const rows = [['Kort lagt ud', 'cards'], ['Canastaer', 'canastas'], ['Røde treere', 'reds'], ['Lukning', 'out'], ['Kort på hånden', 'hand']];
  const tr = (name, a, b, css = '') => `<tr class="${css}"><th scope="row">${name}</th><td>${num(a)}</td><td>${num(b)}</td></tr>`;
  const title = game.winner === 0 ? (game.players === 2 ? 'Du har vundet spillet' : 'I har vundet spillet') : game.winner === 1 ? `${t[1]} har vundet spillet`
    : out === null ? 'Trækbunken er tom' : `${out === ME ? 'Du' : names()[out]} lukkede spillet`;
  open(`<h2>${title}</h2><table><thead><tr><th scope="col">Runde ${game.round}</th><th scope="col">${t[0]}</th><th scope="col">${t[1]}</th></tr></thead><tbody>
    ${rows.map(([n, k]) => tr(n, teams[0][k], teams[1][k])).join('')}
    ${tr('Denne runde', teams[0].total, teams[1].total, 'sum')}${tr('I alt', game.scores[0], game.scores[1], 'sum')}</tbody></table>
    ${game.levels ? levelHTML(game.levels) : ''}
    <button class="btn main" data-act="${game.winner === null ? 'next' : 'quit'}">${game.winner === null ? 'Giv næste runde' : 'Færdig'}</button>`, false);
}

// The player's side has won the whole game.
function showWin() {
  const [us, them] = game.scores, [before, after] = game.levels || [], b = Math.round(after);
  open(`<canvas aria-hidden="true"></canvas><div class="party">
    <div class="shine">${CUP}</div>
    <h2>${game.players === 2 ? 'Du' : 'I'} har vundet spillet!</h2>
    <p class="final"><b>${num(us)}</b> mod ${num(them)} point</p>
    ${game.levels ? `<p class="rise">Dit niveau er ${b > Math.round(before) ? `steget fra ${Math.round(before)} til <b>${b}</b>` : `<b>${b}</b>`}</p>` : ''}
    <div class="buttons"><button class="btn main" data-act="quit">Færdig</button><button class="btn line" data-act="points">Se pointene</button></div></div>`, false, motion ? 'win' : 'win still');
  if (motion) confetti(dialog.querySelector('canvas'));
}

function levelHTML([before, after]) {
  const a = Math.round(before), b = Math.round(after);
  return `<p class="newlevel"><b>${b}</b><span>${b > a ? `Dit niveau er steget fra ${a}` : b < a ? `Dit niveau er faldet fra ${a}` : 'Dit niveau er det samme'}<small>Modstandernes niveau var ${game.difficulty}</small></span></p>`;
}

function setBig(on) {
  document.documentElement.classList.toggle('big', on);
  try { localStorage.setItem('canasta-big', on ? 'on' : 'off'); } catch { /* not remembered */ }
  if (form) app.querySelector('.size').textContent = sizeText(); // keeps what is typed
  else if (!busy) render(); // while cards move, the next step draws the table again
}

const showMenu = () => open(`<h2>Menu</h2><p>Modstandernes niveau er ${game.difficulty} (${bandOf(game.difficulty)}), og I spiller efter ${rulesName(game.rules).replace(/^[DA]/, l => l.toLowerCase())}. Spillet gemmes hele tiden, så du kan fortsætte senere.</p>
  <h3>Tempo</h3>
  <div class="buttons tempo">${Object.entries(TEMPO).map(([k, [name]]) => `<button class="btn${k === tempo ? ' main' : ''}" data-tempo="${k}" aria-pressed="${k === tempo}">${name}</button>`).join('')}</div>
  <h3>Animationer</h3>
  <div class="buttons">${[['on', 'Til'], ['off', 'Fra']].map(([k, name]) => `<button class="btn${(k === 'on') === motion ? ' main' : ''}" data-motion="${k}" aria-pressed="${(k === 'on') === motion}">${name}</button>`).join('')}</div>
  <h3>Tekst og kort</h3>
  <div class="buttons">${[[false, 'Normal'], [true, 'Stor']].map(([k, name]) => `<button class="btn${k === isBig() ? ' main' : ''}" data-size="${k}" aria-pressed="${k === isBig()}">${name}</button>`).join('')}</div>
  <div class="buttons"><button class="btn main" data-act="close">Spil videre</button><button class="btn" data-act="quit">Til forsiden</button></div>`);

const showRules = () => {
  const id = (game || player).rules || 'us', dk = id === 'dk', us = id === 'us', cs = id === 'cs', li = (...list) => list.filter(Boolean).map(t => `<li>${t}</li>`).join('');
  open(`<h2>Sådan spiller du</h2>
  <p><strong>${rulesName(id)}.</strong> ${cs ? 'Danske og amerikanske regler, tilpasset af Christian Søndergaard. ' : ''}${game ? 'Et spil beholder de regler, det er startet med.' : 'Du kan skifte under Profil, før du starter et spil.'}</p>
  <p>Læg kort af samme værdi ud på bordet. Syv eller flere er en canasta. Den første side med 5.000 point vinder.</p>
  <h3>Din tur</h3>
  <ul>${li(`${dk ? 'Træk to kort fra trækbunken' : cs ? 'Træk ét kort fra trækbunken' : 'Træk fra trækbunken: ét kort med 4 spillere, to med 2 spillere'}. Eller tag hele kasseringsbunken.`,
    'Læg ud, hvis du vil. Vælg kort, og tryk Læg ud, eller tryk på en af jeres udlægninger for at lægge til.',
    `Vælg ét kort, og tryk Kassér.${dk ? ' Jokere og toere må ikke kasseres.' : ''}`,
    !us && 'I første omgang må ingen lægge ud eller tage bunken.',
    cs && 'Den første spiller må tage det kort, der er vendt op ved start, på hånden i stedet for at trække.')}</ul>
  <h3>Udlægninger</h3>
  <ul>${li(`Mindst 3 kort af samme værdi, heraf mindst 2 ægte. Jokere og toere kan erstatte andre kort, ${us ? 'højst 3 i hver udlægning' : 'men der skal altid være flest ægte kort'}.`,
    'Jeres første udlægning i en runde skal give 50 point. Den skal give 90, når I har 1.500 point, 120 fra 3.000 og 15, hvis I er under nul. Flere udlægninger kan tælles sammen.',
    us && 'Kan du lægge hele hånden på én gang med det antal canastaer, der kræves, behøver du ikke nå det antal point, hvis du har trukket fra trækbunken.')}</ul>
  <h3>Tag kasseringsbunken</h3>
  <ul>${li(`Det øverste kort skal lægges ud med det samme: med to ægte kort af samme værdi fra din hånd${dk ? ', også når I allerede har en udlægning af den' : ', med ét ægte kort og en joker eller toer, eller på en udlægning, I allerede har'}.`,
    cs && 'Har I canasta i den værdi, kan I ikke tage bunken, heller ikke med to ægte kort på hånden.',
    cs && 'Kun det øverste kort må bruges med det samme. Resten af bunken er lidt mørkere på hånden og må først lægges ud eller kasseres i din næste tur.',
    'Er det jeres første udlægning, så vælg alle de kort, du vil lægge ud, også jokere og toere, og tryk på bunken. Det øverste kort tæller med i pointene, men ikke resten af bunken.',
    !dk && 'Bunken er frossen, når der ligger en joker, en toer eller en rød treer i den. Så kræver det to ægte kort. Det samme gælder, indtil I har lagt ud.',
    dk ? 'En sort treer øverst spærrer bunken for den næste spiller.' : 'En sort treer, en joker eller en toer øverst spærrer bunken for den næste spiller.',
    !dk && 'Har du kun ét kort på hånden, må du ikke tage en bunke på ét kort.',
    us ? 'Når trækbunken er tom, skal du tage bunken, hvis det øverste kort passer til en af jeres udlægninger, og bunken ikke er frossen. Ellers slutter runden.' : 'Når trækbunken er tom, og du ikke tager bunken, slutter runden.')}</ul>
  <h3>Treere</h3>
  <ul>${li(`Røde treere lægges ned af sig selv, og du får et nyt kort. De giver 100 point hver eller 800 for alle fire, men trækkes fra, hvis I ikke har ${cs ? 'en canasta' : 'lagt ud'}.`, 'Sorte treere kan kun lægges ud, når du lukker spillet.')}</ul>
  <h3>Luk spillet</h3>
  <ul>${li(`Kom af med alle dine kort. Det kræver ${dk ? 'to canastaer' : cs ? 'én canasta' : 'én canasta med 4 spillere og to med 2 spillere'}.`,
    `${us ? 'Kasserer du dit sidste kort, er det lukkekortet. Det' : 'Dit sidste kort skal kasseres. Det er lukkekortet, og det'} lægges med bagsiden op.`,
    cs && 'Indtil I har en canasta, skal du have mindst ét kort tilbage, når du har kasseret.')}</ul>
  <h3>Point</h3>
  <table><tbody>${[['Joker', 50], ['Es og toer', 20], ['8 til konge', 10], ['4 til 7 og sort treer', 5], ['Ren canasta', 500], ['Canasta med joker eller toer', 300], ['Lukning', 100], ...(us ? [['Lukning på én tur (skjult)', 200]] : [])].map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join('')}</tbody></table>
  <p>Kort, du har tilbage på hånden, trækkes fra.${cs ? ' <strong>Har I ingen canasta, når runden slutter, tæller alt minus:</strong> også røde treere og de kort, I har lagt ud.' : ''}</p>
  <h3>Dit niveau</h3>
  <p>Både du og modstanderne har et niveau fra 1 til 100. Dit stiger, når du vinder, og falder, når du taber. Slår du svære modstandere, stiger det mest. Starter du et nyt spil uden at spille det gamle færdigt, tæller det som et nederlag. Med 4 spillere er din makker lige så god som modstanderne.</p>
  <p>Står der et niveau ved et navn ved bordet, er det en rigtig spillers fornavn og niveau. Computeren spiller for dem, og det ændrer ikke deres niveau.</p>
  <div class="buttons"><button class="btn main" data-act="close">Luk</button></div>`);
};

/* ---------- input ---------- */

const difficulty = () => (choice.auto ? Math.min(100, Math.max(1, Math.round(player.level))) : choice.difficulty);
function choose(c) {
  choice = { ...choice, ...c };
  account.store.write('canasta-choice', choice);
  render();
}
// Works without crypto.randomUUID, which older iPads lack.
const newId = () => '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, c => (c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16));
// Opponents first, then the partner. Our own players fill the empty seats; no name sits at the table twice.
function seating(players, real) {
  const taken = new Set([player.first_name.toLowerCase()]), table = [null];
  const free = p => !taken.has(p.name.toLowerCase()) && taken.add(p.name.toLowerCase());
  const guests = real.filter(free), own = ['Hugo', 'Rosa', 'Alma', 'Viggo', 'Karen', 'Ejnar'].map(name => ({ name }));
  for (const seat of players === 2 ? [1] : [1, 3, 2]) table[seat] = guests.shift() || own.find(free);
  return table;
}
// Leaving a game for a new one costs what losing it would. It is free until everyone has had a turn.
const begun = g => g.round > 1 || g.turnNo >= g.players;
const afterLeaving = g => nextLevel(player.level, { difficulty: g.difficulty, players: g.players, rules: g.rules, won: false, played: account.cachedGames().length });
function leave(g) {
  if (!g || !begun(g)) return;
  const before = player.level, after = afterLeaving(g);
  player = { ...player, level: after, current: null };
  account.saveResult({
    id: g.id, finished_at: new Date().toISOString(), players: g.players, rules: g.rules || 'us', difficulty: g.difficulty, won: false,
    score_us: g.scores[0], score_them: g.scores[1], rounds: g.round, canastas: g.canastas || 0, closed: g.closed || 0,
    level_before: before, level_after: after, abandoned: true
  });
}
function askNew() {
  const g = savedGame();
  if (!g) return start();
  const from = Math.round(player.level), to = begun(g) ? Math.round(afterLeaving(g)) : from;
  open(`<h2>Start et nyt spil?</h2><p>${!begun(g) ? 'Det spil, du er i gang med, bliver slettet. Det er knap begyndt, så det koster ikke noget.'
    : `<strong>Det koster på dit niveau ikke at spille færdigt.</strong> Det tæller som et nederlag, og dit niveau falder ${to < from ? `fra ${from} til ${to}` : 'lidt'}.`}</p>
    <div class="buttons"><button class="btn main" data-act="${begun(g) ? 'resume' : 'close'}">${begun(g) ? 'Spil færdigt' : 'Fortryd'}</button><button class="btn" data-act="start">Start nyt spil</button></div>`);
}
async function start() {
  const id = ++run, level = difficulty(), { players } = choice;
  busy = false;
  const b = app.querySelector('[data-act=new]');
  if (b) { b.disabled = true; b.textContent = 'Finder spillere …'; }
  const real = await account.opponents(level);
  if (id !== run || !player) return;
  game = { ...newGame(players, Math.random, player.rules), seats: seating(players, real), id: newId(), difficulty: level, canastas: 0, closed: 0, waiting: true };
  ui = fresh();
  step();
}

/* ---------- login ---------- */

const enter = p => { player = p; form = null; render(); fetchRanking(); };
async function logout() {
  if (account.unsent() && !confirm('Et spil er ikke sendt endnu, fordi du ikke er på nettet. Vil du logge ud alligevel?')) return;
  run++;
  clearTimeout(timer);
  if (dialog.open) dialog.close();
  account.signOut();
  game = player = page = null;
  form = { view: 'in' };
  render();
}
async function fetchPlayer() {
  try {
    const p = await account.load();
    offline = false;
    if (p) enter(p);
    else {
      const m = account.metadata();
      form = { view: 'player', names: !(m.first && m.last), values: { first: m.first, last: m.last } };
      render();
    }
  } catch (e) {
    offline = account.isOffline(e);
    if (account.cachedPlayer()) enter(account.cachedPlayer());
    else { form = { view: 'in', error: e.message }; render(); }
  }
}
async function submit(values) {
  const view = form.view;
  form = { ...form, values: { ...form.values, ...values, password: undefined }, error: '', info: '', wait: true };
  render();
  try {
    if (view === 'forgot') {
      await account.forgot(values.email);
      form = { view: 'in', values: form.values, info: 'Hvis mailen har en bruger, er der et link på vej.' };
      return render();
    }
    if (view === 'player') {
      account.store.write('canasta-news-ranking', true); // told on this screen
      const { first, last, experience, rules } = form.values, level = EXPERIENCE.find(([id]) => id === experience)[1];
      return enter(await account.createPlayer({ first_name: first.trim(), last_name: last.trim(), experience, start_level: level, level, rules }));
    }
    if (view === 'reset') await account.newPassword(values.password);
    else await account[view === 'up' ? 'signUp' : 'signIn']({ ...values, email: values.email.trim(), first: values.first?.trim(), last: values.last?.trim() });
    await fetchPlayer();
  } catch (e) {
    form = { ...form, wait: false, error: e.message };
    render();
  }
}
async function boot() {
  try {
    if (await account.fromLink()) { form = { view: 'reset' }; return render(); }
  } catch { /* an old link: log in as usual */ }
  if (!account.userId()) { form = { view: 'in' }; return render(); }
  app.innerHTML = `<main class="start">${LOGO}<p role="status">Henter dine spil …</p></main>`;
  await fetchPlayer();
}
const ACTIONS = {
  ready: () => { delete game.waiting; step(); },
  draw: () => play({ type: 'draw' }), take: takePile, meld: () => meld(), discard,
  undo: () => { ui.draft = []; ui.error = ''; render(); },
  rules: showRules, menu: showMenu, close: () => dialog.close(),
  next: () => { dialog.close(); play({ type: 'next' }); },
  size: () => setBig(!isBig()),
  resume: () => { if (dialog.open) dialog.close(); const g = savedGame(); if (g) { run++; busy = false; game = g; ui = fresh(); step(); } },
  new: askNew,
  points: () => showResult(),
  start: () => { dialog.close(); leave(savedGame()); start(); },
  ranking: () => { account.store.write('canasta-news-ranking', true); page = { rows: account.cachedRanking() }; render(); scrollTo(0, 0); fetchRanking(); },
  rankinghelp: () => open(rankingHelpHTML()), home: () => { page = null; render(); scrollTo(0, 0); },
  auto: () => choose({ auto: true }), stats: () => open(statsHTML(player, account.cachedGames())), logout,
  // Back to the front page. A game in progress stays saved.
  quit: () => { run++; busy = false; clear(); clearTimeout(timer); dialog.close(); if (game.winner !== null) save(); else { save(); player.current = game; } game = null; ui = fresh(); render(); fetchRanking(); }
};

document.addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b || b.disabled) return;
  if (b.dataset.tempo) {
    tempo = b.dataset.tempo;
    try { localStorage.setItem('canasta-tempo', tempo); } catch { /* not remembered */ }
    showMenu();
    dialog.querySelector(`[data-tempo=${tempo}]`).focus();
    return;
  }
  if (b.dataset.motion) {
    motion = b.dataset.motion === 'on';
    try { localStorage.setItem('canasta-motion', b.dataset.motion); } catch { /* not remembered */ }
    showMenu();
    dialog.querySelector(`[data-motion=${b.dataset.motion}]`).focus();
    return;
  }
  if (b.dataset.size) {
    setBig(b.dataset.size === 'true');
    showMenu();
    dialog.querySelector(`[data-size=${b.dataset.size}]`).focus();
    return;
  }
  if (busy && !['rules', 'menu', 'close', 'quit'].includes(b.dataset.act)) return;
  if (b.dataset.act) ACTIONS[b.dataset.act]();
  else if (b.dataset.meld) meld(b.dataset.meld);
  else if (b.dataset.card) {
    const c = +b.dataset.card;
    ui.sel.has(c) ? ui.sel.delete(c) : ui.sel.add(c);
    ui.error = '';
    render();
  }
  else if (b.dataset.view) { form = { view: b.dataset.view, values: form.values }; render(); }
  else if (b.dataset.level) choose({ auto: false, difficulty: Math.min(100, Math.max(1, difficulty() + +b.dataset.level)) });
  else if (b.dataset.rules) {
    player = { ...player, rules: b.dataset.rules };
    account.setRules(player.rules);
    render(); // the odds on the front page
    open(statsHTML(player, account.cachedGames()));
    dialog.querySelector(`[data-rules=${player.rules}]`).focus();
  }
  else if (b.dataset.players) choose({ players: +b.dataset.players });
});
document.addEventListener('submit', e => {
  e.preventDefault();
  if (!form.wait) submit(Object.fromEntries(new FormData(e.target)));
});
document.addEventListener('input', e => {
  if (e.target.id !== 'level') return;
  // Only the numbers change while the finger is on the slider.
  const d = +e.target.value, [b, name] = app.querySelector('output').children;
  choice = { ...choice, auto: false, difficulty: d };
  b.textContent = d;
  name.textContent = bandOf(d);
  app.querySelector('.odds').textContent = oddsText(player.level, d, choice.players, player.rules);
});
document.addEventListener('change', e => { if (e.target.id === 'level') choose({}); });
addEventListener('resize', () => game && !busy && render());

boot();
