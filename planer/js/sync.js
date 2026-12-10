// Synchronizacja planera z chmurą (Supabase).
//
// Zasada: dane zawsze najpierw zapisują się w telefonie (działa offline),
// a w tle wysyłane są do chmury i pobierane zmiany z innych urządzeń.
//  • snap   — skrót (hash) każdego rekordu w wersji ostatnio zgodnej z serwerem;
//             rekord różny od snap = lokalna zmiana czekająca na wysłanie.
//  • pull   — pobiera zmiany od ostatniej synchronizacji (+ na żywo przez Realtime).
//  • flush  — wysyła lokalne zmiany; usunięcia jako deleted = true.
// Konflikt: lokalna, jeszcze niewysłana zmiana wygrywa; potem wygrywa ostatni zapis.
import * as S from './store.js';
import { supabaseBackend } from './backend.js';

const K = { info: 'planerAdy.sync', snap: 'planerAdy.snap' };
const backend = () => window.__PLANER_BACKEND__ || supabaseBackend;

const load = (k, d) => {
  try {
    return JSON.parse(localStorage.getItem(k)) ?? d;
  } catch {
    return d;
  }
};
let info = load(K.info, null); // { userId, email, workspaceId, role, lastPull, ready }
let snap = load(K.snap, {});
const saveInfo = () => (info ? localStorage.setItem(K.info, JSON.stringify(info)) : localStorage.removeItem(K.info));
const saveSnap = () => localStorage.setItem(K.snap, JSON.stringify(snap));

let status = { state: info?.ready ? 'idle' : 'local', pending: 0, live: false, error: '', at: null };
const statusListeners = new Set();
export const onStatus = (fn) => (statusListeners.add(fn), () => statusListeners.delete(fn));
function setStatus(patch) {
  status = { ...status, ...patch };
  statusListeners.forEach((fn) => fn(status));
}
export const getStatus = () => status;
export const getInfo = () => info;
export const isLinked = () => !!info?.ready;

// ---------------------------------------------------------------- hash (kolejność kluczy bez znaczenia)
function canon(v) {
  if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
  if (v && typeof v === 'object') {
    return '{' + Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}';
  }
  return JSON.stringify(v ?? null);
}
export function hashOf(data) {
  const s = canon(data);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36) + s.length.toString(36);
}

// „2026-12-10T10:00:00.123456+00:00” → ms (Safari nie lubi mikrosekund)
function parseTs(s) {
  return new Date(String(s).replace(' ', 'T').replace(/(\.\d{3})\d+/, '$1').replace(/([+-]\d{2})$/, '$1:00')).getTime();
}

// ---------------------------------------------------------------- zmiany oczekujące
function pendingOps() {
  const recs = S.records();
  const ups = [], dels = [];
  for (const [id, r] of recs) {
    const h = hashOf(r.data);
    if (snap[id] !== h) ups.push({ id, kind: r.kind, data: r.data, h });
  }
  for (const id of Object.keys(snap)) if (!recs.has(id)) dels.push(id);
  return { ups, dels };
}
function refreshPending() {
  if (!info?.ready) return;
  const { ups, dels } = pendingOps();
  setStatus({ pending: ups.length + dels.length });
}

// ---------------------------------------------------------------- pobieranie
function applyRows(rows, { force = false } = {}) {
  if (!rows?.length) return;
  const recs = S.records();
  const apply = [];
  for (const r of rows) {
    const remoteH = r.deleted ? undefined : hashOf(r.data);
    const local = recs.get(r.id);
    const localH = local ? hashOf(local.data) : undefined;
    const pending = localH !== snap[r.id];
    if (localH === remoteH) {
      // to samo co na serwerze — tylko zapamiętaj zgodność
      if (remoteH === undefined) delete snap[r.id];
      else snap[r.id] = remoteH;
      continue;
    }
    if (pending && !force) continue; // lokalna zmiana czeka na wysłanie — ona wygra
    if (remoteH === undefined) delete snap[r.id];
    else snap[r.id] = remoteH;
    apply.push(r);
  }
  saveSnap();
  if (apply.length) S.applyRemote(apply);
}

