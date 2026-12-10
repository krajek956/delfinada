// Planer Ady — dane i logika domenowa.
// Wszystko trzymane lokalnie na urządzeniu (localStorage) + kopia zapasowa do pliku.

import { uid, ymd, today, at, addDays, isoWeekday, toMin, fromMin, weekStart } from './util.js';

const KEY = 'planerAdy.v1';

/** Kolory czepków — każdy klient dostaje swój. */
export const CAPS = [
  { id: 'pomarancz', hex: '#f0641e', ink: '#fff' },
  { id: 'turkus', hex: '#0e8f9f', ink: '#fff' },
  { id: 'cytryna', hex: '#f2c230', ink: '#1b2a2e' },
  { id: 'malina', hex: '#d6336c', ink: '#fff' },
  { id: 'granat', hex: '#1f3f8f', ink: '#fff' },
  { id: 'limonka', hex: '#7cbf3a', ink: '#1b2a2e' },
  { id: 'fiolet', hex: '#7b4fc9', ink: '#fff' },
  { id: 'koral', hex: '#ff8a7a', ink: '#1b2a2e' },
  { id: 'butelka', hex: '#1d6b4f', ink: '#fff' },
  { id: 'grafit', hex: '#3c4a52', ink: '#fff' },
  { id: 'blekit', hex: '#5ab4e5', ink: '#1b2a2e' },
  { id: 'brzoskwinia', hex: '#f6a96b', ink: '#1b2a2e' },
];
export const cap = (id) => CAPS.find((c) => c.id === id) || CAPS[0];

export const STATUS = {
  plan: { label: 'Zaplanowana', short: 'plan' },
  ok: { label: 'Potwierdzona', short: 'potw.' },
  done: { label: 'Odbyta', short: 'odbyta' },
  absent: { label: 'Nieobecność', short: 'nieob.' },
  cancel: { label: 'Odwołana', short: 'odw.' },
};

export const SKILLS = [
  'Oswojenie z wodą',
  'Wydech do wody',
  'Leżenie na plecach',
  'Leżenie na brzuchu',
  'Poślizg',
  'Nogi do kraula',
  'Kraul',
  'Oddech w kraulu',
  'Grzbiet',
  'Żabka',
  'Delfin',
  'Skoki do wody',
  'Nawroty',
  'Pływanie pod wodą',
];
export const SKILL_LEVELS = ['—', 'poznaje', 'z pomocą', 'opanowane'];

export const PAY_METHODS = ['gotówka', 'przelew', 'BLIK'];

function defaults() {
  return {
    v: 1,
    settings: {
      name: 'Ada',
      workStart: '06:00',
      workEnd: '21:30',
      workDays: [1, 2, 3, 4, 5, 6],
      dur: 45,
      price: 160,
      gap: 0,
      locations: ['Basen'],
      remind: [24, 12],
      chargeAbsent: true,
      packageSize: 10,
      smsTemplate:
        'Dzień dobry! Przypominam o zajęciach pływania {kiedy} o {godzina} ({miejsce}). Proszę o potwierdzenie 🙂 Ada',
    },
    clients: [],
    series: [],
    lessons: [],
    packages: [],
    payments: [],
    meta: { createdAt: Date.now(), lastBackup: null },
  };
}

// ---------------------------------------------------------------- uprawnienia
// Bez konta (tylko ten telefon) = pełny dostęp. Z synchronizacją rola przychodzi z serwera.
let role = 'wlasciciel';
export const getRole = () => role;
export const setRole = (r) => (role = r || 'wlasciciel');
const RIGHTS = {
  wlasciciel: { write: true, delete: true, settings: true },
  pomocnik: { write: true, delete: false, settings: false },
  podglad: { write: false, delete: false, settings: false },
};
export const can = (what) => !!RIGHTS[role]?.[what];
// kto wprowadza zmiany (przy synchronizacji: początek e-maila) — widać to przy wpłatach i notatkach
let author = null;
export const setAuthor = (a) => (author = a || null);
const by = () => (author ? { by: author } : {});
export class NoPermission extends Error {
  constructor(what) {
    super(what === 'delete' ? 'Usuwać może tylko Ada (właścicielka planera).' : what === 'settings' ? 'Ustawienia zmienia tylko Ada.' : 'Masz dostęp tylko do podglądu.');
    this.name = 'NoPermission';
  }
}
export function guard(what = 'write') {
  if (!can(what)) throw new NoPermission(what);
}

