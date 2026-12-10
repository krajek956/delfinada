// Planer Ady — start aplikacji, routing, przypomnienia w tle.
import * as S from './store.js';
import { state } from './store.js';
import { today, relDay, addDays } from './util.js';
import { toast, closeAllSheets } from './ui.js';
import * as V from './views.js';
import { weekView, bindWeek } from './week.js';
import * as SH from './sheets.js';
import * as Y from './sync.js';
import { statusLine, notifyMe } from './account.js';

const view = document.getElementById('view');
let installEvt = null;

// ------------------------------------------------------------------ routing
function route() {
  const [name = 'dzis', a, b] = location.hash.replace(/^#/, '').split('/');
  return { name, a, b };
}

function render() {
  const { name, a, b } = route();
  const tab = name === 'klient' ? 'klienci' : name === 'ustawienia' ? 'dzis' : name === 'potwierdz' ? 'dzis' : name;
  document.querySelectorAll('.tabbar [data-tab]').forEach((x) => x.classList.toggle('on', x.dataset.tab === tab));

  document.body.classList.toggle('no-write', !S.can('write'));
  document.body.classList.toggle('no-delete', !S.can('delete'));
  let html = '', bind = () => {};
  switch (name) {
    case 'grafik':
      html = weekView(a || today());
      bind = () => bindWeek(view, a || today());
      break;
    case 'klienci':
      html = V.clientsView(a);
      bind = () => V.bindClients(view);
      break;
    case 'klient':
      html = V.clientView(a, b);
      bind = () => V.bindClient(view, a);
      break;
    case 'kasa':
      html = V.moneyView();
      bind = () => V.bindMoney(view);
      break;
    case 'ustawienia':
      html = V.settingsView();
      bind = () => V.bindSettings(view, { requestNotif, testNotif, installPrompt: () => installEvt });
      break;
    default:
      html = V.todayView();
      bind = () => V.bindToday(view);
  }
  const y = window.scrollY;
  const active = document.activeElement?.id;
  view.innerHTML = html;
  bind();
  if (active) document.getElementById(active)?.focus();
  return y;
}

let lastRoute = location.hash;
window.addEventListener('hashchange', () => {
  closeAllSheets();
  // „#potwierdz” z tablicy wyników przewija do sekcji na ekranie Dziś
  if (location.hash === '#potwierdz') {
    history.replaceState(null, '', '#dzis');
    if (lastRoute.startsWith('#dzis') || lastRoute === '') {
      document.getElementById('potwierdz')?.scrollIntoView({ behavior: 'smooth' });
      return;
    }
    render();
    document.getElementById('potwierdz')?.scrollIntoView();
    lastRoute = '#dzis';
    return;
  }
  const sameView = lastRoute.split('/')[0] === location.hash.split('/')[0] && location.hash.startsWith('#klient/');
  lastRoute = location.hash;
  const y = window.scrollY;
  render();
  window.scrollTo(0, sameView ? y : 0);
});

// przerysuj po każdej zmianie danych, zachowując pozycję
S.subscribe(() => {
  const y = window.scrollY;
  render();
  window.scrollTo(0, y);
  updateBadges();
});
window.addEventListener('rerender', () => {
  const y = window.scrollY;
  render();
  window.scrollTo(0, y);
});

// akcje globalne (FAB, przyciski w nagłówkach)
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (el) {
    const act = el.dataset.act;
    if (act === 'new-lesson') return SH.newLessonSheet({ date: route().name === 'grafik' && route().a && route().a > today() ? route().a : today() });
    if (act === 'new-client') return SH.clientFormSheet();
  }
  const ls = e.target.closest('[data-lesson]');
  if (ls && !e.target.closest('.sheet')) return SH.lessonSheet(ls.dataset.lesson);
});

// ------------------------------------------------------------------ przypomnienia
const NOTIFIED_KEY = 'planerAdy.notified';
function notifiedSet() {
  try {
    return new Set(JSON.parse(localStorage.getItem(NOTIFIED_KEY) || '[]'));
  } catch {
    return new Set();
  }
}
async function showNotification(title, body, tag, force = false) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  if (!force && !notifyMe()) return; // np. pomocnik — przypomnienia o telefonach dostaje tylko Ada
  const opts = { body, tag, icon: 'icons/icon-192.png', badge: 'icons/badge-96.png', data: { url: './#dzis' }, requireInteraction: false };
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) return reg.showNotification(title, opts);
    new Notification(title, opts);
  } catch (e) {
    /* np. brak wsparcia — trudno */
  }
}

