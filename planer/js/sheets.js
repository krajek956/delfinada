// Arkusze (formularze i szczegóły) używane w wielu widokach.
import * as S from './store.js';
import { state } from './store.js';
import { esc, money, fmtDate, relDay, today, addDays, isoWeekday, DAYS_SHORT, DAYS_LONG, telHref, smsHref, waNumber, inHours, toMin, fromMin, weekStart, plural, parseDate, MONTHS } from './util.js';
import { sheet, ico, capEl, toast, confirmSheet, formData } from './ui.js';
import { buildICS, shareFile } from './ics.js';

const go = (hash) => (location.hash = hash);

// ---------------------------------------------------------------- pomocnicze
function smsText(l) {
  const c = S.client(l.clientId);
  const d = parseDate(l.date);
  const r = relDay(l.date);
  const kiedy = r === 'dziś' || r === 'jutro' || r === 'pojutrze' ? r : `w ${DAYS_LONG[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`;
  return state.settings.smsTemplate
    .replaceAll('{kiedy}', kiedy)
    .replaceAll('{godzina}', l.time)
    .replaceAll('{miejsce}', l.loc || 'basen')
    .replaceAll('{imie}', (c?.name || '').split(' ')[0]);
}

export function contactButtons(c, l) {
  if (!c?.phone) return `<div class="hint">Brak numeru telefonu — dodaj go w danych klienta.</div>`;
  const body = l ? smsText(l) : '';
  return `<div class="contact">
    <a class="btn water" href="${telHref(c.phone)}">${ico('phone')}Zadzwoń</a>
    <a class="btn" href="${smsHref(c.phone, body)}">${ico('sms')}SMS</a>
    <a class="btn" href="https://wa.me/${waNumber(c.phone)}${body ? '?text=' + encodeURIComponent(body) : ''}" target="_blank" rel="noopener">${ico('wa')}WhatsApp</a>
  </div>`;
}

function locOptions(sel) {
  const locs = state.settings.locations.length ? state.settings.locations : ['Basen'];
  const all = sel && !locs.includes(sel) ? [...locs, sel] : locs;
  return all.map((x) => `<option ${x === sel ? 'selected' : ''}>${esc(x)}</option>`).join('');
}
function durOptions(sel) {
  return [30, 45, 60, 75, 90, 120].map((m) => `<option value="${m}" ${+sel === m ? 'selected' : ''}>${m} min</option>`).join('');
}
function conflictHTML(list) {
  if (!list.length) return '';
  return `<div class="warnbox">${ico('alert')} Ten termin nachodzi na: ${list
    .map((l) => `<b>${esc(S.client(l.clientId)?.name || '?')}</b> ${l.time}`)
    .join(', ')}</div>`;
}

