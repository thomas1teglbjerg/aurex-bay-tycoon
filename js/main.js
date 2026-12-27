import {
  RULES, newGame, apply, viewFor, rankOf, suitOf, isRed, isWild, sum, teamOf, minimumFor,
  isCanasta, hasOpened, pluralRank, isFrozen, pileBlocked, closedByDiscard
} from '../supabase/functions/_shared/engine.js';
import { botMove, safeMove } from '../supabase/functions/_shared/bot.js';
import { snapshot, animate, clear, CLOSE_TURN } from './anim.js';

const ME = 0, KEY = 'canasta-game', PAUSE = 800; // ms before a computer player's next move
const ORDER = ['JOKER', '2', 'A', 'K', 'Q', 'J', '10', '9', '8', '7', '6', '5', '4', '3'];
const SUITS = { S: '♠', H: '♥', D: '♦', C: '♣' }, SUIT_NAMES = { S: 'spar', H: 'hjerter', D: 'ruder', C: 'klør' };
const FULL = { A: 'es', J: 'knægt', Q: 'dame', K: 'konge' };
const app = document.getElementById('app'), dialog = document.getElementById('dialog');

let game = load();
let ui = fresh(), timer = 0;
let busy = false, run = 0; // busy: cards are moving; run: goes up when a game is started or left
const TEMPO = { slow: ['Roligt', 1.5], normal: ['Normalt', 1], fast: ['Hurtigt', 0.5] };
let tempo = 'normal', motion = true; // motion is the player's own choice in the menu, not the device setting
try { tempo = TEMPO[localStorage.getItem('canasta-tempo')] ? localStorage.getItem('canasta-tempo') : 'normal'; } catch { /* use the default */ }
try { motion = localStorage.getItem('canasta-motion') !== 'off'; } catch { /* use the default */ }
const FIRST = 1.6; // the first round is played this much slower, so new players can follow
const speed = () => TEMPO[tempo][1] * (game?.round === 1 ? FIRST : 1);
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

const names = () => (game.players === 2 ? ['Dig', 'Rosa'] : ['Dig', 'Hugo', 'Alma', 'Rosa']);
const teamNames = () => (game.players === 2 ? ['Dig', 'Rosa'] : ['Dig og Alma', 'Hugo og Rosa']);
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
  if (game.phase === 'over') timer = setTimeout(showResult, closedByDiscard(game) ? 2500 : 1200) /* time to see the closing card */;
  else if (game.turn !== ME) timer = setTimeout(botStep, PAUSE * speed());
}

function botStep() {
  const v = viewFor(game, game.turn);
  let next;
  try { next = apply(game, game.turn, botMove(v)); } catch { next = apply(game, game.turn, safeMove(v)); }
  show(next);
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
  if (!cards.length) return say('Vælg kort på din hånd først');
  if (target && ranks.some(r => r !== target)) return say(`Her kan kun lægges ${pluralRank(target)}, jokere og toere`);
  if (!target && !ranks.length) return say('Tryk på den udlægning, som jokeren eller toeren skal lægges til');
  if (!target && wild.length && ranks.length > 1) return say('Med jokere og toere skal du lægge én værdi ud ad gangen');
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
    if (g.cards.length - w < 2) return say('En udlægning skal have mindst 2 ægte kort');
    if (w > RULES.MAX_WILD) return say('En udlægning må højst have 3 jokere eller toere');
    if (g.cards.length < 3) return say('En udlægning skal have mindst 3 kort');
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
  if (cards.some(c => !isWild(c) && rankOf(c) !== rank)) return say(`Vælg kun ${pluralRank(rank)}, jokere og toere til det øverste kort`);
  if (!cards.length && !game.melds[teamOf(ME)][rank]) return say(`Du har ingen ${nameOf(rank)} til det øverste kort`);
  play({ type: 'take', cards, extra: ui.draft.filter(g => g !== staged) });
}

function discard() {
  if (ui.sel.size !== 1) return say('Vælg ét kort at kassere');
  play({ type: 'discard', card: [...ui.sel][0] });
}

/* ---------- drawing ---------- */

const face = c => (c >= 104
  ? '<span class="c">JO</span><span class="m">★</span>'
  : `<span class="c">${rankOf(c)}</span><span class="s">${SUITS[suitOf(c)]}&#xFE0E;</span><span class="m">${SUITS[suitOf(c)]}&#xFE0E;</span>`);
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
  const min = minimumFor(game.scores[team]);
  const need = list.length ? '' : `<span class="need">Første udlægning: ${draft.length ? `${sum(draft.flatMap(g => g.cards))} af ${min}` : min} point</span>`;
  return `<section class="side ${mine ? 'ours' : 'theirs'}"><h2>${teamNames()[team]}${need}</h2><div class="melds">${body}</div></section>`;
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
  return 'Læg ud, og kassér et kort';
}