let pulling = null;
async function pull({ full = false } = {}) {
  if (!info?.workspaceId) return;
  if (pulling) return pulling;
  pulling = (async () => {
    const last = info.lastPull ? parseTs(info.lastPull) : NaN;
    const since = !full && !isNaN(last) ? new Date(last - 30000).toISOString() : null;
    let offset = 0, max = info.lastPull;
    for (;;) {
      const rows = await backend().pull(info.workspaceId, since, offset, 1000);
      applyRows(rows);
      for (const r of rows) if (!max || parseTs(r.updated_at) > parseTs(max)) max = r.updated_at;
      if (rows.length < 1000) break;
      offset += 1000;
    }
    info.lastPull = max;
    saveInfo();
  })();
  try {
    await pulling;
  } finally {
    pulling = null;
  }
}

// ---------------------------------------------------------------- wysyłanie
let flushing = null, again = false;
async function flush() {
  if (!info?.ready || !S.can('write')) return;
  if (flushing) {
    again = true;
    return flushing;
  }
  flushing = (async () => {
    do {
      again = false;
      const { ups, dels } = pendingOps();
      const role = S.getRole();
      // czego ta rola nie może wysłać — przywróć wersję z serwera
      const restore = [];
      const okUps = ups.filter((u) => (u.kind === 'settings' && role !== 'wlasciciel' ? (restore.push(u.id), false) : true));
      const okDels = role === 'wlasciciel' ? dels : (restore.push(...dels), []);
      for (let i = 0; i < okUps.length; i += 200) {
        const part = okUps.slice(i, i + 200);
        const rows = part.map((u) => ({ workspace_id: info.workspaceId, id: u.id, kind: u.kind, data: u.data, deleted: false }));
        try {
          await backend().upsert(rows);
          part.forEach((u) => (snap[u.id] = u.h));
        } catch (e) {
          if (!e.permission) throw e;
          // znajdź odrzucone rekordy pojedynczo
          for (const u of part) {
            try {
              await backend().upsert([{ workspace_id: info.workspaceId, id: u.id, kind: u.kind, data: u.data, deleted: false }]);
              snap[u.id] = u.h;
            } catch (e2) {
              if (!e2.permission) throw e2;
              restore.push(u.id);
            }
          }
        }
        saveSnap();
      }
      for (let i = 0; i < okDels.length; i += 200) {
        const part = okDels.slice(i, i + 200);
        await backend().softDelete(info.workspaceId, part);
        part.forEach((id) => delete snap[id]);
        saveSnap();
      }
      if (restore.length) {
        const rows = await backend().pullIds(info.workspaceId, restore);
        const found = new Set(rows.map((r) => r.id));
        // rekord, którego nie ma na serwerze, a nie wolno go wysłać → usuń lokalnie
        const missing = restore.filter((id) => !found.has(id)).map((id) => ({ id, kind: S.records().get(id)?.kind, deleted: true }));
        applyRows([...rows, ...missing.filter((m) => m.kind)], { force: true });
        window.dispatchEvent(new CustomEvent('planer:sync-denied', { detail: restore.length }));
      }
    } while (again);
  })();
  try {
    await flushing;
  } finally {
    flushing = null;
  }
}

// ---------------------------------------------------------------- cykl synchronizacji
let timer = null, pollTimer = null, unsub = null, backoff = 2000;
async function syncNow({ full = false } = {}) {
  if (!info?.ready) return;
  if (!navigator.onLine) return setStatus({ state: 'offline' });
  setStatus({ state: 'syncing' });
  try {
    await checkMembership();
    if (!info?.ready) return;
    await flush();
    await pull({ full });
    await flush();
    backoff = 2000;
    setStatus({ state: 'ok', error: '', at: Date.now() });
  } catch (e) {
    console.warn('Synchronizacja:', e);
    setStatus({ state: e.offline ? 'offline' : 'error', error: e.message });
    clearTimeout(timer);
    timer = setTimeout(() => syncNow(), (backoff = Math.min(backoff * 2, 120000)));
  } finally {
    refreshPending();
  }
}
function schedule(ms = 800) {
  clearTimeout(timer);
  timer = setTimeout(() => syncNow(), ms);
}