// ---------------------------------------------------------------- szczegóły lekcji
export function lessonSheet(id) {
  sheet({
    title: () => {
      const l = S.lesson(id);
      return l ? `${relDay(l.date)} · ${l.time}` : 'Lekcja';
    },
    render: () => {
      const l = S.lesson(id);
      if (!l) return '<div class="empty">Ta lekcja została usunięta.</div>';
      const c = S.client(l.clientId);
      const due = S.dueReminders().find((r) => r.lesson.id === id);
      const last = S.lastNoteOf(l.clientId, l.date + l.time);
      const pkg = l.packageId ? state.packages.find((p) => p.id === l.packageId) : S.activePackage(l.clientId);
      const pkgInfo = l.packageId
        ? `Odhaczona w pakiecie · ${pkg.uses.findIndex((u) => u.lessonId === l.id) + 1}/${pkg.size}`
        : pkg
          ? `Pakiet aktywny — po oznaczeniu „Odbyta” odhaczy się automatycznie (zostało ${S.remaining(pkg)})`
          : `Płatna osobno: ${money(l.price)}`;
      const st = (k, label, cls = '') =>
        `<button class="btn ${cls} ${l.status === k ? 'on' : ''}" data-st="${k}">${label}</button>`;
      return `
        <a class="row" href="#klient/${c?.id}" data-go style="text-decoration:none">
          ${capEl(c)}
          <div class="grow"><div style="font-weight:700;font-size:18px">${esc(c?.name || 'Klient usunięty')}</div>
          <div class="muted small">${fmtDate(l.date)} · ${l.time}–${fromMin(toMin(l.time) + l.dur)} · ${esc(l.loc || '')}</div></div>
          <span class="tag ${l.status}">${S.STATUS[l.status].label}</span>
        </a>
        ${due ? `<div class="warnbox"><b>Czas zadzwonić (${due.h} h przed).</b> Potwierdź zajęcia z klientem.</div>` : ''}
        ${last?.note?.improve ? `<div class="remind" style="padding:0"><div class="prev"><b>Ostatnio do poprawy:</b> ${esc(last.note.improve)}</div></div>` : ''}
        ${contactButtons(c, l)}
        <div><div class="lbl-s" style="margin-bottom:6px">Status zajęć</div>
        <div class="statusbar" data-need="write">
          ${st('ok', `${ico('check')}Potwierdzona`, 'ok')}
          ${st('done', `${ico('drop')}Odbyta`, 'dark')}
          ${st('absent', 'Nieobecność')}
          ${st('cancel', 'Odwołana', 'danger')}
        </div>
        ${l.status !== 'plan' ? `<button class="btn ghost sm" data-need="write" data-st="plan" style="margin-top:6px">Przywróć „zaplanowana”</button>` : ''}
        </div>
        <div class="hint">${ico('ticket', 'chev')} ${pkgInfo}</div>
        ${
          l.note
            ? `<div class="card pad stack small">
                ${l.note.done ? `<div><span class="lbl-s">Co robiliśmy</span><br>${esc(l.note.done)}</div>` : ''}
                ${l.note.progress ? `<div><span class="lbl-s">Postępy</span><br>${esc(l.note.progress)}</div>` : ''}
                ${l.note.improve ? `<div><span class="lbl-s">Do poprawy</span><br>${esc(l.note.improve)}</div>` : ''}
              </div>`
            : ''
        }
        <div class="btns">
          <button class="btn" data-need="write" data-note>${ico('note')}${l.note ? 'Edytuj notatkę' : 'Notatka z zajęć'}</button>
          <button class="btn" data-need="write" data-move>${ico('move')}Przenieś</button>
          <button class="btn" data-ics>${ico('cal')}Do kalendarza</button>
          <button class="btn danger" data-need="delete" data-del>${ico('trash')}Usuń</button>
        </div>
        ${l.seriesId ? `<div class="hint">${ico('repeat', 'chev')} Część stałego terminu (co tydzień, ${DAYS_LONG[parseDate(l.date).getDay()]}).</div>` : ''}`;
    },
    bind: (el, close, draw) => {
      el.querySelector('[data-go]')?.addEventListener('click', close);
      el.querySelectorAll('[data-st]').forEach((b) =>
        b.addEventListener('click', () => {
          const st = b.dataset.st;
          S.setStatus(id, st);
          if (st === 'done') {
            close();
            noteSheet(id, { afterDone: true });
          } else {
            toast(`Status: ${S.STATUS[st].label}`, { undoable: true });
            draw();
          }
        })
      );
      el.querySelector('[data-note]')?.addEventListener('click', () => {
        close();
        noteSheet(id);
      });
      el.querySelector('[data-move]')?.addEventListener('click', () => {
        close();
        moveSheet(id);
      });
      el.querySelector('[data-ics]')?.addEventListener('click', () => exportICS([S.lesson(id)], 'zajecia.ics'));
      el.querySelector('[data-del]')?.addEventListener('click', async () => {
        const l = S.lesson(id);
        const txt = l.seriesId
          ? 'Usunąć tę jedną lekcję? Stały termin zostaje — kolejne tygodnie się nie zmienią. (Jeśli klient rezygnuje na stałe, zakończ stały termin w jego karcie.)'
          : 'Usunąć tę lekcję z grafiku?';
        if (await confirmSheet('Usunąć?', txt, 'Usuń', true)) {
          S.deleteLesson(id);
          close();
          toast('Lekcja usunięta', { undoable: true });
        }
      });
    },
  });
}

