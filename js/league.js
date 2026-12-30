// The yearly league: who is in it, and its screens. The standings come from canasta_league() in the database.
import { esc } from './screens.js';

export const TRIAL = 10, PER_DAY = 3, FIRST_YEAR = 2027; // the same numbers as in canasta_league()
const MONTHS = ['januar', 'februar', 'marts', 'april', 'maj', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'december'];
const day = d => new Date(d).toLocaleDateString('sv', { timeZone: 'Europe/Copenhagen' }); // 2027-03-14
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// Where the player stands before the next game. `counts`: that game brings league points.
export function season(games, now = Date.now()) {
  const today = day(now), year = Math.max(FIRST_YEAR, +today.slice(0, 4)), begun = +today.slice(0, 4) >= FIRST_YEAR;
  const left = Math.max(0, TRIAL - games.length);
  const used = [...games].sort((a, b) => (Date.parse(a.finished_at) - Date.parse(b.finished_at))).slice(TRIAL).filter(g => day(g.finished_at) === today).length;
  return { year, begun, left, month: +today.slice(5, 7), date: `${+today.slice(8)}. ${MONTHS[+today.slice(5, 7) - 1]}`, full: used >= PER_DAY, counts: begun && !left && used < PER_DAY };
}

const ART = { 1: ['♥', 'A1', 1], 2: ['♠', 'K0'], 3: ['♦', 'Q1', 1], 4: ['♠', 'J0'] };
function card(place) {
  const [suit, art, red] = ART[place] || ['♠'];
  return `<span class="card${red ? ' red' : ''}" aria-hidden="true"><span class="c">${place}</span><span class="s">${suit}&#xFE0E;</span>${art ? `<span class="art ${art}"></span>` : `<span class="m">${suit}&#xFE0E;</span>`}</span>`;
}
const arrow = d => (d > 0 ? `<span class="up" aria-label="${d} op">▲ ${d}</span>` : d < 0 ? `<span class="down" aria-label="${-d} ned">▼ ${-d}</span>` : '<span class="same">–</span>');
const rowHTML = (r, move) => `<li class="lrow${r.me ? ' you' : ''}"><span class="n">${r.place}</span>${arrow(move)}<span class="who"><b>${esc(r.name)}</b><small>niveau ${r.level}</small></span><span>${r.games}</span><span class="p">${r.points}</span></li>`;
const HEAD = '<div class="lrow h" aria-hidden="true"><span>Nr.</span><span></span><span>Spiller</span><span>Spil</span><span>Point</span></div>';

// How far it is to the next place.
function gap(rows) {
  const i = rows.findIndex(r => r.me), me = rows[i], above = rows.slice(0, i).findLast(r => r.points > me.points);
  if (above) return `Der er ${above.points - me.points} point op til ${esc(above.name)}.`;
  const second = rows.find(r => !r.me);
  return !second ? 'Du er den første i ligaen.' : second.points === me.points ? `Du deler førstepladsen med ${esc(second.name)}.` : `Du fører med ${me.points - second.points} point.`;
}
// Why the player is not in the standings yet.
const waiting = s => (s.left ? `Spil ${s.left} hele spil mere, så er du med.` : s.begun ? 'Dit næste spil giver point.' : 'Du er klar til start.');

// On the front page. `rows`: the standings of the year, null if they are unknown.
// `news`: until the player has seen the league, it says what others can see.
export function stripHTML(rows, s, news) {
  if (!rows) return '';
  const me = rows.find(r => r.me);
  const above = me && rows.findLast(r => r.points > me.points);
  const text = news ? 'Nyt: Andre kan se dit fornavn, niveau, antal spil og point.' : !me ? waiting(s)
    : `${me.points} point. ${s.full ? 'Dagens spil er talt med.' : above ? `${above.points - me.points} op til ${esc(above.name)}.` : 'Du fører.'}`;
  return `<button class="strip" data-act="league">${me ? card(me.place) : ''}<span><b>${me ? `Liga ${s.year}: nr. ${me.place}` : s.begun ? `Liga ${s.year}` : `Liga ${s.year} fra 1. januar`}</b><small>${text}</small></span><i aria-hidden="true">›</i></button>`;
}