let lastMemberCheck = 0;
async function checkMembership(force = false) {
  if (!force && Date.now() - lastMemberCheck < 5 * 60 * 1000) return;
  lastMemberCheck = Date.now();
  const user = await backend().session();
  if (!user) {
    setStatus({ state: 'error', error: 'Sesja wygasła — zaloguj się ponownie.' });
    throw Object.assign(new Error('Sesja wygasła — zaloguj się ponownie.'), { auth: true });
  }
  const mine = await backend().memberships(user.id);
  const m = mine.find((x) => x.workspace_id === info.workspaceId);
  if (!m) {
    // dostęp odebrany
    const wasOwner = info.role === 'wlasciciel';
    stop();
    info = null;
    saveInfo();
    snap = {};
    saveSnap();
    S.setRole('wlasciciel');
    if (!wasOwner) S.wipe({ fromSync: true });
    setStatus({ state: 'local', pending: 0 });
    window.dispatchEvent(new CustomEvent('planer:sync-removed'));
    return;
  }
  if (m.rola !== info.role) {
    info.role = m.rola;
    saveInfo();
    S.setRole(m.rola);
    S.save();
  }
}

function start() {
  stop();
  S.setRole(info.role);
  unsub = backend().subscribe(
    info.workspaceId,
    (row) => {
      applyRows([row]);
      refreshPending();
    },
    (live) => setStatus({ live })
  );
  clearInterval(pollTimer);
  pollTimer = setInterval(() => syncNow(), status.live ? 60000 : 20000);
  syncNow();
}
function stop() {
  unsub?.();
  unsub = null;
  clearInterval(pollTimer);
  clearTimeout(timer);
}

// ---------------------------------------------------------------- konto i planer
export async function currentUser() {
  return backend().session();
}
export const signIn = (e, p) => backend().signIn(e.trim(), p);
export const signUp = (e, p) => backend().signUp(e.trim(), p);
export const resetPassword = (e) => backend().resetPassword(e.trim());

/** Po zalogowaniu: czy ta osoba ma już planer? */
export async function membership(user) {
  const mine = await backend().memberships(user.id);
  return mine[0] || null;
}

/** Ada: utwórz planer w chmurze i wyślij dane z tego telefonu. */
export async function createAndUpload(user, name) {
  const ws = await backend().createWorkspace(name);
  info = { userId: user.id, email: user.email, workspaceId: ws, role: 'wlasciciel', lastPull: null, ready: false };
  snap = {};
  saveSnap();
  saveInfo();
  S.setRole('wlasciciel');
  // jeśli w chmurze coś już jest (np. drugi telefon Ady) — najpierw pobierz
  await pull({ full: true });
  info.ready = true;
  saveInfo();
  setAuthor(user);
  start();
}

/** Połącz z istniejącym planerem: dane na tym urządzeniu zostaną zastąpione danymi z chmury. */
export async function linkExisting(user, m) {
  info = { userId: user.id, email: user.email, workspaceId: m.workspace_id, role: m.rola, lastPull: null, ready: false };
  saveInfo();
  snap = {};
  saveSnap();
  S.setRole(m.rola);
  S.wipe({ fromSync: true });
  await pull({ full: true });
  info.ready = true;
  saveInfo();
  setAuthor(user);
  start();
}

export async function joinWithCode(user, code) {
  const r = await backend().join(code);
  await linkExisting(user, { workspace_id: r.workspace_id, rola: r.rola });
  return r;
}

export async function signOut({ wipe = true } = {}) {
  await flush().catch(() => {});
  stop();
  await backend().signOut();
  info = null;
  saveInfo();
  snap = {};
  saveSnap();
  S.setRole('wlasciciel');
  S.setAuthor(null);
  if (wipe) S.wipe({ fromSync: true });
  setStatus({ state: 'local', pending: 0, live: false });
}

export const members = () => backend().members(info.workspaceId);
export const invites = () => backend().invites(info.workspaceId);
export const invite = (rola) => backend().invite(info.workspaceId, rola);
export const cancelInvite = (code) => backend().cancelInvite(code);
export const removeMember = (userId) => backend().removeMember(info.workspaceId, userId);

function setAuthor(user) {
  S.setAuthor(user?.email ? user.email.split('@')[0] : null);
}

// ---------------------------------------------------------------- start
export function init() {
  if (info?.ready) {
    S.setRole(info.role);
    setAuthor({ email: info.email });
    start();
  }
  S.subscribe(() => {
    if (!info?.ready) return;
    refreshPending();
    schedule(status.pending ? 700 : 2000);
  });
  window.addEventListener('online', () => syncNow());
  window.addEventListener('offline', () => setStatus({ state: 'offline' }));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      lastMemberCheck = 0;
      syncNow();
    } else flush().catch(() => {});
  });
}

// do testów
export const _debug = { pendingOps, applyRows, pull, flush, syncNow, get snap() { return snap; } };