// ---------------------------------------------------------------- notatka po zajęciach
export function noteSheet(id, { afterDone = false } = {}) {
  const l = S.lesson(id);
  const c = S.client(l.clientId);
  const prev = S.lastNoteOf(l.clientId, l.date + l.time);
  const n = l.note || {};
  sheet({
    title: afterDone ? 'Odbyta ✓ notatka' : 'Notatka z zajęć',
    render: () => `
      <div class="row">${capEl(c, 'sm')}<div><b>${esc(c.name)}</b><div class="muted small">${fmtDate(l.date)} · ${l.time}</div></div></div>
      ${prev?.note?.improve ? `<div class="remind" style="padding:0"><div class="prev"><b>Poprzednio do poprawy:</b> ${esc(prev.note.improve)}</div></div>` : ''}
      <form class="stack" id="nf">
        <label class="field"><span>Co robiliśmy</span><textarea name="done" autofocus placeholder="np. nogi do kraula z deską 4×25 m, poślizgi…">${esc(n.done || '')}</textarea></label>
        <div class="quick">${S.SKILLS.slice(0, 12).map((s) => `<button type="button" data-q="${esc(s)}">+ ${esc(s)}</button>`).join('')}</div>
        <label class="field"><span>Postępy</span><textarea name="progress" placeholder="co wyszło lepiej niż ostatnio?">${esc(n.progress || '')}</textarea></label>
        <label class="field"><span>Do poprawy na następnych zajęciach</span><textarea name="improve" placeholder="pokaże się przy następnej lekcji">${esc(n.improve || '')}</textarea></label>
        <div class="btns end"><button type="button" class="btn" data-skip>${afterDone ? 'Później' : 'Anuluj'}</button><button class="btn primary">${ico('check')}Zapisz</button></div>
      </form>`,
    bind: (el, close) => {
      const ta = el.querySelector('[name=done]');
      el.querySelectorAll('[data-q]').forEach((b) =>
        b.addEventListener('click', () => {
          ta.value = (ta.value.trim() ? ta.value.trim().replace(/[.,]$/, '') + ', ' : '') + b.dataset.q.toLowerCase();
          ta.focus();
        })
      );
      el.querySelector('[data-skip]').onclick = close;
      el.querySelector('#nf').onsubmit = (e) => {
        e.preventDefault();
        const d = formData(e.target);
        S.saveNote(id, d);
        close();
        toast('Notatka zapisana');
      };
    },
  });
}