export function leagueHTML({ rows, month, error }, s) {
  const me = rows?.find(r => r.me), top = rows?.slice(0, 3) || [];
  const figure = i => (top[i] ? `<figure class="${i ? '' : 'top1'}">${card(i + 1)}<figcaption><b>${esc(top[i].name)}</b><span>${top[i].points} point</span></figcaption></figure>` : '');
  const box = me ? `<b>${me.place}.</b><div><h2>${me.moved > 0 ? `Du er rykket ${plural(me.moved, 'plads', 'pladser')} op` : me.moved < 0 ? `Du er rykket ${plural(-me.moved, 'plads', 'pladser')} ned` : `Du er nr. ${me.place}`}</h2><p>${gap(rows)}</p></div>`
    : `<div><h2>${s.left ? 'Find først dit niveau' : 'Du er med'}</h2><p>${waiting(s)}</p></div>`;
  const list = !rows ? `<p class="none" role="status">${error ? esc(error) : 'Henter stillingen …'}</p>`
    : rows.length ? `${HEAD}<ol>${rows.map(r => rowHTML(r, r.moved)).join('')}</ol>`
      : `<div class="how"><h2>${s.begun ? 'Ingen har fået point endnu' : 'Alle starter på 0 point 1. januar'}</h2><ul><li>Du får flest point for at slå modstandere, der er svære for dig.</li><li>Et nederlag koster lidt, så man kan rykke både op og ned.</li><li>Dine første ${TRIAL} spil finder dit niveau. Derefter er du med.</li><li>Dine ${PER_DAY} første spil hver dag tæller.</li><li>Hver måned har sin egen stilling.</li></ul></div>`;
  return `<main class="liga"><header><h1>Liga ${s.year}</h1><p>${s.begun ? `Stillingen ${s.date}` : 'Fra 1. januar til 31. december'}</p>
    ${s.begun ? `<div class="seg" role="group" aria-label="Periode">${[[0, 'Hele året'], [1, MONTHS[s.month - 1].replace(/^./, c => c.toUpperCase())]].map(([m, name]) => `<button class="btn${!!month === !!m ? ' main' : ''}" data-month="${m}" aria-pressed="${!!month === !!m}">${name}</button>`).join('')}</div>` : ''}</header>
    <div class="left">${top.length ? `<div class="pod">${figure(1)}${figure(0)}${figure(2)}</div>` : '<div class="pod" aria-hidden="true">' + [2, 1, 3].map(n => `<figure class="${n === 1 ? 'top1' : ''}">${card(n)}</figure>`).join('') + '</div>'}
    <div class="standing">${box}</div></div>
    <section class="list" aria-label="Stillingen">${list}</section>
    <footer><button class="link" data-act="leaguehelp">Sådan får du point</button><button class="btn line" data-act="home">Tilbage</button></footer></main>`;
}

// After a finished game that counted. `before`: the place before it, if known.
export function afterHTML({ rows, points, won, before }, s) {
  const i = rows ? rows.findIndex(r => r.me) : -1, me = rows?.[i], from = Math.max(0, Math.min(i - 1, (rows?.length || 0) - 3)), up = before ? before - me?.place : 0;
  return `<main class="after"><h2>${won ? 'Flot spillet!' : 'Bedre held næste gang'}</h2>
    <div><div class="plus${won ? '' : ' minus'}">${points > 0 ? '+' : points < 0 ? '−' : ''}${Math.abs(points)}</div><p>point i Liga ${s.year}</p></div>
    ${me ? `<h2>${up > 0 ? `Du er rykket op på ${me.place}. pladsen` : up < 0 ? `Du er rykket ned på ${me.place}. pladsen` : `Du er nr. ${me.place}`}</h2>
    <div class="list"><ol>${rows.slice(from, from + 3).map(r => rowHTML(r, r.me ? up : 0)).join('')}</ol></div>` : '<p role="status">Henter stillingen …</p>'}
    <button class="btn main" data-act="home">Videre</button></main>`;
}

export const leagueHelpHTML = () => `<h2>Sådan får du point</h2>
  <p>Du får flest point for at slå modstandere, der er svære for dig. Derfor kan alle vinde ligaen, uanset niveau.</p>
  <table><thead><tr><th scope="col">Dine chancer</th><th scope="col">Sejr</th><th scope="col">Nederlag</th></tr></thead><tbody>
  <tr><td>3 ud af 10</td><td>+14</td><td>−3</td></tr><tr><td>5 ud af 10</td><td>+10</td><td>−5</td></tr><tr><td>8 ud af 10</td><td>+4</td><td>−8</td></tr></tbody></table>
  <ul><li>Dine første ${TRIAL} spil finder dit niveau. Derefter er du med.</li><li>Dine ${PER_DAY} første spil hver dag tæller.</li><li>Kun spil, du spiller færdigt, tæller.</li>
  <li>Du kan ikke komme under 0 point.</li><li>Hver måned har sin egen stilling, hvor alle starter på 0.</li><li>Pilene viser, hvor mange pladser man er rykket på en uge.</li>
  <li>Andre kan se dit fornavn, dit niveau, dine point og antallet af dine ligaspil.</li></ul>
  <div class="buttons"><button class="btn main" data-act="close">Luk</button></div>`;