function tick() {
  // dopilnuj, by grafik miał wygenerowane zajęcia na najbliższe dni
  if (S.materialize(today(), addDays(today(), 14))) render();
  const due = S.dueReminders();
  const seen = notifiedSet();
  for (const { lesson: l, h } of due) {
    const key = `${l.id}|${l.date}|${l.time}|${h}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const c = S.client(l.clientId);
    showNotification(`☎ Zadzwoń: ${c?.name || 'klient'}`, `Zajęcia ${relDay(l.date)} o ${l.time} — potwierdź (${h} h przed).`, key);
  }
  localStorage.setItem(NOTIFIED_KEY, JSON.stringify([...seen].slice(-300)));
  updateBadges();
}

function updateBadges() {
  const n = S.dueReminders().length + S.toSettle().length;
  const b = document.getElementById('badge-dzis');
  b.hidden = !n;
  b.textContent = n;
  const d = S.debtors().length;
  const k = document.getElementById('badge-kasa');
  k.hidden = !d;
  k.textContent = d;
  try {
    if (n) navigator.setAppBadge?.(n);
    else navigator.clearAppBadge?.();
  } catch {}
}

async function requestNotif() {
  if (!('Notification' in window)) return toast('Ta przeglądarka nie obsługuje powiadomień');
  const p = await Notification.requestPermission();
  if (p === 'granted') {
    toast('Powiadomienia włączone ✓');
    tick();
  } else toast('Powiadomienia zablokowane — włącz je w ustawieniach telefonu');
  render();
}
function testNotif() {
  showNotification('☎ Tak wygląda przypomnienie', 'Zadzwoń do klienta i potwierdź jutrzejsze zajęcia.', 'test', true);
}

// ------------------------------------------------------------------ PWA
if ('serviceWorker' in navigator) {
  window.addEventListener('load', async () => {
    try {
      const reg = await navigator.serviceWorker.register('sw.js', { scope: './' });
      reg.addEventListener('updatefound', () => {
        const nw = reg.installing;
        nw?.addEventListener('statechange', () => {
          if (nw.state === 'installed' && navigator.serviceWorker.controller) {
            toast('Dostępna nowa wersja planera', { action: () => nw.postMessage('SKIP_WAITING'), actionLabel: 'Odśwież', ms: 15000 });
          }
        });
      });
      // okresowa synchronizacja w tle (Chrome/Android po instalacji) — budzi SW, by sprawdzić przypomnienia
      if ('periodicSync' in reg) {
        try {
          const st = await navigator.permissions.query({ name: 'periodic-background-sync' });
          if (st.state === 'granted') await reg.periodicSync.register('przypomnienia', { minInterval: 60 * 60 * 1000 });
        } catch {}
      }
    } catch {}
    let refreshing = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (refreshing) return;
      refreshing = true;
      location.reload();
    });
  });
}
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installEvt = e;
  if (route().name === 'ustawienia') render();
});

// dane w przeglądarce traktuj jako trwałe (mniejsze ryzyko wyczyszczenia)
navigator.storage?.persist?.().catch(() => {});

// Kopia przypomnień dla service workera (powiadomienia przy obudzeniu w tle)
function syncRemindersToSW() {
  const upcoming = state.lessons
    .filter((l) => l.status === 'plan' && S.lessonStart(l) > Date.now() && S.lessonStart(l) - Date.now() < 3 * 864e5)
    .map((l) => ({ id: l.id, date: l.date, time: l.time, name: S.client(l.clientId)?.name || '', start: S.lessonStart(l).getTime(), done: l.remind || {} }));
  caches
    ?.open('planer-ady-data')
    .then((c) => c.put('reminders.json', new Response(JSON.stringify({ hours: state.settings.remind, upcoming }), { headers: { 'Content-Type': 'application/json' } })))
    .catch(() => {});
}
S.subscribe(syncRemindersToSW);

// ------------------------------------------------------------------ synchronizacja
// brak uprawnień (np. pomocnik próbuje usunąć) → komunikat zamiast błędu
window.addEventListener('error', (e) => {
  if (e.error?.name === 'NoPermission') {
    e.preventDefault();
    toast(e.error.message);
  }
});
window.addEventListener('unhandledrejection', (e) => {
  if (e.reason?.name === 'NoPermission') {
    e.preventDefault();
    toast(e.reason.message);
  }
});
Y.onStatus((st) => {
  const pill = document.getElementById('sync-pill');
  if (pill) pill.textContent = statusLine(st);
  const box = document.getElementById('acc-status');
  if (box) {
    box.className = st.state === 'error' ? 'warnbox' : 'okbox';
    box.textContent = statusLine(st) + (st.error ? ' — ' + st.error : '');
  }
});
window.addEventListener('planer:sync-denied', () => toast('Część zmian wymaga uprawnień Ady — przywrócono wersję z chmury'));
window.addEventListener('planer:sync-removed', () => {
  toast('Dostęp do planera w chmurze został odebrany');
  render();
});
Y.init();

// ------------------------------------------------------------------ start
render();
tick();
syncRemindersToSW();
setInterval(tick, 60 * 1000);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    tick();
    render();
  }
});