// ---------------------------------------------------------------- nowa lekcja
export function newLessonSheet({ date = today(), time, clientId } = {}) {
  const st = state.settings;
  const clients = state.clients.filter((c) => c.status !== 'archiwum').sort((a, b) => a.name.localeCompare(b.name, 'pl'));
  const c0 = clientId ? S.client(clientId) : null;
  time = time || st.workStart;
  sheet({
    title: 'Nowe zajęcia',
    render: () => `
      <form class="stack" id="lf">
        <label class="field"><span>Klient</span>
          <select name="clientId" required>
            <option value="" disabled ${!clientId ? 'selected' : ''}>— wybierz —</option>
            <option value="__new">＋ Nowy klient…</option>
            ${clients.map((c) => `<option value="${c.id}" ${c.id === clientId ? 'selected' : ''}>${esc(c.name)}${c.status === 'oczekujacy' ? ' (oczekuje)' : ''}</option>`).join('')}
          </select>
        </label>
        <div class="stack" id="newc" hidden>
          <div class="grid2">
            <label class="field"><span>Imię i nazwisko</span><input name="newName" autocomplete="off" /></label>
            <label class="field"><span>Telefon</span><input name="newPhone" type="tel" inputmode="tel" /></label>
          </div>
        </div>
        <div class="grid2">
          <label class="field"><span>Data</span><input type="date" name="date" value="${date}" required /></label>
          <label class="field"><span>Godzina</span><input type="time" name="time" value="${time}" step="300" required /></label>
        </div>
        <div class="grid2">
          <label class="field"><span>Czas</span><select name="dur">${durOptions(c0?.dur || st.dur)}</select></label>
          <label class="field"><span>Cena (zł)</span><input type="number" name="price" inputmode="decimal" min="0" step="1" value="${c0?.price ?? st.price}" /></label>
        </div>
        <label class="field"><span>Miejsce</span><select name="loc">${locOptions(st.locations[0])}</select></label>
        <label class="toggle"><span><b>Stały termin</b><br><span class="hint">powtarzaj co tydzień o tej porze</span></span><input type="checkbox" name="repeat" ${c0 ? 'checked' : ''} /></label>
        <div id="cf"></div>
        <button class="btn primary lg block">${ico('plus')}Dodaj do grafiku</button>
      </form>`,
    bind: (el, close) => {
      const f = el.querySelector('#lf');
      const check = () => {
        const d = formData(f);
        el.querySelector('#cf').innerHTML = d.date && d.time ? conflictHTML(S.conflicts(d.date, d.time, d.dur)) : '';
      };
      f.clientId.onchange = () => {
        const isNew = f.clientId.value === '__new';
        el.querySelector('#newc').hidden = !isNew;
        if (isNew) f.newName.focus();
        const c = S.client(f.clientId.value);
        if (c) {
          f.price.value = c.price ?? st.price;
          f.dur.value = c.dur || st.dur;
        }
        check();
      };
      f.oninput = check;
      check();
      f.onsubmit = (e) => {
        e.preventDefault();
        const d = formData(f);
        let cid = d.clientId;
        if (cid === '__new') {
          if (!d.newName?.trim()) return f.newName.focus();
          cid = S.saveClient({ name: d.newName.trim(), phone: d.newPhone, kind: 'dziecko', price: +d.price, dur: +d.dur }).id;
        } else {
          const c = S.client(cid);
          if (c?.status === 'oczekujacy') S.saveClient({ id: cid, status: 'aktywny' });
        }
        if (d.repeat) {
          S.addSeries({ clientId: cid, weekday: isoWeekday(d.date), time: d.time, dur: d.dur, loc: d.loc, startDate: d.date, price: d.price });
          toast(`Stały termin: ${DAYS_LONG[parseDate(d.date).getDay()]} ${d.time}`, { undoable: true });
        } else {
          S.addLesson({ clientId: cid, date: d.date, time: d.time, dur: +d.dur, loc: d.loc, price: +d.price });
          toast('Zajęcia dodane', { undoable: true });
        }
        close();
      };
    },
  });
}

// ---------------------------------------------------------------- przeniesienie
export function moveSheet(id) {
  const l = S.lesson(id);
  sheet({
    title: 'Przenieś zajęcia',
    render: () => `
      <form class="stack" id="mf">
        <div class="grid2">
          <label class="field"><span>Nowa data</span><input type="date" name="date" value="${l.date}" required /></label>
          <label class="field"><span>Godzina</span><input type="time" name="time" value="${l.time}" step="300" required /></label>
        </div>
        ${
          l.seriesId && S.can('delete')
            ? `<div class="seg"><label><input type="radio" name="scope" value="one" checked><span>Tylko ta</span></label><label><input type="radio" name="scope" value="all"><span>Ta i kolejne</span></label></div>`
            : ''
        }
        <div id="cf"></div>
        <div class="hint">Wskazówka: w grafiku możesz też przytrzymać kafelek i przeciągnąć go palcem.</div>
        <button class="btn primary lg block">${ico('move')}Przenieś</button>
      </form>`,
    bind: (el, close) => {
      const f = el.querySelector('#mf');
      const check = () => {
        const d = formData(f);
        el.querySelector('#cf').innerHTML = conflictHTML(S.conflicts(d.date, d.time, l.dur, id));
      };
      f.oninput = check;
      check();
      f.onsubmit = (e) => {
        e.preventDefault();
        const d = formData(f);
        S.moveLesson(id, d.date, d.time, { wholeSeries: d.scope === 'all' });
        close();
        toast(`Przeniesiono na ${relDay(d.date)} ${d.time}`, { undoable: true });
      };
    },
  });
}

