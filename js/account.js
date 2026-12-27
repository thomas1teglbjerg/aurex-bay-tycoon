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
  throw Object.assign(new Error(translate(data?.msg || data?.message || data?.error_description || '')), { status: r.status });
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
  await rest('canasta_players', { method: 'POST', body: p, headers: { Prefer: 'return=minimal' } });
  write(own('player'), p);
  return p;
}

// Results that could not be sent are sent first, so the level from the server is the newest.
async function send() {
  while (waiting().length) {
    await rest('canasta_games?on_conflict=id', { method: 'POST', body: waiting()[0], headers: { Prefer: 'return=minimal,resolution=ignore-duplicates' } });
    write(own('unsent'), waiting().slice(1));
  }
}
let sending = null;
const flush = () => (sending ||= send().finally(() => { sending = null; }));

// null: logged in, but no player yet.
export async function load() {
  await flush();
  const [player] = await rest('canasta_players?select=first_name,last_name,experience,start_level,level,current');
  if (!player) return null;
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
