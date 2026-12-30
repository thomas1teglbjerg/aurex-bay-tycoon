// Login and history: a small client for Supabase Auth and the tables in 20261227000000_canasta.sql.
// Everything also lives on the device, so a game never stops because the connection does.
import { CONFIG } from './config.js';

const SESSION = 'canasta-session', KEY = CONFIG.SUPABASE_ANON_KEY;
const read = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const write = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } };
export const store = { read, write };

let session = read(SESSION);
export const userId = () => session?.user.id;
export const metadata = () => session?.user.user_metadata || {};
const own = name => `canasta-${name}-${userId()}`;

class Offline extends Error {}
export const isOffline = e => e instanceof Offline;

const SAY = [
  [/already registered|already exists/i, 'Der findes allerede en bruger med den mail. Log ind i stedet.'],
  [/invalid login/i, 'Mail eller adgangskode er forkert.'],
  [/password.*(least|short|weak|characters)/i, 'Adgangskoden skal have mindst 8 tegn.'],
  [/different from the old/i, 'Vælg en anden adgangskode end den gamle.'],
  [/invalid.*email|email.*invalid|validate email/i, 'Mailadressen ser ikke rigtig ud.'],
  [/not confirmed/i, 'Åbn linket i den mail, vi har sendt, og log ind bagefter.'],
  [/rate limit|too many|security purposes/i, 'Der er prøvet for mange gange. Vent lidt, og prøv igen.']
];
const translate = m => SAY.find(([re]) => re.test(m))?.[1] || 'Noget gik galt. Prøv igen om lidt.';