// ---------------------------------------------------------------- stan
export let state = load();
const listeners = new Set();
let undoStack = [];

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaults();
    const d = JSON.parse(raw);
    const base = defaults();
    const out = { ...base, ...d, settings: { ...base.settings, ...d.settings }, meta: { ...base.meta, ...d.meta } };
    migrateHours(out.settings);
    return out;
  } catch (e) {
    console.error('Nie udało się wczytać danych', e);
    return defaults();
  }
}

/** Jednorazowo: stare domyślne godziny 07:00–21:00 → 06:00–21:30.
 *  Tylko tam, gdzie wolno zmieniać ustawienia (u pomocnika przyjdą z synchronizacji). */
function migrateHours(st) {
  const FLAG = 'planerAdy.mig.hours630';
  if (localStorage.getItem(FLAG)) return;
  let syncRole = null;
  try { syncRole = JSON.parse(localStorage.getItem('planerAdy.sync') || 'null')?.role || null; } catch {}
  if (syncRole && syncRole !== 'wlasciciel') return;
  if (st.workStart === '07:00' && st.workEnd === '21:00') {
    st.workStart = '06:00';
    st.workEnd = '21:30';
    localStorage.setItem(KEY, JSON.stringify({ ...JSON.parse(localStorage.getItem(KEY)), settings: st }));
  }
  localStorage.setItem(FLAG, '1');
}

export function save() {
  localStorage.setItem(KEY, JSON.stringify(state));
  listeners.forEach((fn) => fn());
}
export const subscribe = (fn) => (listeners.add(fn), () => listeners.delete(fn));

/** Zapamiętaj stan przed zmianą, by dało się „Cofnij”. */
export function checkpoint(what = 'write') {
  guard(what);
  undoStack.push(JSON.stringify(state));
  if (undoStack.length > 20) undoStack.shift();
}
export function undo() {
  guard('write');
  const prev = undoStack.pop();
  if (!prev) return false;
  state = JSON.parse(prev);
  save();
  return true;
}

export function replaceAll(data, { fromSync = false } = {}) {
  if (!fromSync) guard('delete');
  const base = defaults();
  state = { ...base, ...data, settings: { ...base.settings, ...data.settings }, meta: { ...base.meta, ...data.meta } };
  undoStack = [];
  save();
}
export function wipe({ fromSync = false } = {}) {
  if (!fromSync) guard('delete');
  state = defaults();
  undoStack = [];
  save();
}

// ---------------------------------------------------------------- ustawienia
export function updateSettings(patch) {
  guard('settings');
  Object.assign(state.settings, patch);
  save();
}

// ---------------------------------------------------------------- rekordy do synchronizacji
const ARR = { client: 'clients', series: 'series', lesson: 'lessons', package: 'packages', payment: 'payments' };

/** Wszystkie rekordy podlegające synchronizacji: id → { kind, data }. */
export function records() {
  const out = new Map();
  for (const [kind, arr] of Object.entries(ARR)) {
    for (const x of state[arr]) {
      if (kind === 'lesson' && x.auto) continue; // lekcje ze stałych terminów generuje każde urządzenie samo
      out.set(x.id, { kind, data: x });
    }
  }
  out.set('settings', { kind: 'settings', data: state.settings });
  return out;
}