// The other players sit left, across and right, with their cards face down.
function seatHTML(seat) {
  const place = game.players === 2 ? 'top' : ['', 'left', 'top', 'right'][seat], n = game.hands[seat].length;
  const partner = game.players === 4 && seat === 2;
  return `<div data-seat="${seat}" class="seat ${place}${!game.waiting && (busy ? game.last?.seat : game.turn) === seat && (busy || game.phase !== 'over') ? ' on' : ''}" role="img" aria-label="${names()[seat]}${partner ? ', din makker' : ''}, ${n} kort">
    <div class="plate"><b>${names()[seat]}</b><span>${n} kort</span></div>
    <div class="backs" style="--n:${Math.max(n - 1, 1)}">${'<i></i>'.repeat(n)}</div></div>`;
}

// Your own name plate lights up like the others' when it is your turn, and says what to do.
function myPlateHTML() {
  if (game.waiting) return `<div class="plate me" aria-hidden="true"><b>Er du klar?</b><span>${lastText()}</span></div>`;
  const on = game.turn === ME && game.phase !== 'over' && (!busy || game.last?.seat === ME);
  const todo = game.phase === 'play' ? 'Læg ud eller kassér' : !game.stock.length ? 'Trækbunken er tom'
    : pileBlocked(game) ? 'Træk fra trækbunken' : 'Træk eller tag bunken';
  return `<div class="plate me${on ? ' on' : ''}" aria-hidden="true"><b>${on ? 'Din tur' : 'Dig'}</b><span>${on ? todo : `${game.hands[ME].length} kort`}</span></div>`;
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
  while (!fits() && w > 24) {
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
  const rows = Math.max(1, Math.min(wide ? 2 : 4, Math.ceil(((cards.length - 1) * (wide ? 38 : 34)) / (width - cw))));
  const per = Math.ceil(cards.length / rows), step = per > 1 ? Math.min(cw + 4, (width - cw) / (per - 1)) : 0;
  let html = '';
  for (let r = 0; r < rows; r++) {
    html += '<div class="row">' + cards.slice(r * per, (r + 1) * per).map((c, i) =>
      `<button class="${cls(c)}${ui.sel.has(c) ? ' sel' : ''}${ui.got.includes(c) ? ' new' : ''}" data-card="${c}" aria-pressed="${ui.sel.has(c)}" aria-label="${label(c)}${ui.got.includes(c) ? ', lige trukket' : ''}" style="${i ? `margin-left:${(step - cw).toFixed(1)}px` : ''}">${face(c)}</button>`).join('') + '</div>';
  }
  return html;
}

const ICON = {
  help: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.6 2.2c-.8.4-1.1.9-1.1 1.8M12 17h.01"/></svg>',
  menu: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>'
};

function render() {
  app.className = game ? 'table' : '';
  if (!game) return renderStart();
  const focus = document.activeElement?.dataset || {}, key = Object.keys(focus)[0];
  const turn = myTurn(), draw = turn && game.phase === 'draw', playing = turn && game.phase === 'play';
  const closed = closedByDiscard(game), top = game.pile.at(closed ? -2 : -1), canTake = draw && !pileBlocked(game);
  const frozen = !closed && game.pile.length > 0 && isFrozen(game.pile);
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
      ${ui.error ? `<p class="error" role="alert">${ui.error}</p>` : ''}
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

function renderStart() {
  app.innerHTML = `<main class="start">
    <div class="fan" aria-hidden="true">${[12, 25, 38, 51, 104].map(c => `<span class="${cls(c)}">${face(c)}</span>`).join('')}</div>
    <h1>Canasta</h1>
    <p>Saml kort af samme værdi. Syv ens er en canasta. Først til 5.000 point vinder.</p>
    <div class="choices">
      <button class="btn main" data-act="new4">4 spillere<small>Dig og Alma mod Hugo og Rosa</small></button>
      <button class="btn" data-act="new2">2 spillere<small>Dig mod Rosa med 15 kort hver</small></button>
      <button class="link" data-act="rules">Sådan spiller du</button>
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
  const rows = [['Kort lagt ud', 'cards'], ['Canastaer', 'canastas'], ['Røde treere', 'reds'], ['Lukning', 'out'], ['Kort på hånden', 'hand']];
  const tr = (name, a, b, css = '') => `<tr class="${css}"><th scope="row">${name}</th><td>${num(a)}</td><td>${num(b)}</td></tr>`;
  const title = game.winner === 0 ? (game.players === 2 ? 'Du har vundet spillet' : 'I har vundet spillet') : game.winner === 1 ? `${t[1]} har vundet spillet`
    : out === null ? 'Trækbunken er tom' : `${out === ME ? 'Du' : names()[out]} lukkede spillet`;
  open(`<h2>${title}</h2><table><thead><tr><th scope="col">Runde ${game.round}</th><th scope="col">${t[0]}</th><th scope="col">${t[1]}</th></tr></thead><tbody>
    ${rows.map(([n, k]) => tr(n, teams[0][k], teams[1][k])).join('')}
    ${tr('Denne runde', teams[0].total, teams[1].total, 'sum')}${tr('I alt', game.scores[0], game.scores[1], 'sum')}</tbody></table>
    <button class="btn main" data-act="${game.winner === null ? 'next' : 'quit'}">${game.winner === null ? 'Giv næste runde' : 'Nyt spil'}</button>`, false);
}

const showMenu = () => open(`<h2>Menu</h2><p>Spillet gemmes i denne browser. Du kan lukke siden og fortsætte senere.</p>
  <h3>Tempo</h3>
  <div class="buttons tempo">${Object.entries(TEMPO).map(([k, [name]]) => `<button class="btn${k === tempo ? ' main' : ''}" data-tempo="${k}" aria-pressed="${k === tempo}">${name}</button>`).join('')}</div>
  <h3>Animationer</h3>
  <div class="buttons">${[['on', 'Til'], ['off', 'Fra']].map(([k, name]) => `<button class="btn${(k === 'on') === motion ? ' main' : ''}" data-motion="${k}" aria-pressed="${(k === 'on') === motion}">${name}</button>`).join('')}</div>
  <div class="buttons"><button class="btn main" data-act="close">Spil videre</button><button class="btn" data-act="quit">Afslut spillet</button></div>`);

const showRules = () => open(`<h2>Sådan spiller du</h2>
  <p>Læg kort af samme værdi ud på bordet. Syv eller flere er en canasta. Den første side med 5.000 point vinder.</p>
  <h3>Din tur</h3>
  <ul><li>Træk fra trækbunken: ét kort med 4 spillere, to med 2 spillere. Eller tag hele kasseringsbunken.</li>
  <li>Læg ud, hvis du vil. Vælg kort, og tryk Læg ud, eller tryk på en af jeres udlægninger for at lægge til.</li>
  <li>Vælg ét kort, og tryk Kassér.</li></ul>
  <h3>Udlægninger</h3>
  <ul><li>Mindst 3 kort af samme værdi, heraf mindst 2 ægte. Jokere og toere kan erstatte andre kort, højst 3 i hver udlægning.</li>
  <li>Jeres første udlægning i en runde skal give 50 point. Den skal give 90, når I har 1.500 point, 120 fra 3.000 og 15, hvis I er under nul. Flere udlægninger kan tælles sammen.</li></ul>
  <h3>Tag kasseringsbunken</h3>
  <ul><li>Det øverste kort skal lægges ud med det samme: med to ægte kort af samme værdi, med ét ægte kort og en joker eller toer, eller på en udlægning, I allerede har.</li>
  <li>Bunken er frossen, når der ligger en joker, en toer eller en rød treer i den. Så kræver det to ægte kort. Det samme gælder, indtil I har lagt ud.</li>
  <li>En sort treer, en joker eller en toer øverst spærrer bunken for den næste spiller.</li></ul>
  <h3>Treere</h3>
  <ul><li>Røde treere lægges ned af sig selv, og du får et nyt kort. De giver 100 point hver eller 800 for alle fire, men trækkes fra, hvis I ikke har lagt ud.</li>
  <li>Sorte treere kan kun lægges ud, når du lukker spillet.</li></ul>
  <h3>Luk spillet</h3>
  <ul><li>Kom af med alle dine kort. Det kræver én canasta med 4 spillere og to med 2 spillere.</li>
  <li>Kasserer du dit sidste kort, er det lukkekortet. Det lægges med bagsiden op.</li></ul>
  <h3>Point</h3>
  <table><tbody>${[['Joker', 50], ['Es og toer', 20], ['8 til konge', 10], ['4 til 7 og sort treer', 5], ['Ren canasta', 500], ['Canasta med joker eller toer', 300], ['Lukning', 100], ['Lukning på én tur (skjult)', 200]].map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join('')}</tbody></table>
  <p>Kort, du har tilbage på hånden, trækkes fra.</p>
  <div class="buttons"><button class="btn main" data-act="close">Luk</button></div>`);

/* ---------- input ---------- */

const start = players => { run++; busy = false; game = { ...newGame(players), waiting: true }; ui = fresh(); step(); };
const ACTIONS = {
  new4: () => start(4), new2: () => start(2),
  ready: () => { delete game.waiting; step(); },
  draw: () => play({ type: 'draw' }), take: takePile, meld: () => meld(), discard,
  undo: () => { ui.draft = []; ui.error = ''; render(); },
  rules: showRules, menu: showMenu, close: () => dialog.close(),
  next: () => { dialog.close(); play({ type: 'next' }); },
  quit: () => { run++; busy = false; clear(); clearTimeout(timer); dialog.close(); game = null; ui = fresh(); save(); render(); }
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
  if (busy && !['rules', 'menu', 'close', 'quit'].includes(b.dataset.act)) return;
  if (b.dataset.act) ACTIONS[b.dataset.act]();
  else if (b.dataset.meld) meld(b.dataset.meld);
  else if (b.dataset.card) {
    const c = +b.dataset.card;
    ui.sel.has(c) ? ui.sel.delete(c) : ui.sel.add(c);
    ui.error = '';
    render();
  }
});
addEventListener('resize', () => game && !busy && render());

if (game) step();
else render();
