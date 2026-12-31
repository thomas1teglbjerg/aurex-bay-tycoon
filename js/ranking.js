// The ranking: everyone by their level now. The list comes from canasta_ranking() in the database.
import { esc } from './screens.js';
import { BANDS, bandOf } from '../supabase/functions/_shared/level.js';

export const TRIAL = 10; // finished games before a player is on the list, the same as in canasta_ranking()
const levels = n => `${n} ${n === 1 ? 'niveau' : 'niveauer'}`;
const places = n => `${n === 1 ? 'én' : n} ${n === 1 ? 'plads' : 'pladser'}`;

const ART = { 1: ['♥', 'A1', 1], 2: ['♠', 'K0'], 3: ['♦', 'Q1', 1], 4: ['♠', 'J0'] };
function card(place) {
  const [suit, art, red] = ART[place] || ['♠'];
  return `<span class="card${red ? ' red' : ''}" aria-hidden="true"><span class="c">${place}</span><span class="s">${suit}&#xFE0E;</span>${art ? `<span class="art ${art}"></span>` : `<span class="m">${suit}&#xFE0E;</span>`}</span>`;
}
const arrow = d => (d > 0 ? `<span class="up" aria-label="${d} op">▲ ${d}</span>` : d < 0 ? `<span class="down" aria-label="${-d} ned">▼ ${-d}</span>` : '<span class="same" aria-hidden="true">–</span>');
const rowHTML = r => `<li class="lrow${r.me ? ' you' : ''}"><span class="n">${r.place}</span>${arrow(r.moved)}<span class="who"><b>${esc(r.name)}</b></span><span class="p">${r.level}</span></li>`;

// How far it is to the player above.
function gap(rows, me) {
  const above = rows.findLast(r => r.place < me.place);
  if (above) return above.level > me.level ? `${levels(above.level - me.level)} op til ${esc(above.name)}` : `Lige efter ${esc(above.name)}`;
  const next = rows.find(r => !r.me);
  return !next ? 'Du er den første på listen' : next.place === 1 ? `Du deler førstepladsen med ${esc(next.name)}` : 'Du ligger øverst';
}
const left = played => `Spil ${TRIAL - played} hele spil mere, så er du med.`;

// On the front page. `rows`: null if the list is unknown. `news`: until the player has opened it, it says what others see.
export function stripHTML(rows, played, news) {
  if (!rows) return '';
  const me = rows.find(r => r.me);
  return `<button class="strip" data-act="ranking">${me ? card(me.place) : ''}<span><b>${me ? `Du er nr. ${me.place} af ${rows.length}` : 'Ranglisten'}</b><small>${news ? 'Nyt: Alle på listen kan se dit fornavn og niveau.' : me ? gap(rows, me) : played < TRIAL ? left(played) : 'Se alle spillere efter niveau'}</small></span><i aria-hidden="true">›</i></button>`;
}

export function rankingHTML({ rows, error }, played) {
  const me = rows?.find(r => r.me), top = rows?.slice(0, 3) || [];
  const figure = i => (top[i] ? `<figure class="${i ? '' : 'top1'}">${card(i + 1)}<figcaption><b>${esc(top[i].name)}</b><span>Niveau ${top[i].level}</span></figcaption></figure>` : '');
  let box;
  if (me) {
    const i = BANDS.findIndex(b => b[1] === bandOf(me.level)), from = BANDS[i][0], next = BANDS[i + 1];
    box = `<b>${me.place}.</b><div><h2>${me.moved ? `Du er rykket ${places(Math.abs(me.moved))} ${me.moved > 0 ? 'op' : 'ned'}` : `Du er nr. ${me.place} af ${rows.length}`}</h2>
      <p>${gap(rows, me)}${next ? `, ${next[0] - me.level} til ${next[1]}` : ''}</p>${next ? `<div class="bar" aria-hidden="true"><i style="width:${Math.round((me.level - from) / (next[0] - from) * 100)}%"></i></div>` : ''}</div>`;
  } else box = `<div><h2>${played < TRIAL ? 'Find først dit niveau' : 'Du er på vej'}</h2><p>${played < TRIAL ? left(played) : 'Du kommer på listen, når dine spil er sendt.'}</p></div>`;
  let band = '';
  const list = !rows ? `<p class="none" role="status">${error ? esc(error) : 'Henter ranglisten …'}</p>` : !rows.length ? `<p class="none">Ingen har spillet ${TRIAL} hele spil endnu.</p>`
    : `<ol>${rows.map(r => {
      const b = bandOf(r.level), i = BANDS.findIndex(x => x[1] === b), head = b === band ? '' : `<li class="band">${b} <span>niveau ${BANDS[i][0]}–${(BANDS[i + 1]?.[0] || 101) - 1}</span></li>`;
      band = b;
      return head + rowHTML(r);
    }).join('')}</ol>`;
  return `<main class="liga"><header><h1>Ranglisten</h1><p>Alle spillere efter niveau</p></header>
    <div class="left"><div class="pod">${top.length ? figure(1) + figure(0) + figure(2) : [2, 1, 3].map(n => `<figure class="${n === 1 ? 'top1' : ''}">${card(n)}</figure>`).join('')}</div>
    <div class="standing">${box}</div></div>
    <section class="list" aria-label="Alle spillere">${list}</section>
    <footer><button class="link" data-act="rankinghelp">Sådan virker ranglisten</button><button class="btn line" data-act="home">Tilbage</button></footer></main>`;
}

export const rankingHelpHTML = () => `<h2>Sådan virker ranglisten</h2>
  <ul><li>Din plads afhænger kun af dit niveau lige nu.</li><li>Niveauet stiger, når du vinder, og falder, når du taber. Slår du svære modstandere, stiger det mest.</li>
  <li>Du kommer på listen, når du har spillet ${TRIAL} hele spil. De finder dit niveau.</li><li>Dit niveau falder ikke, fordi du holder pause.</li><li>Starter du et nyt spil uden at spille det gamle færdigt, tæller det som et nederlag.</li>
  <li>Pilene viser, hvor mange pladser man er rykket på en uge.</li><li>Alle på listen kan se dit fornavn og dit niveau. Andet om dig vises ikke.</li></ul>
  <div class="buttons"><button class="btn main" data-act="close">Luk</button></div>`;