/** Zastosuj zmiany z serwera (bez cofania i bez ponownego wysyłania). */
export function applyRemote(rows) {
  let changed = false;
  for (const r of rows) {
    if (r.kind === 'settings') {
      if (!r.deleted) state.settings = { ...defaults().settings, ...r.data };
      changed = true;
      continue;
    }
    const arr = ARR[r.kind];
    if (!arr) continue;
    const i = state[arr].findIndex((x) => x.id === r.id);
    if (r.deleted) {
      if (i >= 0) state[arr].splice(i, 1);
    } else if (i >= 0) state[arr][i] = r.data;
    else state[arr].push(r.data);
    changed = true;
  }
  if (changed) {
    pruneAuto();
    undoStack = [];
    save();
  }
  return changed;
}

// ---------------------------------------------------------------- klienci
export const client = (id) => state.clients.find((c) => c.id === id);
export const activeClients = () => state.clients.filter((c) => c.status !== 'archiwum');

export function nextCap() {
  const used = new Map();
  state.clients.filter((c) => c.status !== 'archiwum').forEach((c) => used.set(c.cap, (used.get(c.cap) || 0) + 1));
  let best = CAPS[0].id, min = Infinity;
  for (const c of CAPS) {
    const n = used.get(c.id) || 0;
    if (n < min) (min = n), (best = c.id);
  }
  return best;
}

export function saveClient(data) {
  checkpoint();
  if (data.id) {
    Object.assign(client(data.id), data);
  } else {
    data = {
      id: uid(),
      status: 'aktywny',
      cap: nextCap(),
      skills: {},
      createdAt: Date.now(),
      ...by(),
      ...data,
    };
    state.clients.push(data);
  }
  save();
  return data;
}

export function deleteClient(id) {
  checkpoint('delete');
  state.clients = state.clients.filter((c) => c.id !== id);
  state.series = state.series.filter((s) => s.clientId !== id);
  state.lessons = state.lessons.filter((l) => l.clientId !== id);
  state.packages = state.packages.filter((p) => p.clientId !== id);
  state.payments = state.payments.filter((p) => p.clientId !== id);
  save();
}

export function setSkill(clientId, skill, level) {
  guard('write');
  const c = client(clientId);
  c.skills = c.skills || {};
  c.skills[skill] = level;
  save();
}

// ---------------------------------------------------------------- stałe terminy (serie)
export const seriesOf = (clientId) => state.series.filter((s) => s.clientId === clientId);

export function addSeries({ clientId, weekday, time, dur, loc, startDate, price }) {
  checkpoint();
  const s = { id: uid(), clientId, weekday: +weekday, time, dur: +dur, loc, startDate: startDate || today(), endDate: null, skip: {} };
  if (price !== undefined && price !== '') s.price = +price;
  state.series.push(s);
  materialize(s.startDate, addDays(s.startDate, 21));
  save();
  return s;
}

/** Zakończ stały termin: usuwa przyszłe, niepotwierdzone wystąpienia. */
export function endSeries(id, fromDate = today()) {
  checkpoint('delete');
  const s = state.series.find((x) => x.id === id);
  if (!s) return;
  s.endDate = addDays(fromDate, -1);
  state.lessons = state.lessons.filter(
    (l) => !(l.seriesId === id && l.date >= fromDate && (l.status === 'plan' || l.status === 'ok'))
  );
  save();
}

