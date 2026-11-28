// Specialist types (Earner / Balanced / Game changer) and their signatures
import './open-doors.js';
import './standing.js';
import * as E from '../supabase/functions/_shared/engine.js';
import * as SIG from '../supabase/functions/_shared/signature.js';
import { TALENT, TALENT_TYPES, SIGNATURE as SG, TYPES, GOODS, CONFIG } from '../supabase/functions/_shared/content.js';
const T = E.TAL;
const assert = (c, m) => { if (!c) { console.error('FAIL', m); process.exit(1); } console.log('ok ', m); };
let now = 1_700_000_000_000;
const city = E.createCity(now, { speed: 2016 });
E.addPlayer(city, 'u', 'Thomas Test', now); const p = city.players.u; p.cash = 900;
E.addPlayer(city, 'v', 'Mikkel Test', now); const q = city.players.v; q.cash = 300;
const A = (a, x, who = 'u') => E.apply(city, who, a, x, now);
const touch = (pl) => { pl.lastSeen = now; pl.lastM = city.m; };

// ---------------------------------------------------------------- types
assert(TALENT.every((t) => TALENT_TYPES[t.type]), 'every specialist has a type');
assert(TALENT.filter((t) => t.type === 'changer').every((t) => t.sig && T.ypiK(t.id) <= 0.3), 'game changers have a signature and little YPI');
assert(TALENT.filter((t) => t.type === 'earner').every((t) => T.ypiK(t.id) === 1.2), 'earners lead for 120% YPI');
assert(T.ypiK('t-diego') < T.ypiK('t-mei') && T.ypiK('t-mei') < T.ypiK('anika'), 'Diego < Mei < Anika in leadership YPI');
assert(T.typeOf('t-diego').pay < T.typeOf('anika').pay, 'game changers ask a lower salary factor than earners');

// helpers: free a specialist and sign them for a player
function free(tid) { const s = city.talent[tid], o = s.owner && T.who(city, s.owner); if (o) { const k = T.PERSON[tid].kind; if (o.assign && o.assign[k]) { const l = E.listing(city, o.assign[k].lid); if (l && l.ops && l.ops.depts[o.assign[k].dept]) l.ops.depts[o.assign[k].dept].head = null; delete o.assign[k]; } delete o.team[k]; o.staff = o.staff.filter((x) => x !== k); } Object.assign(s, { owner: null, leave: null, notice: null, lock: null, listed: null }); }
function sign(pl, tid) {
  const k = T.PERSON[tid].kind, cur = pl.team[k]; if (cur && cur !== tid) free(cur); if (pl.team[k] === tid) return true;
  free(tid); const r = A('hire', { tid, salary: T.ask(city, tid) * 1.1, years: 3 }, pl.id); if (!r.ok) console.log(r.msg); return r.ok;
}
const DEPT = { marco: 'ops', michael: 'finance', anika: 'rnd', sofia: 'social', robert: 'legal', emily: 'hr', carlos: 'procurement', jason: 'sales' };
function lead(pl, l, tid) { const k = T.PERSON[tid].kind, d = DEPT[k]; if (!l.ops.depts[d]) A('deptOpen', { lid: l.id, dept: d }, pl.id); const r = A('assignHead', { lid: l.id, dept: d, spec: k }, pl.id); if (!r.ok) console.log(r.msg); return r; }
const buyable = (pred) => city.listings.find((x) => !x.owner && !E.BLD.isPlot(x) && x.ops !== undefined && pred(x) && E.listingPrice(x) < 60);
function buy(pl, pred) { const l = city.listings.find((x) => !x.owner && !E.BLD.isPlot(x) && pred(x) && E.listingPrice(x) < pl.cash - 5); if (!l) return null; const r = A('buy', { lid: l.id }, pl.id); return r.ok ? l : null; }

// ---------------------------------------------------------------- leadership YPI follows the type
const tech = buy(p, (x) => TYPES[x.type].group === 'tech'); assert(tech, 'buy a tech company');
if (!tech.ops) E.OPS.ensureOps && E.OPS.ensureOps(tech);
assert(sign(p, 'anika') && lead(p, tech, 'anika').ok, 'Anika Rao (Earner) leads R&D');
const ya = E.listingYield(city, tech).notes.find((n) => /Anika leads/.test(n));
assert(sign(p, 't-diego') && lead(p, tech, 't-diego').ok, 'Diego Alvarez (Game changer) leads R&D');
const yd = E.listingYield(city, tech).notes.find((n) => /Diego leads/.test(n));
const num = (n) => Number(String(n).split('+').pop());
assert(ya && yd && num(yd) < num(ya) * 0.5, `Diego adds far less leadership YPI (${yd} vs ${ya})`);