/** Po upuszczeniu kafelka stałego terminu: tylko ta czy wszystkie? */
export function dropChoiceSheet(id, date, time) {
  const l = S.lesson(id);
  const c = S.client(l.clientId);
  sheet({
    title: 'Przenieść stały termin?',
    render: () => `
      <p style="margin:0"><b>${esc(c.name)}</b>: ${relDay(l.date)} ${l.time} → <b>${relDay(date)} ${time}</b></p>
      ${conflictHTML(S.conflicts(date, time, l.dur, id))}
      <button class="btn dark lg block" data-one>Tylko ta lekcja</button>
      ${S.can('delete') ? `<button class="btn lg block" data-all>${ico('repeat')}Ta i wszystkie kolejne</button>` : '<div class="hint">Zmianę stałego terminu na wszystkie kolejne tygodnie robi Ada.</div>'}`,
    bind: (el, close) => {
      el.querySelector('[data-one]').onclick = () => {
        S.moveLesson(id, date, time);
        close();
        toast('Przeniesiono jedną lekcję', { undoable: true });
      };
      const all = el.querySelector('[data-all]');
      if (all) all.onclick = () => {
        S.moveLesson(id, date, time, { wholeSeries: true });
        close();
        toast(`Nowy stały termin: ${DAYS_LONG[parseDate(date).getDay()]} ${time}`, { undoable: true });
      };
    },
  });
}

// ---------------------------------------------------------------- szukaj wolnego terminu
export function findSlotSheet(startWeek = weekStart(today())) {
  let dur = state.settings.dur;
  let ws = startWeek;
  sheet({
    title: 'Wolne terminy',
    render: () => {
      const slots = S.freeInWeek(ws, dur);
      const byDay = {};
      slots.forEach((s) => (byDay[s.date] = byDay[s.date] || []).push(s));
      return `
        <div class="hint">Dzwoni nowy klient? Wybierz długość zajęć — pokażę wolne okna w godzinach pracy.</div>
        <div class="chips">${[30, 45, 60, 90].map((m) => `<button class="chip ${m === dur ? 'on' : ''}" data-dur="${m}">${m} min</button>`).join('')}</div>
        <div class="spread">
          <button class="iconbtn light" data-w="-7" aria-label="Poprzedni tydzień">${ico('left')}</button>
          <b class="num" style="font-size:20px">${parseDate(ws).getDate()}.${String(parseDate(ws).getMonth() + 1).padStart(2, '0')} – ${parseDate(addDays(ws, 6)).getDate()}.${String(parseDate(addDays(ws, 6)).getMonth() + 1).padStart(2, '0')}</b>
          <button class="iconbtn light" data-w="7" aria-label="Następny tydzień">${ico('right')}</button>
        </div>
        ${
          slots.length
            ? Object.entries(byDay)
                .map(
                  ([d, list]) => `<div><div class="lbl-s" style="margin-bottom:6px">${fmtDate(d)}</div><div class="slots">${list
                    .map(
                      (s) => `<button class="slot" data-d="${s.date}" data-t="${s.from}"><div class="h">${s.from}–${s.to}</div><div class="m">${s.min >= 60 ? (s.min / 60).toFixed(s.min % 60 ? 1 : 0).replace('.', ',') + ' h' : s.min + ' min'} wolnego</div></button>`
                    )
                    .join('')}</div></div>`
                )
                .join('')
            : `<div class="empty"><b>Brak wolnych okien</b>Spróbuj następny tydzień albo krótsze zajęcia.</div>`
        }`;
    },
    bind: (el, close, draw) => {
      el.querySelectorAll('[data-dur]').forEach((b) => (b.onclick = () => ((dur = +b.dataset.dur), draw())));
      el.querySelectorAll('[data-w]').forEach((b) => (b.onclick = () => ((ws = addDays(ws, +b.dataset.w)), draw())));
      el.querySelectorAll('.slot').forEach(
        (b) =>
          (b.onclick = () => {
            close();
            newLessonSheet({ date: b.dataset.d, time: b.dataset.t });
          })
      );
    },
  });
}