/** Twórz konkretne lekcje ze stałych terminów w podanym zakresie dat. */
export function materialize(from, to) {
  let changed = false;
  const have = new Set(state.lessons.filter((l) => l.seriesId).map((l) => l.seriesId + '|' + l.origDate));
  for (const s of state.series) {
    const c = client(s.clientId);
    if (!c || c.status === 'archiwum') continue;
    let d = from < s.startDate ? s.startDate : from;
    while (d <= to) {
      if (s.endDate && d > s.endDate) break;
      if (isoWeekday(d) === s.weekday && !s.skip?.[d] && !have.has(s.id + '|' + d)) {
        // stały identyfikator: każde urządzenie wygeneruje tę samą lekcję (bez dubli po synchronizacji)
        state.lessons.push(newLesson({ id: `${s.id}_${d}`, auto: true, clientId: s.clientId, date: d, time: s.time, dur: s.dur, loc: s.loc, seriesId: s.id, origDate: d, ...(s.price !== undefined ? { price: s.price } : {}) }));
        changed = true;
      }
      d = addDays(d, 1);
    }
  }
  if (pruneAuto()) changed = true;
  if (changed) localStorage.setItem(KEY, JSON.stringify(state));
  return changed;
}

/** Usuń niezmienione (auto) lekcje, których stały termin już ich nie przewiduje. */
export function pruneAuto() {
  const byId = new Map(state.series.map((s) => [s.id, s]));
  const before = state.lessons.length;
  state.lessons = state.lessons.filter((l) => {
    if (!l.auto) return true;
    const s = byId.get(l.seriesId);
    if (!s) return false;
    if (s.skip?.[l.origDate]) return false;
    if (s.endDate && l.origDate > s.endDate) return false;
    if (l.origDate < s.startDate) return false;
    return true;
  });
  return state.lessons.length !== before;
}

/** Lekcja zmieniona ręcznie przestaje być „auto” i od teraz jest synchronizowana. */
const touch = (l) => l && delete l.auto;

// ---------------------------------------------------------------- lekcje
function newLesson(p) {
  const c = client(p.clientId);
  return {
    id: uid(),
    status: 'plan',
    price: c?.price ?? state.settings.price,
    note: null,
    remind: {},
    notified: {},
    packageId: null,
    seriesId: null,
    origDate: null,
    loc: state.settings.locations[0] || '',
    ...p,
  };
}

export const lesson = (id) => state.lessons.find((l) => l.id === id);
export const lessonStart = (l) => at(l.date, l.time);
export const lessonEnd = (l) => new Date(at(l.date, l.time).getTime() + l.dur * 60000);
export const isLive = (l) => l.status !== 'cancel';

export function lessonsBetween(from, to) {
  return state.lessons
    .filter((l) => l.date >= from && l.date <= to)
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
}
export function lessonsOf(clientId) {
  return state.lessons
    .filter((l) => l.clientId === clientId)
    .sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));
}
export function nextLessonOf(clientId) {
  const now = Date.now();
  return state.lessons
    .filter((l) => l.clientId === clientId && isLive(l) && l.status !== 'done' && l.status !== 'absent' && lessonEnd(l) > now)
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))[0];
}
/** Ostatnia notatka z treningu (do pokazania przed kolejnymi zajęciami). */
export function lastNoteOf(clientId, beforeDate = '9999') {
  return lessonsOf(clientId).find((l) => l.note && (l.date + l.time) < beforeDate && (l.note.improve || l.note.done || l.note.progress));
}

export function addLesson(p) {
  checkpoint();
  const l = newLesson({ ...by(), ...p });
  state.lessons.push(l);
  save();
  return l;
}

/** Konflikty z innymi zajęciami (z uwzględnieniem przerwy). */
export function conflicts(date, time, dur, ignoreId) {
  const s = toMin(time), e = s + +dur, g = +state.settings.gap || 0;
  return state.lessons.filter((l) => {
    if (l.id === ignoreId || l.date !== date || !isLive(l)) return false;
    const ls = toMin(l.time), le = ls + l.dur;
    return s < le + g && ls < e + g;
  });
}