// ---------------------------------------------------------------- Diego: patents
const rival = city.listings.filter((x) => x.type === tech.type && x.id !== tech.id);
rival.forEach((x) => { if (!x.owner) x.owner = { k: 'p', id: Object.values(city.players).find((b) => b.bot).id }; if (!x.ops) E.OPS.ensureOps && E.OPS.ensureOps(x); });
tech.ops.rp = (tech.ops.tech + 1) * 100 + 1;
SIG.patent(city, tech, tech.ops.tech + 1, { notify: () => {}, news: () => {} });
const hy = E.listingYield(city, tech);
assert(SIG.patentOf(city, tech.type) && (rival.some((x) => x.ops && x.owner) ? hy.notes.some((n) => /Patent licences/.test(n)) : true), `the patent holder collects licences (${hy.notes.filter((n) => /Patent/.test(n)).join(', ') || 'no rivals'})`);
const payer = rival.find((x) => x.ops && x.owner); if (payer) assert(E.listingYield(city, payer).notes.some((n) => /Patent licence −/.test(n)), 'a rival company of the same type pays a licence');

// ---------------------------------------------------------------- Henrik: cheaper bank loans
const r0 = E.personalParts(city, p).reduce((a, [, v]) => a + v, 0);
assert(sign(p, 't-henrik'), 'sign Henrik Vos');
assert(E.personalParts(city, p).some(([n]) => /Henrik/.test(n)) && E.personalParts(city, p).reduce((a, [, v]) => a + v, 0) === r0 - SG.henrik, 'Henrik takes 0.5 points off the bank rate');

// ---------------------------------------------------------------- Ingrid: no hostile bids
q.cash = 600; const away = buy(q, (x) => x.size === 'S'); assert(away, 'Mikkel buys a small company');
q.lastSeen = now - 1e12; q.lastM = -99; Object.values(away.ops.depts).forEach((d) => { if (d) d.workers = 0; });
const before = E.protection(city, away);
assert(sign(q, 't-ingrid') && E.protection(city, away).safe && /Ingrid/.test(E.protection(city, away).why), `Ingrid protects an away tycoon's company (was: ${before.why})`);

// ---------------------------------------------------------------- Yara: rivals pay 25% more to talk to your people
assert(sign(q, 't-yara'), 'Mikkel signs Yara Haddad');
const v0 = T.value(city, 't-ingrid');
const low = A('tOffer', { tid: 't-ingrid', fee: v0 * 1.1, salary: T.ask(city, 't-ingrid') * 1.5, years: 2 });
assert(!low.ok && /loyal/.test(low.msg), 'a fee under 125% of value is turned away: ' + low.msg);
// Noah: juniors learn twice as fast
assert(sign(q, 't-noah') && sign(q, 'mack'), 'Mikkel signs Noah Brooks and Mack Brennan');
const mk = E.listing(city, away.id); lead(q, mk, 'mack');
const xp0 = city.talent.mack.xp; E.TAL.monthStep(city, city.m + 1, { ...E._TCTX, inactive: () => false }); city.talent.mack.rating = 1;
assert(city.talent.mack.xp - xp0 === SG.noah.xp, `Mack (1★, heading a department) gains ${SG.noah.xp} XP a month with Noah on the team`);

// ---------------------------------------------------------------- Mack: own trucks faster · Sam: no damage, Bolt cheaper
const sh1 = E.LOG.truckMove(city, { g: 'steel', qty: 1, from: { k: 'l', id: away.id }, to: { k: 'l', id: away.id }, owner: 'v', by: 'v', gNow: city.g, days: 10 });
const sh2 = E.LOG.truckMove(city, { g: 'steel', qty: 1, from: { k: 'l', id: away.id }, to: { k: 'l', id: away.id }, owner: 'u', by: 'u', gNow: city.g, days: 10 });
assert(sh1.arriveG - sh1.departG < (sh2.arriveG - sh2.departG) * 0.75, 'Mack Brennan’s trucks arrive 30% sooner');
city.shipments = city.shipments.filter((s) => s !== sh1 && s !== sh2);
assert(sign(p, 't-sam'), 'sign Sam Okoye');
let dmg = 0; for (let i = 0; i < 200; i++) { const b = E.LOG.book(city, { carrier: 'harbor', g: 'steel', qty: 10, value: 1, route: 'import', from: { k: 'import', id: 'sea' }, to: { k: 'l', id: tech.id }, owner: 'u', gNow: city.g }); dmg += b.sh.dmg; city.shipments.pop(); }
const bolt = E.LOG.book(city, { carrier: 'bolt', g: 'steel', qty: 10, value: 1, route: 'import', from: { k: 'import', id: 'air' }, to: { k: 'l', id: tech.id }, owner: 'u', gNow: city.g }); city.shipments.pop();
assert(dmg === 0 && bolt.freight < E.LOG.freight('bolt', 1, 10, 'import').cost, 'Sam: nothing arrives damaged and Bolt costs less');

