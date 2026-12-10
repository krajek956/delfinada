// Grafik tygodniowy: dni jak tory basenu, wolne okna jak woda, kafelki-czepki do przeciągania.
import * as S from './store.js';
import { state } from './store.js';
import { esc, today, addDays, weekStart, parseDate, toMin, fromMin, DAYS_SHORT, MONTHS, pad, firstName, isoWeekday, relDay } from './util.js';
import { ico, capStyle, toast } from './ui.js';
import * as SH from './sheets.js';

let showFree = localStorage.getItem('planerAdy.showFree') !== '0';
let keepScroll = null;

function isoWeekNo(dateStr) {
  const d = parseDate(dateStr);
  d.setDate(d.getDate() + 3 - ((d.getDay() + 6) % 7));
  const w1 = new Date(d.getFullYear(), 0, 4);
  return 1 + Math.round(((d - w1) / 864e5 - 3 + ((w1.getDay() + 6) % 7)) / 7);
}

function hourRange(days) {
  const st = state.settings;
  let a = toMin(st.workStart), b = toMin(st.workEnd);
  for (const l of S.lessonsBetween(days[0], days[6])) {
    a = Math.min(a, toMin(l.time));
    b = Math.max(b, toMin(l.time) + l.dur);
  }
  return [Math.floor(a / 60), Math.min(24, Math.ceil(b / 60))];
}

/** Rozkład nachodzących na siebie kafelków obok siebie. */
function layout(lessons) {
  const out = new Map();
  const items = lessons.map((l) => ({ l, s: toMin(l.time), e: toMin(l.time) + l.dur })).sort((a, b) => a.s - b.s);
  let cluster = [], end = -1;
  const flush = () => {
    const cols = [];
    for (const it of cluster) {
      let i = cols.findIndex((ce) => ce <= it.s);
      if (i < 0) (i = cols.length), cols.push(0);
      cols[i] = it.e;
      it.col = i;
    }
    cluster.forEach((it) => out.set(it.l.id, { col: it.col, n: cols.length }));
    cluster = [];
  };
  for (const it of items) {
    if (it.s >= end && cluster.length) flush();
    cluster.push(it);
    end = Math.max(end, it.e);
  }
  if (cluster.length) flush();
  return out;
}