export function moveLesson(id, date, time, { wholeSeries = false } = {}) {
  checkpoint(wholeSeries ? 'delete' : 'write');
  const l = lesson(id);
  if (!l) return;
  if (wholeSeries && l.seriesId) {
    const old = state.series.find((s) => s.id === l.seriesId);
    const from = l.date;
    // zamknij stary stały termin i otwórz nowy od nowej daty
    old.endDate = addDays(from, -1);
    state.lessons = state.lessons.filter(
      (x) => !(x.seriesId === old.id && x.id !== l.id && x.date >= from && (x.status === 'plan' || x.status === 'ok'))
    );
    const ns = { id: uid(), clientId: old.clientId, weekday: isoWeekday(date), time, dur: l.dur, loc: l.loc, startDate: date, endDate: null, skip: {}, ...(old.price !== undefined ? { price: old.price } : {}) };
    state.series.push(ns);
    Object.assign(l, { date, time, seriesId: ns.id, origDate: date });
    materialize(date, addDays(date, 28));
  } else {
    Object.assign(l, { date, time });
  }
  touch(l);
  // przesunięta lekcja → przypomnienia od nowa
  l.remind = {};
  l.notified = {};
  if (l.status === 'ok') l.status = 'plan';
  save();
}

export function updateLesson(id, patch) {
  checkpoint();
  touch(lesson(id));
  Object.assign(lesson(id), patch);
  save();
}

export function deleteLesson(id) {
  checkpoint('delete');
  const l = lesson(id);
  if (!l) return;
  if (l.seriesId) {
    const s = state.series.find((x) => x.id === l.seriesId);
    if (s) (s.skip = s.skip || {})[l.origDate] = true;
  }
  unlinkPackage(l);
  state.lessons = state.lessons.filter((x) => x.id !== id);
  save();
}

/** Zmiana statusu z automatycznym odhaczaniem pakietu. */
export function setStatus(id, status) {
  checkpoint();
  const l = lesson(id);
  touch(l);
  l.status = status;
  if (status === 'ok') l.confirmedAt = Date.now();
  const counts = status === 'done' || (status === 'absent' && state.settings.chargeAbsent);
  if (counts && !l.packageId) {
    const p = activePackage(l.clientId);
    if (p) {
      p.uses.push({ id: uid(), date: l.date, lessonId: l.id });
      l.packageId = p.id;
    }
  } else if (!counts) {
    unlinkPackage(l);
  }
  save();
}

function unlinkPackage(l) {
  if (!l.packageId) return;
  const p = state.packages.find((x) => x.id === l.packageId);
  if (p) p.uses = p.uses.filter((u) => u.lessonId !== l.id);
  l.packageId = null;
}

export function saveNote(id, note) {
  checkpoint();
  const l = lesson(id);
  touch(l);
  l.note = { ...note, at: Date.now(), ...by() };
  save();
}

// ---------------------------------------------------------------- przypomnienia
/**
 * Lekcje, przy których Ada powinna zadzwonić i potwierdzić.
 * Przypomnienie jest „aktywne”, gdy minął próg (24 h / 12 h przed), lekcja nie jest
 * potwierdzona i Ada nie odłożyła tego progu.
 */
export function dueReminders(now = Date.now()) {
  const hours = [...state.settings.remind].map(Number).sort((a, b) => a - b); // [12, 24]
  const out = [];
  for (const l of state.lessons) {
    if (l.status !== 'plan') continue;
    const start = lessonStart(l).getTime();
    if (start <= now) continue;
    // najbliższy (najmniejszy) próg, który już minął
    const h = hours.find((x) => now >= start - x * 36e5);
    if (h === undefined) continue;
    if (l.remind?.[h] || snoozed().has(snoozeKey(l, h))) continue;
    out.push({ lesson: l, h });
  }
  return out.sort((a, b) => lessonStart(a.lesson) - lessonStart(b.lesson));
}
/** Odłóż przypomnienie do następnego progu (np. „nie odbiera”) — tylko na tym urządzeniu. */
const SNOOZE_KEY = 'planerAdy.snooze';
const snoozeKey = (l, h) => `${l.id}|${l.date}|${l.time}|${h}`;
let snoozeCache = null;
function snoozed() {
  if (!snoozeCache) {
    try {
      snoozeCache = new Set(JSON.parse(localStorage.getItem(SNOOZE_KEY) || '[]'));
    } catch {
      snoozeCache = new Set();
    }
  }
  return snoozeCache;
}
export function snoozeReminder(id, h) {
  const set = snoozed();
  set.add(snoozeKey(lesson(id), h));
  localStorage.setItem(SNOOZE_KEY, JSON.stringify([...set].slice(-400)));
  listeners.forEach((fn) => fn());
}