// ---------------------------------------------------------------- klient: formularz
export function clientFormSheet(id, { onSaved } = {}) {
  const c = id ? S.client(id) : { kind: 'dziecko', status: 'aktywny', price: state.settings.price, dur: state.settings.dur, cap: S.nextCap() };
  sheet({
    title: id ? 'Edytuj klienta' : 'Nowy klient',
    render: () => `
      <form class="stack" id="cf">
        <label class="field"><span>Imię i nazwisko</span><input name="name" value="${esc(c.name || '')}" required autocomplete="off" ${id ? '' : 'autofocus'} /></label>
        <div class="seg">
          <label><input type="radio" name="kind" value="dziecko" ${c.kind !== 'dorosly' ? 'checked' : ''}><span>Dziecko</span></label>
          <label><input type="radio" name="kind" value="dorosly" ${c.kind === 'dorosly' ? 'checked' : ''}><span>Dorosły</span></label>
        </div>
        <div class="grid2">
          <label class="field"><span>Telefon</span><input name="phone" type="tel" inputmode="tel" value="${esc(c.phone || '')}" /></label>
          <label class="field" data-kid><span>Rok urodzenia</span><input name="birthYear" type="number" inputmode="numeric" min="1930" max="2030" value="${esc(c.birthYear || '')}" /></label>
        </div>
        <label class="field" data-kid><span>Rodzic / opiekun</span><input name="guardian" value="${esc(c.guardian || '')}" placeholder="np. Anna (mama)" /></label>
        <label class="field"><span>Cel treningowy</span><input name="goal" value="${esc(c.goal || '')}" placeholder="np. kraul 25 m, przełamanie lęku" /></label>
        <div class="grid2">
          <label class="field"><span>Cena lekcji (zł)</span><input name="price" type="number" inputmode="decimal" min="0" value="${esc(c.price ?? '')}" /></label>
          <label class="field"><span>Czas lekcji</span><select name="dur">${durOptions(c.dur)}</select></label>
        </div>
        <div class="field"><span>Kolor czepka</span><div class="caps">${S.CAPS.map(
          (k) => `<label><input type="radio" name="cap" value="${k.id}" ${c.cap === k.id ? 'checked' : ''}><span class="cap sm" style="--c:${k.hex};--ci:${k.ink}"></span></label>`
        ).join('')}</div></div>
        <div class="field"><span>Status</span><div class="seg">
          <label><input type="radio" name="status" value="aktywny" ${c.status === 'aktywny' ? 'checked' : ''}><span>Aktywny</span></label>
          <label><input type="radio" name="status" value="oczekujacy" ${c.status === 'oczekujacy' ? 'checked' : ''}><span>Czeka</span></label>
          <label><input type="radio" name="status" value="archiwum" ${c.status === 'archiwum' ? 'checked' : ''}><span>Archiwum</span></label>
        </div></div>
        <label class="field"><span>Notatki (zdrowie, preferowane terminy…)</span><textarea name="notes">${esc(c.notes || '')}</textarea></label>
        <button class="btn primary lg block">${ico('check')}Zapisz</button>
        ${id && S.can('delete') ? `<button type="button" class="btn danger block" data-del>${ico('trash')}Usuń klienta i całą historię</button>` : ''}
      </form>`,
    bind: (el, close) => {
      const f = el.querySelector('#cf');
      const kid = () => el.querySelectorAll('[data-kid]').forEach((x) => (x.hidden = f.kind.value === 'dorosly'));
      f.addEventListener('change', kid);
      kid();
      f.onsubmit = (e) => {
        e.preventDefault();
        const d = formData(f);
        const saved = S.saveClient({ ...(id ? { id } : {}), ...d, price: d.price === '' ? state.settings.price : +d.price, dur: +d.dur, birthYear: d.birthYear ? +d.birthYear : '' });
        close();
        toast(id ? 'Zapisano zmiany' : `Dodano: ${saved.name}`);
        onSaved ? onSaved(saved) : !id && go('#klient/' + saved.id);
      };
      el.querySelector('[data-del]')?.addEventListener('click', async () => {
        if (await confirmSheet('Usunąć klienta?', `Zniknie <b>${esc(c.name)}</b> razem z grafikiem, notatkami, pakietami i wpłatami. Jeśli klient tylko zrezygnował — lepiej przenieś go do archiwum.`, 'Usuń na zawsze', true)) {
          S.deleteClient(id);
          close();
          go('#klienci');
          toast('Klient usunięty', { undoable: true });
        }
      });
    },
  });
}

