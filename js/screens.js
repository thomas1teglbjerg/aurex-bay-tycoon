// The screens around the game: login, new player, front page and statistics. They only return HTML.
import { BANDS, bandOf, chance, EXPERIENCE } from '../supabase/functions/_shared/level.js';

export const esc = t => String(t ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const num = n => n.toLocaleString('da');
const field = (name, label, type, auto, value = '', more = '') =>
  `<label class="field">${label}<input name="${name}" type="${type}" autocomplete="${auto}" value="${esc(value)}" required ${more}></label>`;
const note = f => (f.error ? `<p class="problem" role="alert">${esc(f.error)}</p>` : f.info ? `<p class="info" role="status">${esc(f.info)}</p>` : '');
const button = (f, text) => `<button class="btn main" ${f.wait ? 'disabled' : ''}>${f.wait ? 'Vent …' : text}</button>`;
const PASSWORD = 'minlength="8"';

export const RULE_SETS = [['dk', 'Danske regler', '13 kort, træk 1, luk med 2 canastaer'], ['us', 'Amerikanske regler', '11 kort, træk 1, luk med 1 canasta']];

export const LOGO = '<h1 class="logo"><img src="img/logo.webp" width="960" height="603" alt="Kanasta. Til ære for Chr. Søndergaard"></h1>';

// Large text for players with poor eyesight. Kept on the device, since the screens differ.
export const isBig = () => document.documentElement.classList.contains('big');
export const sizeText = () => (isBig() ? 'Normal tekst' : 'Større tekst');

export function loginHTML(f) {
  const v = f.values || {};
  const names = field('first', 'Fornavn', 'text', 'given-name', v.first, 'maxlength="40"') + field('last', 'Efternavn', 'text', 'family-name', v.last, 'maxlength="60"');
  const mail = field('email', 'Mail', 'email', 'email', v.email, 'autocapitalize="none" spellcheck="false"');
  const views = {
    in: `<h2>Log ind</h2>${mail}${field('password', 'Adgangskode', 'password', 'current-password')}${note(f)}${button(f, 'Log ind')}
      <button type="button" class="btn line" data-view="up">Opret ny bruger</button>
      <button type="button" class="link" data-view="forgot">Glemt adgangskode?</button>`,
    up: `<h2>Opret bruger</h2><div class="two">${names}</div>${mail}${field('password', 'Vælg en adgangskode (mindst 8 tegn)', 'password', 'new-password', '', PASSWORD)}${note(f)}${button(f, 'Fortsæt')}
      <button type="button" class="link" data-view="in">Jeg har allerede en bruger</button>`,
    forgot: `<h2>Glemt adgangskode</h2><p>Skriv din mail. Så sender vi et link, hvor du kan vælge en ny.</p>${mail}${note(f)}${button(f, 'Send link')}
      <button type="button" class="link" data-view="in">Tilbage til log ind</button>`,
    reset: `<h2>Vælg ny adgangskode</h2>${field('password', 'Ny adgangskode (mindst 8 tegn)', 'password', 'new-password', '', PASSWORD)}${note(f)}${button(f, 'Gem og fortsæt')}`,
    player: `<h2>Hvor god er du til canasta?</h2><p>Så finder vi modstandere, der passer til dig. Dit niveau følger med, når du spiller.</p>
      ${f.names ? `<div class="two">${names}</div>` : ''}
      <div class="levels">${EXPERIENCE.map(([id, , name, text]) => `<label class="pick"><input type="radio" name="experience" value="${id}" ${v.experience === id ? 'checked' : ''} required><span><b>${name}</b><small>${text}</small></span></label>`).join('')}</div>
      <h2>Hvilke regler vil du spille efter?</h2><p>Du kan altid skifte under Profil.</p>
      <div class="levels">${RULE_SETS.map(([id, name, text]) => `<label class="pick"><input type="radio" name="rules" value="${id}" ${v.rules === id ? 'checked' : ''} required><span><b>${name}</b><small>${text}</small></span></label>`).join('')}</div>
      <label class="pick"><input type="checkbox" name="visible" ${v.experience && !v.visible ? '' : 'checked'}><span><b>Andre spillere må møde mig</b><small>De møder en computer med dit fornavn og niveau. Intet andet vises.</small></span></label>
      ${note(f)}${button(f, 'Kom i gang')}<button type="button" class="link" data-act="logout">Log ud</button>`
  };
  return `<main class="start">${LOGO}<form class="login" data-form="${f.view}">${views[f.view]}</form><button class="link size" data-act="size">${sizeText()}</button></main>`;
}

export const oddsText = (level, difficulty, players, rules) => {
  const n = Math.round(chance(level, difficulty, players, rules) * 10);
  return n >= 10 ? 'Du vinder næsten hver gang' : n <= 0 ? 'Du vinder næsten aldrig' : `Du vinder cirka ${n} ud af 10 spil`;
};

export function homeHTML({ player, difficulty, auto, players, saved, offline, news }) {
  const level = Math.round(player.level);
  return `<main class="start home">
    <div class="col">${LOGO}
    <section class="mylevel"><b>${level}</b><div><h2>Dit niveau</h2><p>${bandOf(level)}, på en skala fra&nbsp;1&nbsp;til&nbsp;100</p></div></section>
    ${news ? '<div class="news"><p><strong>Nyt:</strong> Nu kan I møde hinanden. Andre spillere kan møde en computer med dit fornavn og niveau. Du kan slå det fra nederst i Profil.</p><button class="btn" data-act="news">OK</button></div>' : ''}
    ${saved ? '<button class="btn main big" data-act="resume">Fortsæt spillet</button>' : ''}</div>
    <div class="col">
    <section class="setup">
      <h2 id="how">Hvor svære modstandere?</h2>
      <div class="dial"><button class="btn" data-level="-1" aria-label="Lettere">−</button>
        <output for="level"><b>${difficulty}</b><span>${bandOf(difficulty)}</span></output>
        <button class="btn" data-level="1" aria-label="Sværere">+</button></div>
      <input type="range" id="level" min="1" max="100" value="${difficulty}" aria-labelledby="how" aria-valuetext="${difficulty}, ${bandOf(difficulty)}">
      <p class="odds">${oddsText(player.level, difficulty, players, player.rules)}</p>
      <button class="btn line" data-act="auto" ${auto ? 'disabled' : ''}>${auto ? 'Passer til dit niveau' : 'Vælg det, der passer til mig'}</button>
    </section>
    <div class="seg" role="group" aria-label="Antal spillere">${[4, 2].map(n => `<button class="btn${players === n ? ' main' : ''}" data-players="${n}" aria-pressed="${players === n}">${n} spillere<small>${n === 4 ? 'Dig og en makker mod to' : 'Dig mod én'}</small></button>`).join('')}</div>
    <button class="btn ${saved ? 'line' : 'main'} big" data-act="new">${saved ? 'Start et nyt spil' : 'Spil'}</button>
    ${offline ? '<p class="info">Du er ikke på nettet. Dine spil gemmes her og sendes, når du er på igen.</p>' : ''}</div>
    <footer><button class="link" data-act="stats">Profil</button><button class="link" data-act="rules">Sådan spiller du</button><button class="link size" data-act="size">${sizeText()}</button><button class="link" data-act="logout">Log ud</button></footer></main>`;
}

// Which rules new games follow.
const rulesHTML = player => `<h3>Regler</h3><p>Gælder, når du starter et nyt spil.</p>
    <div class="buttons">${RULE_SETS.map(([id, name]) => `<button class="btn${id === (player.rules || 'us') ? ' main' : ''}" data-rules="${id}" aria-pressed="${id === (player.rules || 'us')}">${name}</button>`).join('')}</div>`;

// May other players meet a computer with my name and level?
const meetHTML = (player, error) => (player.visible === undefined ? '' : `<h3 id="meet">Andre spillere må møde mig</h3>
    <p>De møder en computer, der spiller på dit niveau. De ser kun dit fornavn og dit niveau, og deres spil ændrer ikke dit niveau.</p>
    ${error ? `<p role="alert"><strong>${esc(error)}</strong></p>` : ''}
    <div class="buttons">${[[true, 'Ja'], [false, 'Nej']].map(([k, name]) => `<button class="btn${k === player.visible ? ' main' : ''}" data-act="visible" aria-pressed="${k === player.visible}" ${k === player.visible ? 'disabled' : ''}>${name}</button>`).join('')}</div>`);

// Real players met as opponents, the ones met most often first.
function metHTML(games) {
  const met = new Map();
  for (const g of games) for (const o of g.opponents || []) {
    const m = met.get(o.key) || { games: 0, won: 0 };
    met.set(o.key, { name: o.name, level: o.level, games: m.games + 1, won: m.won + (g.won ? 1 : 0) });
  }
  if (!met.size) return '';
  return `<h3>Spillere, du har mødt</h3><table><thead><tr><th scope="col">Navn og niveau</th><th scope="col">Spil</th><th scope="col">Du vandt</th></tr></thead><tbody>
    ${[...met.values()].sort((a, b) => b.games - a.games).slice(0, 20).map(m => `<tr><td>${esc(m.name)} · ${esc(m.level)}</td><td>${m.games}</td><td>${m.won}</td></tr>`).join('')}</tbody></table>`;
}

const percent = (won, all) => (all ? `${Math.round(won / all * 100)} %` : '–');

function curve(levels) {
  const w = 460, h = 150, last = levels.slice(-60), x = i => 34 + i * (w - 50) / Math.max(1, last.length - 1);
  const lo = Math.max(0, Math.floor((Math.min(...last) - 4) / 10) * 10), hi = Math.min(100, Math.ceil((Math.max(...last) + 4) / 10) * 10);
  const y = v => 10 + (hi - v) * (h - 20) / (hi - lo), end = last.at(-1);
  return `<svg class="curve" viewBox="0 0 ${w} ${h}" role="img" aria-label="Dit niveau er gået fra ${Math.round(last[0])} til ${Math.round(end)}">
    ${[lo, hi].map(v => `<line x1="34" x2="${w - 8}" y1="${y(v)}" y2="${y(v)}"/><text x="26" y="${y(v) + 5}">${v}</text>`).join('')}
    <polyline points="${last.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')}"/><circle cx="${x(last.length - 1)}" cy="${y(end)}" r="5"/></svg>`;
}

export function statsHTML(player, games, error) {
  const won = games.filter(g => g.won), head = `<h2>${esc(player.first_name)} ${esc(player.last_name)}</h2>${rulesHTML(player)}<h3>Statistik</h3>`;
  const close = `${meetHTML(player, error)}<div class="buttons"><button class="btn main" data-act="close">Luk</button></div>`;
  if (!games.length) return `${head}<p>Dit niveau er ${Math.round(player.level)}. Når du har spillet dit første spil færdigt, kan du se din udvikling her.</p>${close}`;
  let best = 0, run = 0;
  for (const g of games) { run = g.won ? run + 1 : 0; best = Math.max(best, run); }
  const total = k => games.reduce((t, g) => t + g[k], 0);
  const row = (name, list) => (list.length ? `<tr><td>${name}</td><td>${list.length}</td><td>${list.filter(g => g.won).length}</td><td>${percent(list.filter(g => g.won).length, list.length)}</td></tr>` : '');
  const inBand = i => games.filter(g => g.difficulty >= BANDS[i][0] && g.difficulty < (BANDS[i + 1]?.[0] || 101));
  const heading = first => `<thead><tr><th scope="col">${first}</th><th scope="col">Spil</th><th scope="col">Vundet</th><th scope="col">Andel</th></tr></thead>`;
  const change = g => { const d = Math.round(g.level_after) - Math.round(g.level_before); return `${Math.round(g.level_after)}${d ? ` (${d > 0 ? '+' : '−'}${Math.abs(d)})` : ''}`; };
  return `${head}
    <div class="figures"><div><b>${Math.round(player.level)}</b>Niveau</div><div><b>${num(games.length)}</b>Spil</div><div><b>${percent(won.length, games.length)}</b>Vundet</div></div>
    <h3>Dit niveau</h3>${curve([games[0].level_before, ...games.map(g => g.level_after)])}
    <h3>Rekorder</h3><table><tbody>
      <tr><td>Højeste niveau</td><td>${Math.round(Math.max(games[0].level_before, ...games.map(g => g.level_after)))}</td></tr>
      <tr><td>Sværeste modstandere, du har slået</td><td>${won.length ? Math.max(...won.map(g => g.difficulty)) : '–'}</td></tr>
      <tr><td>Flest sejre i træk</td><td>${best}</td></tr>
      <tr><td>Flest point i et spil</td><td>${num(Math.max(...games.map(g => g.score_us)))}</td></tr>
      <tr><td>Canastaer i alt</td><td>${num(total('canastas'))}</td></tr>
      <tr><td>Runder, du har lukket</td><td>${num(total('closed'))} af ${num(total('rounds'))}</td></tr></tbody></table>
    <h3>Efter sværhedsgrad</h3><table>${heading('Modstandere')}<tbody>${BANDS.map(([from, name], i) => row(`${name} (${from}–${(BANDS[i + 1]?.[0] || 101) - 1})`, inBand(i))).join('')}</tbody></table>
    <h3>Efter antal spillere</h3><table>${heading('Bord')}<tbody>${row('4 spillere', games.filter(g => g.players === 4))}${row('2 spillere', games.filter(g => g.players === 2))}</tbody></table>
    ${games.some(g => g.rules === 'dk') ? `<h3>Efter regler</h3><table>${heading('Regler')}<tbody>${RULE_SETS.map(([id, name]) => row(name, games.filter(g => (g.rules || 'us') === id))).join('')}</tbody></table>` : ''}
    ${metHTML(games)}
    <h3>Seneste spil</h3><table><thead><tr><th scope="col">Dato</th><th scope="col">Mod</th><th scope="col">Point</th><th scope="col">Niveau</th></tr></thead><tbody>
      ${games.slice(-10).reverse().map(g => `<tr><td>${new Date(g.finished_at).toLocaleDateString('da', { day: 'numeric', month: 'short' })}<br><strong>${g.won ? 'Vundet' : 'Tabt'}</strong></td><td>${g.difficulty}</td><td>${num(g.score_us)}<br>${num(g.score_them)}</td><td>${change(g)}</td></tr>`).join('')}</tbody></table>${close}`;
}