/** Zajęcia, które już minęły, a nie mają statusu końcowego. */
export function toSettle(now = Date.now()) {
  return state.lessons
    .filter((l) => (l.status === 'plan' || l.status === 'ok') && lessonEnd(l).getTime() < now)
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
}

export function missingNotes(days = 14) {
  const from = addDays(today(), -days);
  return state.lessons.filter((l) => l.status === 'done' && !l.note && l.date >= from);
}

// ---------------------------------------------------------------- pakiety
export const packagesOf = (clientId) =>
  state.packages.filter((p) => p.clientId === clientId).sort((a, b) => b.boughtAt.localeCompare(a.boughtAt));

export function activePackage(clientId) {
  return state.packages
    .filter((p) => p.clientId === clientId && p.uses.length < p.size)
    .sort((a, b) => a.boughtAt.localeCompare(b.boughtAt))[0];
}
export const remaining = (p) => p.size - p.uses.length;

export function addPackage({ clientId, size, price, boughtAt, paid }) {
  checkpoint();
  const p = { id: uid(), clientId, size: +size, price: +price, boughtAt: boughtAt || today(), uses: [], ...by() };
  state.packages.push(p);
  if (paid) {
    state.payments.push({ id: uid(), clientId, date: p.boughtAt, amount: +price, method: paid, note: `Pakiet ${size} lekcji`, packageId: p.id, ...by() });
  }
  save();
  return p;
}
export function punch(packageId, date = today()) {
  checkpoint();
  const p = state.packages.find((x) => x.id === packageId);
  if (p.uses.length < p.size) p.uses.push({ id: uid(), date, lessonId: null });
  save();
}
export function unpunch(packageId, useId) {
  checkpoint();
  const p = state.packages.find((x) => x.id === packageId);
  const u = p.uses.find((x) => x.id === useId);
  if (u?.lessonId) {
    const l = lesson(u.lessonId);
    if (l) (touch(l), (l.packageId = null));
  }
  p.uses = p.uses.filter((x) => x.id !== useId);
  save();
}
export function deletePackage(id) {
  checkpoint('delete');
  state.lessons.forEach((l) => l.packageId === id && (touch(l), (l.packageId = null)));
  state.packages = state.packages.filter((p) => p.id !== id);
  state.payments.forEach((p) => p.packageId === id && (p.packageId = null));
  save();
}

// ---------------------------------------------------------------- płatności
export const paymentsOf = (clientId) =>
  state.payments.filter((p) => p.clientId === clientId).sort((a, b) => b.date.localeCompare(a.date));

export function addPayment(p) {
  checkpoint();
  const x = { id: uid(), date: today(), method: 'gotówka', note: '', packageId: null, ...by(), ...p, amount: +p.amount };
  state.payments.push(x);
  save();
  return x;
}
export function deletePayment(id) {
  checkpoint('delete');
  state.payments = state.payments.filter((p) => p.id !== id);
  save();
}

const isCharged = (l) => l.status === 'done' || (l.status === 'absent' && state.settings.chargeAbsent);

