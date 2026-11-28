// Aurex Bay Tycoon — specialist signatures: the personal perks that make specialists differ (SIG from engine.js, ctx sx(city)).
// Who has which signature and the type (Earner / Balanced / Game changer) live on TALENT in content.js, numbers in SIGNATURE.
// Small rules are read where they act (talent.js, ops.js, bots.js, build.js, logistics.js, life.js, ads.js, deals.js, engine.js);
// this file holds the ones that run on their own: Priya's weekly stock tip, Olga's forward contracts, Elena's key accounts,
// Diego's patents and Viktor's turnarounds.
import { STOCKS, GOODS, RECIPES, TYPES, SIZES, SIGNATURE as SG } from './content.js';
import * as TAL from './talent.js';
import * as MAIL from './mail.js';

const r2 = (v) => Math.round(v * 100) / 100;
const r4 = (v) => Math.round(v * 10000) / 10000;
const ok = (msg) => ({ ok: true, msg });
const err = (msg) => ({ ok: false, msg });
const WEEK = 1 / 48, MONTH = 1 / 12;
const humans = (city) => Object.values(city.players).filter((p) => !p.bot && !p.admin);
const fromT = (city, tid) => ({ n: TAL.PERSON[tid].name, r: TAL.title(city, tid), tid });
export function ensure(city) { if (!city.sig) city.sig = {}; const s = city.sig; s.lock = s.lock || {}; s.turn = s.turn || {}; s.used = s.used || {}; return s; }

// ---------------------------------------------------------------- Priya Shah: the share that moves most by next week's close
// next = { [stock]: change by next close } (engine.js knows the walk and the change it has drawn for next week)
export function priyaWeek(city, next) {
  const ps = humans(city).filter((p) => TAL.has(city, p, 't-priya')); if (!ps.length) return;
  const best = Object.entries(next).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))[0]; if (!best) return;
  const [id, ch] = best, s = STOCKS.find((x) => x.id === id), pct = Math.abs(ch) * 100, size = pct >= 4 ? 'a lot' : pct >= 2 ? 'clearly' : 'a little';
  ps.forEach((p) => {
    p.mail = (p.mail || []).filter((x) => x.sig !== 'priya'); // only the newest tip stays in the inbox
    MAIL.send(p, { g: city.g, m: city.m, from: fromT(city, 't-priya'), sig: 'priya', kind: ch > 0 ? 'good' : 'bad', subj: `This week: ${s.name} ${ch > 0 ? 'up' : 'down'}`,
      body: `My read for this week: ${s.name} moves ${size} ${ch > 0 ? 'up' : 'down'} by Friday's close, more than any other share on the exchange. A world card can still change the picture, so do not bet the house on it.` });
  });
}

// ---------------------------------------------------------------- Olga Petrova: fix the import price of one supply for 3 months
// city.sig.lock[ownerId] = { g, px, until (game time), by }
export function lockOf(city, id, g) { const k = city.sig && city.sig.lock && city.sig.lock[id]; return k && k.g === g && k.until > city.g ? k.px : null; }
// the supplies a tycoon buys most, by value a month (ctx.runs(pid) = companies they run, ctx.importPrice(g))
function bought(city, p, ctx) {
  const use = {};
  ctx.runs(p.id).forEach((l) => { const r = RECIPES[l.type]; if (!r || !l.ops) return; Object.entries(r.in || {}).forEach(([g, q]) => { if (!GOODS[g] || GOODS[g].mains) return; use[g] = (use[g] || 0) + q * SIZES[l.size].mult * ctx.importPrice(g); }); });
  return Object.entries(use).sort((a, b) => b[1] - a[1]).map(([g]) => g);
}
function olgaMonth(city, m, ctx) {
  humans(city).filter((p) => TAL.has(city, p, 't-olga') && !ctx.inactive(p)).forEach((p) => {
    const lk = city.sig.lock[p.id]; if (lk && lk.until > city.g) return;
    const last = city.sig.used['olga:' + p.id]; if (last != null && m - last < 3) return;
    const gs = bought(city, p, ctx).slice(0, 3); if (!gs.length) return;
    city.sig.used['olga:' + p.id] = m;
    MAIL.send(p, { g: city.g, m, from: fromT(city, 't-olga'), sig: 'olga', kind: 'info', subj: 'Shall I fix a price?', due: r4(city.g + 2 * WEEK),
      body: `I can fix the import price of one supply for all your companies for the next ${SG.olga.months} months, at today's price. If prices rise, you win. If they fall, you still pay today's price. Which one?`,
      opts: [...gs.map((g) => ({ l: `Fix ${GOODS[g].name.toLowerCase()}`, d: `${r2(ctx.importPrice(g) * 1000)} k per ${GOODS[g].unit} for ${SG.olga.months} months`, sig: { k: 'lock', g } })), { l: 'Not now', d: 'Buy at market prices', safe: true, sig: { k: 'pass' } }] });
  });
}

// ---------------------------------------------------------------- Elena Rossi: a key account once a quarter
function elenaMonth(city, m, ctx) {
  if (m % 3 !== 1) return;
  Object.values(city.players).filter((p) => !p.bot && TAL.has(city, p, 't-elena')).forEach((p) => {
    const a = p.assign && p.assign.jason, l = a && ctx.listing(a.lid); if (!l || !TAL.leads(city, l, 't-elena')) return;
    const od = ctx.keyAccount(l); if (!od) return;
    MAIL.send(p, { g: city.g, m, from: fromT(city, 't-elena'), lid: l.id, kind: 'good', subj: 'I landed a key account',
      body: `I have closed a big one for ${MAIL.coName(l)}: ${od.units} units at ${r2(od.value)} M, about three times a normal order and a quarter above our price. It is waiting in the orders. Answer it before the month is out.` });
  });
}