// ---------------------------------------------------------------- stały termin
export function seriesSheet(clientId) {
  const c = S.client(clientId);
  const st = state.settings;
  sheet({
    title: 'Stały termin',
    render: () => `
      <form class="stack" id="sf">
        <div class="field"><span>Dzień tygodnia</span><div class="daypick">${[1, 2, 3, 4, 5, 6, 7]
          .map((d) => `<label><input type="radio" name="weekday" value="${d}" ${d === 1 ? 'checked' : ''}><span>${DAYS_SHORT[d % 7]}</span></label>`)
          .join('')}</div></div>
        <div class="grid2">
          <label class="field"><span>Godzina</span><input type="time" name="time" value="16:00" step="300" required /></label>
          <label class="field"><span>Czas</span><select name="dur">${durOptions(c.dur || st.dur)}</select></label>
        </div>
        <div class="grid2">
          <label class="field"><span>Od kiedy</span><input type="date" name="startDate" value="${today()}" /></label>
          <label class="field"><span>Miejsce</span><select name="loc">${locOptions(st.locations[0])}</select></label>
        </div>
        <div id="cf"></div>
        <button class="btn primary lg block">${ico('repeat')}Dodaj stały termin</button>
      </form>`,
    bind: (el, close) => {
      const f = el.querySelector('#sf');
      const check = () => {
        const d = formData(f);
        // pierwszy dzień tygodnia od startu
        let x = d.startDate || today();
        for (let i = 0; i < 7 && isoWeekday(x) !== +d.weekday; i++) x = addDays(x, 1);
        el.querySelector('#cf').innerHTML = conflictHTML(S.conflicts(x, d.time, d.dur));
      };
      f.oninput = check;
      f.onchange = check;
      check();
      f.onsubmit = (e) => {
        e.preventDefault();
        const d = formData(f);
        S.addSeries({ clientId, ...d });
        if (c.status === 'oczekujacy') S.saveClient({ id: clientId, status: 'aktywny' });
        close();
        toast(`Co tydzień: ${DAYS_LONG[+d.weekday % 7]} ${d.time}`, { undoable: true });
      };
    },
  });
}