/** Wszystkie należności klienta: pojedyncze lekcje poza pakietem + pakiety. */
export function chargesOf(clientId) {
  const out = [];
  for (const l of state.lessons) {
    if (l.clientId === clientId && isCharged(l) && !l.packageId) {
      out.push({ date: l.date, amount: +l.price || 0, label: `Lekcja ${l.time}${l.status === 'absent' ? ' (nieobecność)' : ''}`, lessonId: l.id });
    }
  }
  for (const p of state.packages) {
    if (p.clientId === clientId) out.push({ date: p.boughtAt, amount: p.price, label: `Pakiet ${p.size} lekcji`, packageId: p.id });
  }
  return out.sort((a, b) => b.date.localeCompare(a.date));
}
export function balanceOf(clientId) {
  const paid = state.payments.filter((p) => p.clientId === clientId).reduce((s, p) => s + p.amount, 0);
  const due = chargesOf(clientId).reduce((s, c) => s + c.amount, 0);
  return paid - due; // < 0 → klient jest winien
}

export function monthStats(ym) {
  const inMonth = (d) => d.startsWith(ym);
  const received = state.payments.filter((p) => inMonth(p.date)).reduce((s, p) => s + p.amount, 0);
  let value = 0, count = 0, cancelled = 0;
  for (const l of state.lessons) {
    if (!inMonth(l.date)) continue;
    if (l.status === 'cancel') cancelled++;
    if (isCharged(l)) {
      count++;
      if (l.packageId) {
        const p = state.packages.find((x) => x.id === l.packageId);
        value += p ? p.price / p.size : 0;
      } else value += +l.price || 0;
    }
  }
  return { received, value, count, cancelled };
}

export function debtors() {
  return activeClients()
    .map((c) => ({ c, bal: balanceOf(c.id) }))
    .filter((x) => x.bal < 0)
    .sort((a, b) => a.bal - b.bal);
}

export function packagesEnding() {
  return activeClients()
    .map((c) => ({ c, p: activePackage(c.id) }))
    .filter((x) => x.p && remaining(x.p) <= 2)
    .concat(
      // klienci, którzy mieli pakiet, a teraz nie mają żadnego aktywnego
      activeClients()
        .filter((c) => !activePackage(c.id) && state.packages.some((p) => p.clientId === c.id) && nextLessonOf(c.id))
        .map((c) => ({ c, p: null }))
    );
}

// ---------------------------------------------------------------- wolne okna
/** Wolne okna w danym dniu (w godzinach pracy), co najmniej `minDur` minut. */
export function freeWindows(date, minDur = state.settings.dur) {
  const st = state.settings;
  if (!st.workDays.includes(isoWeekday(date))) return [];
  const ws = toMin(st.workStart), we = toMin(st.workEnd), g = +st.gap || 0;
  const busy = state.lessons
    .filter((l) => l.date === date && isLive(l))
    .map((l) => [toMin(l.time) - g, toMin(l.time) + l.dur + g])
    .sort((a, b) => a[0] - b[0]);
  const out = [];
  let cur = ws;
  // nie proponuj czasu, który już minął
  if (date === today()) {
    const n = new Date();
    cur = Math.max(cur, Math.ceil((n.getHours() * 60 + n.getMinutes()) / 15) * 15);
  }
  if (date < today()) return [];
  for (const [s, e] of busy) {
    if (s - cur >= minDur) out.push([cur, Math.min(s, we)]);
    cur = Math.max(cur, e);
    if (cur >= we) break;
  }
  if (we - cur >= minDur) out.push([cur, we]);
  return out.filter(([s, e]) => e - s >= minDur).map(([s, e]) => ({ date, from: fromMin(s), to: fromMin(e), min: e - s }));
}
export function freeInWeek(ws, minDur) {
  const out = [];
  for (let i = 0; i < 7; i++) out.push(...freeWindows(addDays(ws, i), minDur));
  return out;
}

// ---------------------------------------------------------------- kopia zapasowa
export function exportJSON() {
  state.meta.lastBackup = Date.now();
  save();
  return JSON.stringify({ app: 'planer-ady', exportedAt: new Date().toISOString(), ...state }, null, 2);
}
export function importJSON(text) {
  const d = JSON.parse(text);
  if (!d || !Array.isArray(d.clients) || !Array.isArray(d.lessons)) throw new Error('To nie jest plik kopii Planera Ady.');
  delete d.app;
  delete d.exportedAt;
  replaceAll(d);
}