// ---------------------------------------------------------------- Diego Alvarez: patents
// city.sig.pat[type] = { lid, until (month), tech }. Every other running company of that type pays the holder a licence.
export function patent(city, l, tech, ctx) {
  const s = ensure(city); s.pat = s.pat || {};
  s.pat[l.type] = { lid: l.id, until: city.m + SG.patent.months, tech };
  ctx.notify(l, `Patent granted: ${TYPES[l.type].name} technology level ${tech}`, `Diego's team patented it. For ${SG.patent.months / 12} years every other ${TYPES[l.type].name.toLowerCase()} in the city pays you ${SG.patent.pay} M × its size a year.`, 'good');
  ctx.news(`New patent in ${TYPES[l.type].name.toLowerCase()}`, `${MAIL.coName(l)} patents its technology level ${tech}. Rivals in the trade will pay licences for two years.`, 'info');
}
export function patentOf(city, type) { const pt = city.sig && city.sig.pat && city.sig.pat[type]; return pt && pt.until > city.m ? pt : null; }
const runs = (x) => !!(x.ops && x.owner && !(x.site && x.site.kind === 'new') && !(x.cond != null && x.cond < 20));
// YPI from licences: + for the holder, − for everyone else of that type. Returns [v, note] or null.
export function licence(city, l) {
  const pt = patentOf(city, l.type); if (!pt || !runs(l)) return null;
  const s = SIZES[l.size].mult;
  if (pt.lid === l.id) { const pay = city.listings.filter((x) => x.id !== l.id && x.type === l.type && runs(x)).reduce((a, x) => a + SG.patent.pay * SIZES[x.size].mult, 0); return pay ? [r2(pay), 'Patent licences'] : null; }
  const h = city.listings.find((x) => x.id === pt.lid); if (!h || !h.owner) return null;
  return [-r2(SG.patent.pay * s), 'Patent licence'];
}

// ---------------------------------------------------------------- Viktor Hale: turnarounds
// profit of the last closed month (company accounts)
const profit = (h) => (h.b2c || 0) + (h.goods || 0) + (h.ypi || 0) + (h.tbl || 0) - (h.sup || 0) - (h.fr || 0) - (h.sal || 0) - (h.bud || 0) - (h.heads || 0) - (h.maint || 0);
export function struggling(l) { const h = l.ops && l.ops.hist && l.ops.hist[l.ops.hist.length - 1]; return (l.cond != null && l.cond < SG.viktor.below) || (!!h && profit(h) < 0); }
// he is put in charge: a struggling company gets the turnaround bonus for a year
export function onAssign(city, l, tid, ctx) {
  if (tid !== 't-viktor' || !struggling(l)) return null;
  const s = ensure(city); if (s.turn[l.id] && s.turn[l.id] > city.m) return null;
  s.turn[l.id] = city.m + SG.viktor.months;
  return `Viktor starts a turnaround: +${Math.round(SG.viktor.ypi * 100)}% YPI for a year.`;
}
export const turnaround = (city, l) => !!(city.sig && city.sig.turn && city.sig.turn[l.id] > city.m && TAL.leads(city, l, 't-viktor'));

// ---------------------------------------------------------------- every month / answers
export function monthStep(city, m, ctx) {
  const s = ensure(city);
  Object.keys(s.lock).forEach((k) => { if (s.lock[k].until <= city.g) delete s.lock[k]; });
  Object.keys(s.turn).forEach((k) => { if (s.turn[k] <= m) delete s.turn[k]; });
  if (s.pat) Object.keys(s.pat).forEach((k) => { if (s.pat[k].until <= m) delete s.pat[k]; });
  olgaMonth(city, m, ctx);
  elenaMonth(city, m, ctx);
}
export function answer(city, p, x, o, ctx) {
  const a = o.sig || {};
  if (a.k === 'pass') return ok('Prices stay with the market.');
  if (a.k === 'lock') {
    if (!TAL.has(city, p, 't-olga')) return err('Olga is no longer on your team.');
    if (!GOODS[a.g]) return err('Unknown supply.');
    const px = ctx.importPrice(a.g); ensure(city).lock[p.id] = { g: a.g, px, until: r4(city.g + SG.olga.months * MONTH), by: 't-olga' };
    return ok(`${GOODS[a.g].name} fixed at ${r2(px * 1000)} k per ${GOODS[a.g].unit} for ${SG.olga.months} months.`);
  }
  return ok('Noted.');
}

// Mei Lin: one rival move a quarter is caught before it lands (bots.js asks)
export function meiCatch(city, p) {
  if (!TAL.has(city, p, 't-mei')) return false;
  const s = ensure(city), q = Math.floor(city.m / 3), k = 'mei:' + p.id; if (s.used[k] === q) return false;
  s.used[k] = q; return true;
}
export const meiMail = (city, p, who, what) => MAIL.send(p, { g: city.g, m: city.m, from: fromT(city, 't-mei'), kind: 'good', subj: `I stopped ${who}`,
  body: `${who} was about to ${what}. I saw it coming and shut it down before it reached you. That was my one this quarter, so keep an eye out.` });