// ---------------------------------------------------------------- wpłata
export function paymentSheet(clientId) {
  const c = S.client(clientId);
  const bal = S.balanceOf(clientId);
  sheet({
    title: 'Dodaj wpłatę',
    render: () => `
      <form class="stack" id="pf">
        <div class="row">${capEl(c, 'sm')}<b>${esc(c.name)}</b><span class="grow"></span>${bal < 0 ? `<span class="tag debt">winien ${money(-bal)}</span>` : ''}</div>
        <div class="grid2">
          <label class="field"><span>Kwota (zł)</span><input name="amount" type="number" inputmode="decimal" min="0" step="0.01" value="${bal < 0 ? -bal : c.price || state.settings.price}" required autofocus /></label>
          <label class="field"><span>Data</span><input name="date" type="date" value="${today()}" /></label>
        </div>
        <div class="seg">${S.PAY_METHODS.map((m, i) => `<label><input type="radio" name="method" value="${m}" ${i === 0 ? 'checked' : ''}><span>${m}</span></label>`).join('')}</div>
        <label class="field"><span>Notatka</span><input name="note" placeholder="opcjonalnie" /></label>
        <button class="btn ok lg block">${ico('wallet')}Zapisz wpłatę</button>
      </form>`,
    bind: (el, close) => {
      el.querySelector('#pf').onsubmit = (e) => {
        e.preventDefault();
        const d = formData(e.target);
        S.addPayment({ clientId, ...d });
        close();
        toast(`Wpłata ${money(+d.amount)} zapisana`, { undoable: true });
      };
    },
  });
}

// ---------------------------------------------------------------- pakiet
export function packageSheet(clientId) {
  const c = S.client(clientId);
  const size = state.settings.packageSize || 10;
  sheet({
    title: 'Nowy pakiet',
    render: () => `
      <form class="stack" id="kf">
        <div class="row">${capEl(c, 'sm')}<b>${esc(c.name)}</b></div>
        <div class="grid2">
          <label class="field"><span>Liczba lekcji</span><input name="size" type="number" inputmode="numeric" min="1" max="50" value="${size}" required /></label>
          <label class="field"><span>Cena pakietu (zł)</span><input name="price" type="number" inputmode="decimal" min="0" value="${(c.price || state.settings.price) * size}" required /></label>
        </div>
        <label class="field"><span>Data zakupu</span><input name="boughtAt" type="date" value="${today()}" /></label>
        <div class="field"><span>Zapłacono?</span><div class="seg">
          ${S.PAY_METHODS.map((m) => `<label><input type="radio" name="paid" value="${m}" ${m === 'przelew' ? 'checked' : ''}><span>${m}</span></label>`).join('')}
          <label><input type="radio" name="paid" value=""><span>Jeszcze nie</span></label>
        </div></div>
        <div class="hint">Każda lekcja oznaczona jako „Odbyta” odhaczy się w pakiecie automatycznie. Możesz też odhaczać ręcznie na karnecie.</div>
        <button class="btn primary lg block">${ico('ticket')}Dodaj pakiet</button>
      </form>`,
    bind: (el, close) => {
      el.querySelector('#kf').onsubmit = (e) => {
        e.preventDefault();
        const d = formData(e.target);
        S.addPackage({ clientId, ...d });
        close();
        toast(`Pakiet ${d.size} lekcji dodany`, { undoable: true });
      };
    },
  });
}

// ---------------------------------------------------------------- eksport do kalendarza
export async function exportICS(lessons, filename = 'planer-ady.ics') {
  const list = lessons.filter((l) => l && S.isLive(l) && l.status !== 'done');
  if (!list.length) return toast('Brak zajęć do wyeksportowania');
  const text = buildICS(list);
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (ios) {
    // iPhone: otwarcie pliku .ics pokazuje okno „Dodaj do Kalendarza”
    const url = URL.createObjectURL(new Blob([text], { type: 'text/calendar' }));
    window.location.href = url;
    return;
  }
  const r = await shareFile(text, filename, 'text/calendar');
  if (r !== 'aborted') toast(`${list.length} ${plural(list.length, 'zajęcia', 'zajęcia', 'zajęć')} — otwórz plik, by dodać do kalendarza`);
}