// ---------------------------------------------------------------- dane przykładowe
export function loadDemo() {
  const t = today();
  const ws = weekStart(t);
  const mk = (name, extra) => saveClient({ name, phone: '600 100 ' + String(200 + state.clients.length).padStart(3, '0'), kind: 'dziecko', price: 160, dur: 45, ...extra });
  const zosia = mk('Zosia Kowalska', { guardian: 'Anna (mama)', birthYear: 2017, goal: 'Kraul 25 m bez zatrzymania' });
  const kuba = mk('Kuba Nowak', { guardian: 'Piotr (tata)', birthYear: 2015, goal: 'Nawroty i skok startowy' });
  const marta = mk('Marta Wiśniewska', { kind: 'dorosly', goal: 'Przełamać lęk przed głęboką wodą' });
  const leon = mk('Leon Zieliński', { guardian: 'Kasia (mama)', birthYear: 2019, goal: 'Samodzielne leżenie na wodzie' });
  const ola = mk('Ola Lewandowska', { kind: 'dorosly', price: 150, goal: 'Technika żabki' });
  mk('Tomek Wójcik', { status: 'oczekujacy', notes: 'Szuka terminu: wt/czw po 16:00', kind: 'dorosly' });

  const sAdd = (c, wd, time) => addSeries({ clientId: c.id, weekday: wd, time, dur: c.dur, loc: 'Basen', startDate: addDays(ws, -14) });
  sAdd(zosia, 2, '16:00');
  sAdd(zosia, 4, '16:00');
  sAdd(kuba, 2, '17:00');
  sAdd(marta, 3, '18:30');
  sAdd(leon, 1, '15:30');
  sAdd(leon, 5, '15:30');
  sAdd(ola, 6, '10:00');
  materialize(addDays(ws, -14), addDays(ws, 21));

  addPackage({ clientId: zosia.id, size: 10, price: 1450, boughtAt: addDays(ws, -14), paid: 'przelew' });
  addPackage({ clientId: leon.id, size: 10, price: 1450, boughtAt: addDays(ws, -14), paid: 'gotówka' });

  // poprzednie tygodnie: odbyte z notatkami
  const notes = [
    { done: 'Rozgrzewka, nogi do kraula z deską 4×25 m, poślizgi.', progress: 'Dużo lepsza praca nóg, mniej rozchlapuje.', improve: 'Oddech na bok — podnosi głowę do przodu.' },
    { done: 'Kraul z oddechem co 3 ruchy, nawroty.', progress: 'Pierwszy raz 25 m bez zatrzymania!', improve: 'Łokieć wysoko przy przenoszeniu ręki.' },
    { done: 'Oswajanie z głęboką wodą, leżenie na plecach.', progress: 'Spokojniejsza, sama puściła brzeg.', improve: 'Rozluźnić szyję, głowa w wodzie.' },
  ];
  let i = 0;
  for (const l of state.lessons.filter((l) => l.date < t).sort((a, b) => a.date.localeCompare(b.date))) {
    setStatus(l.id, 'done');
    saveNote(l.id, notes[i++ % notes.length]);
  }
  addPayment({ clientId: kuba.id, amount: 160, method: 'BLIK', date: addDays(ws, -7) });
  addPayment({ clientId: marta.id, amount: 320, method: 'gotówka', date: addDays(ws, -7) });
  zosia.skills = { 'Oswojenie z wodą': 3, 'Wydech do wody': 3, 'Poślizg': 3, 'Nogi do kraula': 2, 'Kraul': 2, 'Oddech w kraulu': 1 };
  leon.skills = { 'Oswojenie z wodą': 2, 'Wydech do wody': 1 };
  undoStack = [];
  save();
}