async function call(path, { method = 'GET', body, token, headers = {} } = {}) {
  let r;
  try {
    r = await fetch(CONFIG.SUPABASE_URL + path, {
      method, headers: { apikey: KEY, Authorization: `Bearer ${token || KEY}`, 'Content-Type': 'application/json', ...headers },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
  } catch { throw new Offline('Der er ingen forbindelse til internettet.'); }
  const text = await r.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { /* not JSON */ }
  if (r.ok) return data;
  if (r.status >= 500) throw new Offline('Serveren svarer ikke lige nu. Prøv igen om lidt.');
  throw Object.assign(new Error(translate(data?.msg || data?.message || data?.error_description || '')), { status: r.status, code: data?.code });
}

function keep(s) {
  session = { access_token: s.access_token, refresh_token: s.refresh_token, until: Date.now() + s.expires_in * 1000, user: s.user };
  write(SESSION, session);
}

let refreshing = null;
async function token() {
  const saved = read(SESSION); // another tab may have renewed it
  if (saved && saved.user.id === userId() && saved.until > session.until) session = saved;
  if (session.until - Date.now() > 60000) return session.access_token;
  refreshing ||= call('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: session.refresh_token } })
    .then(keep).catch(e => {
      if (!isOffline(e) && e.status !== 429) { write(SESSION, null); session = null; location.reload(); }
      throw e;
    }).finally(() => { refreshing = null; });
  await refreshing;
  return session.access_token;
}
const rest = async (path, options = {}) => call(`/rest/v1/${path}`, { ...options, token: await token() });

// Adds a row. A column that the live database does not have yet (its migration is run by hand) is left out.
async function insert(path, row, prefer, newest) {
  const send = body => rest(path, { method: 'POST', body, headers: { Prefer: prefer } });
  try { await send(row); return true; } catch (e) {
    if (e.code !== 'PGRST204') throw e;
    await send({ ...row, [newest]: undefined });
    return false;
  }
}

/* ---------- login ---------- */

export async function signUp({ email, password, first, last }) {
  const s = await call('/auth/v1/signup', { method: 'POST', body: { email, password, data: { first, last } } });
  if (!s.access_token) throw new Error('Åbn linket i den mail, vi har sendt, og log ind bagefter.');
  keep(s);
}
export async function signIn({ email, password }) {
  keep(await call('/auth/v1/token?grant_type=password', { method: 'POST', body: { email, password } }));
}
export const forgot = email => call(`/auth/v1/recover?redirect_to=${encodeURIComponent(location.origin)}`, { method: 'POST', body: { email } });
export async function signOut() {
  const t = session?.access_token;
  write(SESSION, null);
  session = null;
  if (t) await call('/auth/v1/logout?scope=local', { method: 'POST', token: t }).catch(() => {});
}
// The link in a "forgot password" mail opens the page with a session after the #.
export async function fromLink() {
  const q = new URLSearchParams(location.hash.slice(1));
  if (!q.get('access_token')) return false;
  history.replaceState(null, '', location.pathname);
  const user = await call('/auth/v1/user', { token: q.get('access_token') });
  keep({ access_token: q.get('access_token'), refresh_token: q.get('refresh_token'), expires_in: +q.get('expires_in') || 3600, user });
  return q.get('type') === 'recovery';
}
export const newPassword = async password => call('/auth/v1/user', { method: 'PUT', body: { password }, token: await token() });

/* ---------- player and history ---------- */

export const cachedPlayer = () => read(own('player'));
export const cachedGames = () => read(own('games')) || [];
const waiting = () => read(own('unsent')) || [];

export const unsent = () => waiting().length > 0;

export async function createPlayer(p) {
  if (!await insert('canasta_players', p, 'return=minimal', 'rules')) write(own('rules'), p.rules); // load() passes it on
  write(own('player'), p);
  return p;
}

// Results that could not be sent are sent first, so the level from the server is the newest.
async function send() {
  while (waiting().length) {
    await insert('canasta_games?on_conflict=id', waiting()[0], 'return=minimal,resolution=ignore-duplicates', 'points');
    write(own('unsent'), waiting().slice(1));
  }
}
let sending = null;
const flush = () => (sending ||= send().finally(() => { sending = null; }));

// null: logged in, but no player yet.
export async function load() {
  await flush();
  const [player] = await rest('canasta_players?select=*');
  if (!player) return null;
  const chosen = read(own('rules')); // chosen here, but not on the server yet
  if (chosen) {
    player.rules = chosen;
    sendRules();
  }
  const games = [];
  for (;;) { // the server gives at most 1000 rows at a time
    const page = await rest(`canasta_games?select=*&order=finished_at.asc,id&limit=1000&offset=${games.length}`);
    games.push(...page);
    if (page.length < 1000) break;
  }
  write(own('player'), { ...player, current: undefined });
  write(own('games'), games);
  return player;
}

// Real players near a level, to sit at the table as computer players: [{ key, name, level }]. Never holds a game up.
export async function opponents(difficulty) {
  const slow = new Promise(done => setTimeout(() => done([]), 2000));
  return Promise.race([rest('rpc/canasta_opponents', { method: 'POST', body: { difficulty } }), slow]).catch(() => []);
}
// The standings of the league for a year or a month in it. Own results are sent first. null: not there yet (no migration).
export async function league(year, month) {
  await flush().catch(() => {});
  try {
    const rows = await rest('rpc/canasta_league', { method: 'POST', body: { in_year: year, in_month: month || null } });
    if (!month) write(own('league'), { year, rows });
    return rows;
  } catch (e) {
    if (e.code !== 'PGRST202') throw e;
    write(own('league'), null);
    return null;
  }
}
export const cachedLeague = year => { const l = read(own('league')); return l?.year === year ? l.rows : null; };

// Which rules the player's new games follow. Works offline too: it is sent later.
const sendRules = () => {
  const rules = read(own('rules'));
  return rest(`canasta_players?id=eq.${userId()}`, { method: 'PATCH', body: { rules }, headers: { Prefer: 'return=minimal' } })
    .then(() => { if (read(own('rules')) === rules) write(own('rules'), null); }).catch(() => {});
};
export function setRules(rules) {
  write(own('rules'), rules);
  write(own('player'), { ...cachedPlayer(), rules });
  sendRules();
}

export function saveResult(g) {
  write(own('games'), [...cachedGames(), g]);
  write(own('player'), { ...cachedPlayer(), level: g.level_after });
  write(own('unsent'), [...waiting(), g]);
  flush().catch(() => { /* sent the next time */ });
}
addEventListener('online', () => userId() && flush().catch(() => {}));

export const localGame = () => read(own('game'));
let later = 0, sent = Promise.resolve();
export function saveGame(g) {
  if (!userId()) return;
  write(own('game'), g);
  clearTimeout(later);
  later = setTimeout(() => {
    const id = userId();
    if (id) sent = sent.then(() => rest(`canasta_players?id=eq.${id}`, { method: 'PATCH', body: { current: g }, headers: { Prefer: 'return=minimal' } })).catch(() => {});
  }, 2000);
}