// ---------------------------------------------------------------- Olga: fix an import price
assert(sign(p, 't-olga'), 'sign Olga Petrova');
SIG.ensure(city); delete city.sig.used['olga:u']; delete city.sig.lock.u; touch(p);
SIG.monthStep(city, city.m, E.sx(city));
const om = (p.mail || []).find((x) => x.sig === 'olga');
assert(om && om.opts.length >= 2, 'Olga writes and offers supplies to fix');
const pick = om.opts.findIndex((o) => o.sig && o.sig.k === 'lock'), lg = om.opts[pick].sig.g;
assert(E.answerMail(city, p, om.id, pick).ok && SIG.lockOf(city, 'u', lg) != null, 'fixing a price stores it for 3 months');
const fixed = SIG.lockOf(city, 'u', lg); city.cb.px = (city.cb.px || 1) * 2;
const qt = E.OPS.quote(city, { ...tech, owner: { k: 'p', id: 'u' } }, lg, 10, 'import');
assert(Math.abs(qt.goods ?? qt.cost) > 0 && Math.abs((qt.goods ?? qt.cost) - fixed * 10) < fixed * 10 * 0.2, `after prices double, Olga's price still holds (${(qt.goods ?? qt.cost)} vs ${fixed * 10})`);
city.cb.px = city.cb.px / 2;

// ---------------------------------------------------------------- Priya: weekly tip and no price impact
assert(sign(p, 't-priya'), 'sign Priya Shah');
const id = Object.keys(city.stocks)[0], p0 = city.stocks[id].p;
p.cash += 100; A('trade', { id, qty: 50 });
assert(city.stocks[id].p === p0, 'Priya’s trades do not move the price');
const mails0 = (p.mail || []).filter((x) => x.sig === 'priya').length;
now += CONFIG.YEAR_MS / 2016 / 48 * 1.05; E.advance(city, now);
touch(p);
assert((p.mail || []).filter((x) => x.sig === 'priya').length === 1, `Priya mails one tip a week (had ${mails0})`);

// ---------------------------------------------------------------- Viktor: turnaround
const run = buy(p, (x) => x.type !== tech.type && TYPES[x.type].group !== 'tech'); assert(run, 'buy a second company');
run.cond = 45;
assert(sign(p, 't-viktor'), 'sign Viktor Hale');
const ra = lead(p, run, 't-viktor'); assert(ra.ok && /turnaround/.test(ra.msg), 'Viktor starts a turnaround at a run-down company: ' + ra.msg);
assert(E.listingYield(city, run).notes.some((n) => /turnaround/.test(n)), 'the company earns the turnaround bonus');
E.BLD.monthStep(city, city.m, E.bctx(city));
assert(run.cond > 45, `condition climbs by itself while he leads (${run.cond})`);

// ---------------------------------------------------------------- Dana: no wear
assert(sign(p, 't-dana') && lead(p, run, 't-dana').ok, 'Dana Kowalski takes over Operations');
p.lastSeen = now - 1e12; p.lastM = -99; const c0 = run.cond; E.BLD.monthStep(city, city.m, E.bctx(city)); touch(p);
assert(run.cond >= c0, 'her company does not wear down while the owner is away');

// ---------------------------------------------------------------- Clara: half damage
assert(sign(p, 't-clara') && lead(p, run, 't-clara').ok, 'Clara Novak heads Marketing');
run.ops.rep = 60; E._happening(city, run, { id: 'x', kind: 'bad', title: 'Bad', text: 'Bad', fx: { rep: -10 } });
assert(run.ops.rep === 55, `a bad happening does half the damage (rep 60 → ${run.ops.rep})`);

// ---------------------------------------------------------------- Mei: catches a rival move
assert(sign(p, 't-mei'), 'sign Mei Lin');
assert(SIG.meiCatch(city, p) && !SIG.meiCatch(city, p), 'Mei catches one move a quarter');

// ---------------------------------------------------------------- Elena: key account
assert(sign(p, 't-elena'), 'sign Elena Rossi');
const sale = city.listings.find((x) => x.owner && x.owner.id === 'u' && x.ops && E.OPS.activeClients(x.ops).length) || run;
assert(lead(p, sale, 't-elena').ok, 'Elena heads Sales');
const od = E.sx(city).keyAccount(sale);
assert(!E.OPS.activeClients(sale.ops).length || (od && od.tag === 'key' && od.status === 'new'), 'a key account order waits in the orders');

// ---------------------------------------------------------------- Jamal: prestige
const pr0 = E.LIFE.prestige(city, p).score; assert(sign(p, 't-jamal'), 'sign Jamal Reed');
assert(E.LIFE.prestige(city, p).score - pr0 === SG.jamal.pts, 'Jamal adds 15 prestige in his first year');
console.log('ALL OK');