export function weekView(ws = weekStart(today())) {
  ws = weekStart(ws);
  S.materialize(ws, addDays(ws, 6));
  const t = today();
  const days = Array.from({ length: 7 }, (_, i) => addDays(ws, i));
  const [h0, h1] = hourRange(days);
  const st = state.settings;
  const due = new Set(S.dueReminders().map((r) => r.lesson.id));
  const a = parseDate(ws), b = parseDate(days[6]);
  const range = a.getMonth() === b.getMonth() ? `${a.getDate()}–${b.getDate()} ${MONTHS[b.getMonth()]}` : `${a.getDate()} ${MONTHS[a.getMonth()].slice(0, 3)} – ${b.getDate()} ${MONTHS[b.getMonth()].slice(0, 3)}`;
  const top = (min) => `calc(var(--hour) * ${(min - h0 * 60) / 60})`;
  const hgt = (min) => `calc(var(--hour) * ${min / 60})`;
  const free = S.freeInWeek(ws, Math.min(30, st.dur));
  const freeMin = free.reduce((s, w) => s + w.min, 0);
  const total = S.lessonsBetween(ws, days[6]).filter(S.isLive).length;

  const cols = days
    .map((d) => {
      const wd = isoWeekday(d);
      const working = st.workDays.includes(wd);
      const ls = S.lessonsBetween(d, d);
      const lay = layout(ls.filter(S.isLive));
      const lines = [];
      for (let h = h0; h < h1; h++) {
        lines.push(`<div class="hl" style="top:${top(h * 60)}"></div><div class="hl half" style="top:${top(h * 60 + 30)}"></div>`);
      }
      // zacienienie poza godzinami pracy
      const ws0 = toMin(st.workStart), we0 = toMin(st.workEnd);
      const closed = working
        ? `${ws0 > h0 * 60 ? `<div class="closed" style="top:0;height:${hgt(ws0 - h0 * 60)}"></div>` : ''}${we0 < h1 * 60 ? `<div class="closed" style="top:${top(we0)};bottom:0"></div>` : ''}`
        : `<div class="closed" style="top:0;bottom:0"></div>`;
      const freeBlocks = S.freeWindows(d, Math.min(30, st.dur))
        .map((w) => {
          const s = toMin(w.from), e = toMin(w.to);
          const len = e - s;
          const lbl = len >= 60 ? `${Math.floor(len / 60)}${len % 60 ? ',' + Math.round((len % 60) / 6) : ''} h` : `${len}′`;
          return `<div class="free ${len < 60 ? 'short' : ''}" data-free="${d}|${w.from}" style="top:${top(s)};height:${hgt(len)}">${len >= 45 ? `<b>+</b>${lbl}` : '+'}</div>`;
        })
        .join('');
      const tiles = ls
        .map((l) => {
          const c = S.client(l.clientId);
          const p = lay.get(l.id) || { col: 0, n: 1 };
          const s = toMin(l.time);
          const icon = l.status === 'ok' ? ico('check') : l.status === 'done' ? ico('check') : due.has(l.id) ? ico('phone') : '';
          const w = `left:calc(${(p.col / p.n) * 100}% + 2px);width:calc(${100 / p.n}% - 4px);right:auto;`;
          return `<div class="tile s-${l.status} ${due.has(l.id) ? 'call' : ''}" data-id="${l.id}" style="${capStyle(c)};top:${top(s)};height:${hgt(Math.max(l.dur, 25))};${w}" role="button" tabindex="0" aria-label="${esc(c?.name)} ${l.time}">
            ${icon ? `<span class="st">${icon}</span>` : ''}
            <div class="tt">${l.time}</div>
            <div class="nm">${esc(firstName(c?.name) || '?')}</div>
          </div>`;
        })
        .join('');
      let now = '';
      if (d === t) {
        const n = new Date();
        const m = n.getHours() * 60 + n.getMinutes();
        if (m >= h0 * 60 && m <= h1 * 60) now = `<div class="now-line" style="top:${top(m)}"></div>`;
      }
      return `<div class="wk-col ${d === t ? 'today' : ''}" data-date="${d}">${lines.join('')}${closed}${freeBlocks}${tiles}${now}</div>`;
    })
    .join('');

  const hours = [];
  for (let h = h0 + 1; h < h1; h++) hours.push(`<span style="top:${top(h * 60)}">${h}:00</span>`);

  return `
  <div class="wk-head">
    <div class="grow">
      <div class="range">Tydzień ${isoWeekNo(ws)} · ${total} ${total === 1 ? 'lekcja' : total % 10 >= 2 && total % 10 <= 4 && (total % 100 < 12 || total % 100 > 14) ? 'lekcje' : 'lekcji'}</div>
      <h1>${range}</h1>
    </div>
    <a class="iconbtn light" href="#grafik/${addDays(ws, -7)}" aria-label="Poprzedni tydzień">${ico('left')}</a>
    <a class="iconbtn light" href="#grafik/${addDays(ws, 7)}" aria-label="Następny tydzień">${ico('right')}</a>
  </div>
  <div class="wk-tools">
    ${ws !== weekStart(t) ? `<a class="btn sm dark" href="#grafik">Dziś</a>` : ''}
    <button class="btn sm primary" data-need="write" data-act="new-lesson">${ico('plus')}Zajęcia</button>
    <button class="btn sm water" data-act="find-slot">${ico('search')}Wolne: ${freeMin >= 60 ? Math.round(freeMin / 60) + ' h' : freeMin + ' min'}</button>
    <button class="btn sm" data-act="toggle-free">${ico('drop')}${showFree ? 'Ukryj wolne' : 'Pokaż wolne'}</button>
    <button class="btn sm" data-act="ics-week">${ico('cal')}Do kalendarza</button>
  </div>
  <div class="week ${showFree ? '' : 'hide-free'}" id="week">
    <div class="wk-days">
      <div></div>
      ${days
        .map((d) => {
          const n = S.lessonsBetween(d, d).filter(S.isLive).length;
          const off = !st.workDays.includes(isoWeekday(d));
          return `<div class="${d === t ? 'on' : ''} ${off ? 'off' : ''}"><div class="dn">${DAYS_SHORT[parseDate(d).getDay()]}</div><div class="dd">${parseDate(d).getDate()}</div><div class="load">${'<i></i>'.repeat(Math.min(n, 6))}</div></div>`;
        })
        .join('')}
    </div>
    <div class="wk-scroll" id="wk-scroll">
      <div class="wk-body" style="height:calc(var(--hour) * ${h1 - h0})" data-h0="${h0}" data-h1="${h1}">
        <div class="wk-hours">${hours.join('')}</div>
        ${cols}
      </div>
    </div>
  </div>
  <div class="legend">
    <span><i style="background:var(--water-l);border-style:dashed"></i>wolne okno — dotknij, by dodać</span>
    <span><i style="background:var(--orange)"></i>przytrzymaj kafelek, by przenieść</span>
    <span><i style="background:var(--sun)"></i>☎ czas potwierdzić</span>
  </div>
  <div style="height:90px"></div>`;
}

