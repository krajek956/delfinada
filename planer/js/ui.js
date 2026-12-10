// Elementy interfejsu: ikony, arkusz (bottom sheet), toast, czepek.
import { esc, initials } from './util.js';
import { cap, undo } from './store.js';

const P = {
  phone: '<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z"/>',
  sms: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  wa: '<path d="M3 21l1.6-4.8A8.5 8.5 0 1 1 8 19.5z"/><path d="M9 9.5c0 3 2.5 5.5 5.5 5.5l1.2-1.4-2-1-1 .8a4 4 0 0 1-2.1-2.1l.8-1-1-2z"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  left: '<path d="m15 18-6-6 6-6"/>',
  right: '<path d="m9 18 6-6-6-6"/>',
  chev: '<path d="m9 18 6-6-6-6"/>',
  back: '<path d="M19 12H5M12 19l-7-7 7-7"/>',
  cog: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  cal: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/>',
  wallet: '<path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/>',
  ticket: '<path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2z"/><path d="M13 5v2M13 17v2M13 11v2"/>',
  note: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  move: '<path d="M5 9l-3 3 3 3M9 5l3-3 3 3M15 19l-3 3-3-3M19 9l3 3-3 3M2 12h20M12 2v20"/>',
  trash: '<path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
  wave: '<path d="M2 12c2 0 2-2 4-2s2 2 4 2 2-2 4-2 2 2 4 2 2-2 4-2"/><path d="M2 18c2 0 2-2 4-2s2 2 4 2 2-2 4-2 2 2 4 2 2-2 4-2"/>',
  alert: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>',
  save: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/>',
  repeat: '<path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14M7 22l-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  drop: '<path d="M12 2.7s6 6.4 6 11.3a6 6 0 0 1-12 0c0-4.9 6-11.3 6-11.3z"/>',
  eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
};
export const ico = (n, cls = '') =>
  `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[n] || ''}</svg>`;

export function capEl(c, size = '') {
  if (!c) return `<span class="cap ${size}" style="--c:#ccc">?</span>`;
  const k = cap(c.cap);
  return `<span class="cap ${size}" style="--c:${k.hex};--ci:${k.ink}" aria-hidden="true">${esc(initials(c.name))}</span>`;
}
export const capStyle = (c) => {
  const k = cap(c?.cap);
  return `--c:${k.hex};--ci:${k.ink}`;
};

// ---------------------------------------------------------------- toast
export function toast(msg, { undoable = false, action, actionLabel, ms = 4200 } = {}) {
  const root = document.getElementById('toast-root');
  const t = document.createElement('div');
  t.className = 'toast';
  t.innerHTML = `<div class="grow">${esc(msg)}</div>${undoable ? '<button data-u>Cofnij</button>' : ''}${action ? `<button data-a>${esc(actionLabel)}</button>` : ''}`;
  root.appendChild(t);
  const kill = () => t.remove();
  t.querySelector('[data-u]')?.addEventListener('click', () => {
    undo();
    kill();
  });
  t.querySelector('[data-a]')?.addEventListener('click', () => {
    action();
    kill();
  });
  setTimeout(kill, ms);
}

// ---------------------------------------------------------------- arkusz
let sheetStack = [];
/**
 * Otwiera arkusz. `render()` zwraca HTML treści; `bind(el, close)` podpina zdarzenia.
 * Zwraca funkcję do ponownego renderowania.
 */
export function sheet({ title, render, bind, onClose }) {
  const root = document.getElementById('sheet-root');
  const back = document.createElement('div');
  back.className = 'sheet-back';
  const el = document.createElement('div');
  el.className = 'sheet';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  root.append(back, el);
  const close = () => {
    back.remove();
    el.remove();
    sheetStack = sheetStack.filter((x) => x !== close);
    onClose?.();
  };
  const draw = () => {
    const t = typeof title === 'function' ? title() : title;
    el.innerHTML = `<div class="grab"><div class="rope thin"></div><div class="spread"><h2>${t}</h2><button class="iconbtn light" data-close aria-label="Zamknij">${ico('x')}</button></div></div><div class="body">${render()}</div>`;
    el.querySelector('[data-close]').onclick = close;
    bind?.(el, close, draw);
  };
  back.onclick = close;
  sheetStack.push(close);
  draw();
  setTimeout(() => el.querySelector('input[autofocus],textarea[autofocus]')?.focus(), 250);
  return { close, draw, el };
}
export const closeAllSheets = () => [...sheetStack].forEach((c) => c());
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && sheetStack.length) sheetStack[sheetStack.length - 1]();
});

export function confirmSheet(title, text, okLabel = 'Tak', danger = false) {
  return new Promise((resolve) => {
    let done = false;
    const s = sheet({
      title,
      render: () => `<p style="margin:0">${text}</p><div class="btns end"><button class="btn" data-no>Anuluj</button><button class="btn ${danger ? 'primary' : 'dark'}" data-yes>${esc(okLabel)}</button></div>`,
      bind: (el, close) => {
        el.querySelector('[data-no]').onclick = close;
        el.querySelector('[data-yes]').onclick = () => {
          done = true;
          resolve(true);
          close();
        };
      },
      onClose: () => !done && resolve(false),
    });
    return s;
  });
}

/** Odczyt formularza do obiektu. */
export function formData(form) {
  const o = {};
  for (const [k, v] of new FormData(form)) {
    if (k in o) o[k] = [].concat(o[k], v);
    else o[k] = v;
  }
  return o;
}
