// Card animations. Every move is shown by comparing where each card was and where it is now,
// so a new kind of move needs no code here.
import { closedByDiscard, isRed3 } from '../supabase/functions/_shared/engine.js';

export const CLOSE_TURN = 14; // degrees the closing card lies askew
const app = document.getElementById('app'), fx = document.getElementById('fx');
const wait = ms => new Promise(done => setTimeout(done, ms));

// Where every card is: 'stock', 'pile', 'hand-<seat>' or 'meld-<team>-<rank>' (red threes: rank R)
function places(s) {
  const at = new Map();
  s.stock.forEach(c => at.set(c, 'stock'));
  s.pile.forEach(c => at.set(c, 'pile'));
  s.hands.forEach((h, i) => h.forEach(c => at.set(c, `hand-${i}`)));
  s.melds.forEach((m, t) => Object.entries(m).forEach(([r, cs]) => cs.forEach(c => at.set(c, `meld-${t}-${r}`))));
  s.reds.forEach((cs, t) => cs.forEach(c => at.set(c, `meld-${t}-R`)));
  return at;
}

const spot = (el, turn = 0) => {
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: turn ? r.height : r.width, turn };
};

// Reads the positions on screen. Call it before and after rendering the new state.
export function snapshot(cardWidth) {
  const spots = {}, stacks = {}, cards = {};
  app.querySelectorAll('[data-card]').forEach(el => { cards[el.dataset.card] = spot(el); });
  app.querySelectorAll('.draft .card[data-id]').forEach(el => { cards[el.dataset.id] = spot(el); });
  app.querySelectorAll('[data-seat]').forEach(el => {
    const turn = el.classList.contains('left') ? 90 : el.classList.contains('right') ? -90 : 0;
    spots[`hand-${el.dataset.seat}`] = spot(el.querySelector('.backs i:last-child') || el.querySelector('.plate'), turn);
    if (!el.querySelector('.backs i')) spots[`hand-${el.dataset.seat}`].w = 40;
  });
  for (const [name, act] of [['stock', 'draw'], ['pile', 'take']]) {
    const el = app.querySelector(`[data-act=${act}]`);
    if (el) { spots[name] = { ...spot(el), w: cardWidth }; stacks[name] = { el, html: el.innerHTML }; }
  }
  app.querySelectorAll('[data-stack]').forEach(el => {
    const name = `meld-${el.dataset.stack}`;
    spots[name] = spot(el.lastElementChild);
    stacks[name] = { el, html: el.innerHTML, css: el.className };
  });
  return { spots, stacks, cards };
}

/* Shows the way from `prev` to `next`. The new state is already on screen: whatever is still on its
   way is hidden or shown as before, and the caller renders again when the promise resolves. */
export async function animate(prev, next, before, after, { me, face, cardWidth, tempo, motion }) {
  if (!motion) return wait(500 * tempo);
  const from = places(prev), to = places(next), list = [];
  for (const [card, a] of from) if (a !== to.get(card)) list.push({ card, a, b: to.get(card) });
  if (!list.length) return;
  const mine = `hand-${me}`, open = place => place === mine || place === 'pile' || place.startsWith('meld');
  const closing = closedByDiscard(next); // the last card lands face down and askew
  const drawn = list[0].a === 'stock';
  // Drawn cards come in the order they lie in the stock, everything else with the melds first.
  list.sort(drawn ? (x, y) => prev.stock.indexOf(y.card) - prev.stock.indexOf(x.card) : (x, y) => y.b.startsWith('meld') - x.b.startsWith('meld'));

  for (const name of new Set(list.map(f => f.b))) {
    const now = after.stacks[name], old = before.stacks[name];
    if (!now) continue;
    if (old) { now.el.innerHTML = old.html; if (old.css) now.el.className = old.css; }
    else now.el.style.visibility = 'hidden';
  }

  let end = 0, start = 0;
  const step = drawn ? 550 : Math.min(130, 1000 / list.length);
  for (const [i, { card, a, b }] of list.entries()) {
    const p = before.cards[card] || before.spots[a], to = (b === mine && after.cards[card]) || after.spots[b];
    if (!p || !to) continue;
    const last = closing && b === 'pile', q = last ? { ...to, turn: CLOSE_TURN } : to;
    if (b === mine) app.querySelector(`[data-card="${card}"]`).style.visibility = 'hidden';
    const up = open(a), down = open(b) && !last, flips = up !== down, lift = flips && a === 'stock';
    const time = (lift ? 1300 : flips ? 950 : 750) * tempo, delay = start * tempo;
    fly(card, p, q, { up, flips, lift, time, delay, face, cardWidth, z: drawn ? list.length - i : i }); // the next card waits under the one being turned
    end = Math.max(end, delay + time);
    start += drawn && isRed3(card) ? 1600 : step; // a red three is on the table before its replacement is drawn
  }
  await wait(end + 40);
}

function fly(card, p, q, { up, flips, lift, time, delay, face, cardWidth, z }) {
  const el = document.createElement('div');
  el.className = 'fly';
  el.style.zIndex = z;
  // The face is only put on the page when it is meant to be seen.
  el.innerHTML = `<div class="turn">${up || flips ? face(card) : ''}<span class="card back"></span></div>`;
  fx.append(el);
  const at = (s, more = '', scale = 1) => `translate(${s.x}px, ${s.y}px) translate(-50%, -50%) ${more} rotate(${s.turn}deg) scale(${(s.w / cardWidth) * scale})`;
  const timing = { duration: time, delay, fill: 'both' }, ease = 'cubic-bezier(.45, 0, .2, 1)';
  // From the stock: lift, turn over on the spot, rest a moment, then travel.
  el.animate(lift
    ? [{ transform: at(p), easing: 'ease-out' }, { transform: at(p, 'translateY(-14px)', 1.15), offset: 0.35 },
      { transform: at(p, 'translateY(-14px)', 1.15), offset: 0.5, easing: ease }, { transform: at(q) }]
    : [{ transform: at(p), easing: ease }, { transform: at(q) }], timing);
  const a = up ? 'rotateY(0deg)' : 'rotateY(180deg)', b = flips ? (up ? 'rotateY(180deg)' : 'rotateY(0deg)') : a;
  const [s, e] = lift ? [0.05, 0.4] : [0.3, 0.75];
  el.firstChild.animate([{ transform: a }, { transform: a, offset: s, easing: 'ease-in-out' }, { transform: b, offset: e }, { transform: b }], timing);
}

export const clear = () => fx.replaceChildren();