export function bindWeek(root, ws) {
  ws = weekStart(ws || today());
  const scroller = root.querySelector('#wk-scroll');
  const body = root.querySelector('.wk-body');
  const week = root.querySelector('#week');
  const h0 = +body.dataset.h0;
  const hourPx = () => parseFloat(getComputedStyle(week).getPropertyValue('--hour')) || 52;

  // przewiń do sensownej godziny
  if (keepScroll && keepScroll.ws === ws) scroller.scrollTop = keepScroll.top;
  else {
    const n = new Date();
    const target = ws === weekStart(today()) ? Math.max(n.getHours() - 1, h0) : toMin(state.settings.workStart) / 60;
    scroller.scrollTop = (target - h0) * hourPx();
  }
  scroller.addEventListener('scroll', () => (keepScroll = { ws, top: scroller.scrollTop }), { passive: true });

  root.querySelector('[data-act="find-slot"]').onclick = () => SH.findSlotSheet(ws);
  root.querySelector('[data-act="toggle-free"]').onclick = () => {
    showFree = !showFree;
    localStorage.setItem('planerAdy.showFree', showFree ? '1' : '0');
    window.dispatchEvent(new Event('rerender'));
  };
  root.querySelector('[data-act="ics-week"]').onclick = () => SH.exportICS(S.lessonsBetween(ws < today() ? today() : ws, addDays(ws, 6)), `grafik-tydzien-${ws}.ics`);

  // kliknięcie w wolne okno / pustą przestrzeń
  body.addEventListener('click', (e) => {
    if (dragJustEnded) return;
    const tile = e.target.closest('.tile');
    if (tile) return SH.lessonSheet(tile.dataset.id);
    if (!S.can('write')) return;
    const fr = e.target.closest('.free');
    if (fr) {
      const [d, t] = fr.dataset.free.split('|');
      return SH.newLessonSheet({ date: d, time: t });
    }
    const col = e.target.closest('.wk-col');
    if (col) {
      const r = body.getBoundingClientRect();
      const min = Math.floor((((e.clientY - r.top) / hourPx()) * 60 + h0 * 60) / 15) * 15;
      SH.newLessonSheet({ date: col.dataset.date, time: fromMin(Math.max(0, Math.min(min, 23 * 60 + 45))) });
    }
  });
  body.addEventListener('keydown', (e) => {
    const tile = e.target.closest('.tile');
    if (tile && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      SH.lessonSheet(tile.dataset.id);
    }
  });

  setupDrag({ body, scroller, h0, hourPx, ws });
}

// ------------------------------------------------------------------ przeciąganie
let dragJustEnded = false;

function setupDrag({ body, scroller, h0, hourPx, ws }) {
  let drag = null; // { id, tile, ghost, offY, mark, target }
  let pressTimer = null;
  let startPt = null;

  const cols = () => [...body.querySelectorAll('.wk-col')];

  function begin(tile, x, y) {
    const l = S.lesson(tile.dataset.id);
    if (!l) return;
    const r = tile.getBoundingClientRect();
    const ghost = tile.cloneNode(true);
    ghost.classList.add('ghost');
    ghost.classList.remove('call');
    Object.assign(ghost.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px', right: 'auto' });
    document.body.appendChild(ghost);
    tile.classList.add('lift');
    const mark = document.createElement('div');
    mark.className = 'drop-mark';
    mark.style.height = `calc(var(--hour) * ${l.dur / 60})`;
    drag = { id: l.id, l, tile, ghost, offX: x - r.left, offY: y - r.top, mark, target: null };
    document.body.classList.add('dragging');
    navigator.vibrate?.(12);
    move(x, y);
  }

  function move(x, y) {
    if (!drag) return;
    drag.ghost.style.left = x - drag.offX + 'px';
    drag.ghost.style.top = y - drag.offY + 'px';
    // automatyczne przewijanie przy krawędzi
    const sr = scroller.getBoundingClientRect();
    if (y < sr.top + 40) scroller.scrollTop -= 12;
    else if (y > sr.bottom - 40) scroller.scrollTop += 12;
    const br = body.getBoundingClientRect();
    const col = cols().find((c) => {
      const r = c.getBoundingClientRect();
      return x >= r.left && x < r.right;
    });
    if (!col) {
      drag.mark.remove();
      drag.target = null;
      return;
    }
    let min = (((y - drag.offY - br.top) / hourPx()) * 60) + h0 * 60;
    min = Math.round(min / 15) * 15;
    min = Math.max(0, Math.min(min, 24 * 60 - drag.l.dur));
    const time = fromMin(min);
    const date = col.dataset.date;
    const bad = S.conflicts(date, time, drag.l.dur, drag.id).length > 0;
    drag.target = { date, time };
    drag.mark.className = 'drop-mark' + (bad ? ' bad' : '');
    drag.mark.style.top = `calc(var(--hour) * ${(min - h0 * 60) / 60})`;
    drag.mark.textContent = time;
    if (drag.mark.parentNode !== col) col.appendChild(drag.mark);
  }

  function end(cancel = false) {
    if (!drag) return;
    const { id, l, ghost, tile, mark, target } = drag;
    ghost.remove();
    mark.remove();
    tile.classList.remove('lift');
    document.body.classList.remove('dragging');
    drag = null;
    dragJustEnded = true;
    setTimeout(() => (dragJustEnded = false), 350);
    if (cancel || !target || (target.date === l.date && target.time === l.time)) return;
    if (l.seriesId) SH.dropChoiceSheet(id, target.date, target.time);
    else {
      S.moveLesson(id, target.date, target.time);
      toast(`Przeniesiono na ${relDay(target.date)} ${target.time}`, { undoable: true });
    }
  }

  // --- dotyk: przytrzymaj ~0,35 s, potem przeciągnij
  body.addEventListener(
    'touchstart',
    (e) => {
      const tile = e.target.closest('.tile');
      if (!tile || e.touches.length > 1) return;
      const t = e.touches[0];
      startPt = { x: t.clientX, y: t.clientY };
      clearTimeout(pressTimer);
      pressTimer = setTimeout(() => begin(tile, startPt.x, startPt.y), 350);
    },
    { passive: true }
  );
  body.addEventListener(
    'touchmove',
    (e) => {
      const t = e.touches[0];
      if (drag) {
        e.preventDefault();
        move(t.clientX, t.clientY);
      } else if (pressTimer && startPt && Math.hypot(t.clientX - startPt.x, t.clientY - startPt.y) > 8) {
        clearTimeout(pressTimer);
        pressTimer = null;
      }
    },
    { passive: false }
  );
  body.addEventListener('touchend', (e) => {
    clearTimeout(pressTimer);
    pressTimer = null;
    if (drag) {
      e.preventDefault();
      end();
    }
  });
  body.addEventListener('touchcancel', () => {
    clearTimeout(pressTimer);
    end(true);
  });
  body.addEventListener('contextmenu', (e) => e.target.closest('.tile') && e.preventDefault());

  // --- mysz: przeciągnij po przesunięciu o kilka pikseli
  body.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    const tile = e.target.closest('.tile');
    if (!tile) return;
    const sx = e.clientX, sy = e.clientY;
    const mm = (ev) => {
      if (!drag && Math.hypot(ev.clientX - sx, ev.clientY - sy) > 5) begin(tile, sx, sy);
      if (drag) move(ev.clientX, ev.clientY);
    };
    const up = () => {
      window.removeEventListener('pointermove', mm);
      window.removeEventListener('pointerup', up);
      end();
    };
    window.addEventListener('pointermove', mm);
    window.addEventListener('pointerup', up);
  });
  window.addEventListener('keydown', (e) => e.key === 'Escape' && end(true), { once: true });
}
