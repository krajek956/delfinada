// Widoki: Dziś, Klienci, Klient, Kasa, Ustawienia.
import * as S from './store.js';
import { state } from './store.js';
import { esc, money, fmtDate, relDay, today, addDays, DAYS_LONG, MONTHS, MONTHS_NOM, inHours, toMin, fromMin, plural, parseDate, firstName, weekStart, pad, telHref, smsHref } from './util.js';
import { ico, capEl, capStyle, toast, confirmSheet } from './ui.js';
import * as SH from './sheets.js';
import { isLinked } from './sync.js';
import { renderAccount, statusLine } from './account.js';

const sec = (no, title, extra = '') => `<div class="sec-h"><span class="no">${no}</span><h2>${title}</h2>${extra}</div>`;
const cnt = (n) => (n ? `<span class="cnt">${n}</span>` : '');

// =============================================================== DZIŚ
export function todayView() {
  const t = today();
  S.materialize(addDays(t, -7), addDays(t, 14));
  const d = parseDate(t);
  const lessonsToday = S.lessonsBetween(t, t);
  const live = lessonsToday.filter(S.isLive);
  const reminders = S.dueReminders();
  const settle = S.toSettle();
  const free = S.freeWindows(t, 30).reduce((s, w) => s + w.min, 0);
  const now = Date.now();
  const tomorrow = S.lessonsBetween(addDays(t, 1), addDays(t, 1)).filter(S.isLive);

  // ---- alerty
  const alerts = [];
  for (const { c, p } of S.packagesEnding()) {
    alerts.push(
      p
        ? { cls: 'warn', ico: 'ticket', href: `#klient/${c.id}/pakiety`, t: `${c.name}: ${S.remaining(p) === 0 ? 'pakiet wykorzystany' : `zostały ${S.remaining(p)} ${plural(S.remaining(p), 'lekcja', 'lekcje', 'lekcji')} w pakiecie`}`, s: 'Zaproponuj kolejny pakiet' }
        : { cls: 'warn', ico: 'ticket', href: `#klient/${c.id}/pakiety`, t: `${c.name}: pakiet się skończył`, s: 'Kolejne lekcje liczą się osobno — sprzedaj nowy pakiet' }
    );
  }
  for (const { c, bal } of S.debtors().slice(0, 5)) {
    alerts.push({ cls: 'red', ico: 'wallet', href: `#klient/${c.id}/wplaty`, t: `${c.name} — do zapłaty ${money(-bal)}`, s: 'Dotknij, by dodać wpłatę' });
  }
  const miss = S.missingNotes();
  if (miss.length) alerts.push({ cls: 'water', ico: 'note', act: 'notes', t: `${miss.length} ${plural(miss.length, 'lekcja', 'lekcje', 'lekcji')} bez notatki`, s: 'Zapisz, co było i co poprawić — póki pamiętasz' });
  const waiting = state.clients.filter((c) => c.status === 'oczekujacy');
  if (waiting.length) {
    const slots = S.freeInWeek(weekStart(t), state.settings.dur).length + S.freeInWeek(addDays(weekStart(t), 7), state.settings.dur).length;
    alerts.push({ cls: 'water', ico: 'user', href: '#klienci/oczekujacy', t: `${waiting.length} ${plural(waiting.length, 'osoba czeka', 'osoby czekają', 'osób czeka')} na termin`, s: slots ? `Masz ${slots} wolnych okien w tym i przyszłym tygodniu` : 'Na razie brak wolnych okien' });
  }
  const lb = state.meta.lastBackup;
  if (!isLinked() && state.clients.length && (!lb || now - lb > 7 * 864e5)) {
    alerts.push({ cls: 'warn', ico: 'save', href: '#ustawienia', t: lb ? `Ostatnia kopia zapasowa: ${Math.floor((now - lb) / 864e5)} dni temu` : 'Nie masz jeszcze kopii zapasowej', s: 'Zapisz kopię — dane są tylko na tym telefonie' });
  }

  return `
  <header class="board">
    <div class="top">
      <div>
        <div class="eyebrow">Cześć${S.getRole() === 'wlasciciel' ? ', ' + esc(state.settings.name) : ''} · ${d.getDate()} ${MONTHS[d.getMonth()]}</div>
        ${isLinked() ? `<a class="sync-pill" href="#ustawienia" id="sync-pill">${esc(statusLine())}</a>` : ''}
        <h1>${DAYS_LONG[d.getDay()]}</h1>
      </div>
      <a class="iconbtn" href="#ustawienia" aria-label="Ustawienia">${ico('cog')}</a>
    </div>
    <div class="scores">
      <a href="#grafik"><div class="v">${live.length}</div><div class="l">${plural(live.length, 'zajęcia', 'zajęcia', 'zajęć')} dziś</div></a>
      <a href="#potwierdz"><div class="v ${reminders.length ? 'hot' : ''}">${reminders.length}</div><div class="l">do potwierdz.</div></a>
      <a href="#grafik"><div class="v">${free >= 60 ? Math.floor(free / 60) + '<small style="font-size:18px">h</small>' + (free % 60 ? pad(free % 60) : '') : free + '<small style="font-size:18px">m</small>'}</div><div class="l">wolne dziś</div></a>
    </div>
    <div class="rope"></div>
  </header>

  <div class="wrap">
    ${
      !state.clients.length
        ? hello()
        : ''
    }

    <section id="potwierdz">
      ${sec('01', 'Zadzwoń i potwierdź', cnt(reminders.length))}
      ${
        reminders.length
          ? `<div class="stack">${reminders.map(reminderCard).join('')}</div>`
          : `<div class="empty"><b>Nic do potwierdzenia</b>Przypomnę ${state.settings.remind.join(' h i ')} h przed każdymi zajęciami.</div>`
      }
    </section>

    ${
      settle.length
        ? `<section>${sec('02', 'Jak poszło?', cnt(settle.length))}
          <div class="card list">${settle.slice(0, 8).map(settleRow).join('')}</div>
          ${settle.length > 8 ? `<div class="hint" style="margin-top:6px">…i ${settle.length - 8} starszych — oznacz je w grafiku.</div>` : ''}
        </section>`
        : ''
    }

    <section>
      ${sec(settle.length ? '03' : '02', 'Plan dnia', `<a class="more" href="#grafik">Grafik →</a>`)}
      ${
        lessonsToday.length
          ? `<div class="card list timeline">${lessonsToday.map((l) => dayRow(l, now)).join('')}</div>`
          : `<div class="empty"><b>Dziś bez zajęć</b>${state.clients.length ? 'Czas na regenerację 🌊' : ''}</div>`
      }
      ${
        tomorrow.length
          ? `<div class="hint" style="margin-top:8px">Jutro: ${tomorrow.length} ${plural(tomorrow.length, 'zajęcia', 'zajęcia', 'zajęć')}, pierwsze o <b>${tomorrow[0].time}</b> (${esc(firstName(S.client(tomorrow[0].clientId)?.name))}).</div>`
          : ''
      }
    </section>

    ${
      alerts.length
        ? `<section>${sec(settle.length ? '04' : '03', 'Pod kontrolą')}
          <div class="card list">${alerts
            .map(
              (a) => `<${a.href ? `a href="${a.href}"` : `button data-act="${a.act}"`} class="alert ${a.cls}">
                <span class="ico">${ico(a.ico)}</span><span class="grow"><b>${esc(a.t)}</b><br><span class="small muted">${esc(a.s)}</span></span>${ico('chev', 'chev')}
              </${a.href ? 'a' : 'button'}>`
            )
            .join('')}</div></section>`
        : ''
    }
    <div class="footnote">Planer Ady · DELFINADA · ${isLinked() ? 'dane w chmurze, zsynchronizowane' : 'dane zapisane na tym urządzeniu'}</div>
  </div>
  <button class="fab" data-need="write" data-act="new-lesson" aria-label="Nowe zajęcia">${ico('plus')}</button>`;
}

function hello() {
  return `<section class="hello" style="padding:0">
    <div class="card">
      <h2>Witaj w planerze!</h2>
      <p style="margin:0" class="muted">Grafik, klienci, pakiety i rozliczenia w jednym miejscu. Zacznij tak:</p>
      ${isLinked() ? '' : '<p class="hint" style="margin:8px 0 0">Masz już konto lub kod zaproszenia? <a href="#ustawienia">Zaloguj się w Ustawieniach</a>.</p>'}
      <ul class="feat">
        <li><b>01</b><span>Dodaj klientów (imię, telefon, cena lekcji).</span></li>
        <li><b>02</b><span>Ustaw im <b>stałe terminy</b> — grafik wypełni się sam na kolejne tygodnie.</span></li>
        <li><b>03</b><span>Przed zajęciami (${state.settings.remind.join(' h i ')} h) planer przypomni, by zadzwonić i potwierdzić.</span></li>
        <li><b>04</b><span>Po zajęciach: „Odbyta” → notatka. Pakiet odhaczy się sam.</span></li>
      </ul>
      <div class="btns" style="margin-top:12px">
        <button class="btn primary" data-act="new-client">${ico('plus')}Dodaj klienta</button>
        ${isLinked() ? '' : `<button class="btn" data-act="demo">${ico('eye')}Pokaż na przykładzie</button>`}
      </div>
    </div>
  </section>`;
}

function reminderCard({ lesson: l, h }) {
  const c = S.client(l.clientId);
  const start = S.lessonStart(l);
  const last = S.lastNoteOf(l.clientId, l.date + l.time);
  return `<div class="card remind" data-h="${h}H">
    <div class="row">
      ${capEl(c)}
      <div class="grow">
        <div style="font-weight:700">${esc(c?.name)}</div>
        <div class="when">${relDay(l.date)} ${l.time} · ${inHours(start)}</div>
      </div>
      <span class="tag ${h <= 12 ? 'hot' : 'water'}">${h} h</span>
    </div>
    ${c?.guardian ? `<div class="small muted">Kontakt: ${esc(c.guardian)}${c.phone ? ' · ' + esc(c.phone) : ''}</div>` : c?.phone ? `<div class="small muted">${esc(c.phone)}</div>` : ''}
    <div class="btns">
      ${c?.phone ? `<a class="btn water sm" href="${telHref(c.phone)}">${ico('phone')}Zadzwoń</a><a class="btn sm" href="${smsHref(c.phone, '')}" data-sms="${l.id}">${ico('sms')}SMS</a>` : ''}
      <button class="btn ok sm" data-confirm="${l.id}">${ico('check')}Potwierdzone</button>
      <button class="btn ghost sm" data-snooze="${l.id}" data-h="${h}">${h > Math.min(...state.settings.remind) ? 'Później' : 'Pomiń'}</button>
    </div>
  </div>`;
}

function settleRow(l) {
  const c = S.client(l.clientId);
  return `<div class="item" style="flex-wrap:wrap;cursor:default">
    ${capEl(c, 'sm')}
    <div class="grow"><div class="t">${esc(c?.name)}</div><div class="s">${relDay(l.date)} · ${l.time}${l.status === 'ok' ? ' · potwierdzona' : ''}</div></div>
    <div class="btns">
      <button class="btn dark sm" data-settle="${l.id}" data-st="done">Odbyta</button>
      <button class="btn sm" data-settle="${l.id}" data-st="absent">Nieob.</button>
      <button class="btn sm danger" data-settle="${l.id}" data-st="cancel">Odw.</button>
    </div>
  </div>`;
}

function dayRow(l, now) {
  const c = S.client(l.clientId);
  const s = S.lessonStart(l).getTime(), e = S.lessonEnd(l).getTime();
  const cls = e < now ? 'is-past' : s <= now ? 'is-now' : '';
  return `<button class="item ${cls}" data-lesson="${l.id}" style="${capStyle(c)}">
    <span class="bar"></span>
    <span class="time">${l.time}<small>${l.dur} min</small></span>
    <span class="grow"><span class="t">${esc(c?.name)}</span><br><span class="s">${esc(l.loc || '')}${S.lastNoteOf(l.clientId, l.date + l.time)?.note?.improve ? ' · do poprawy: ' + esc(S.lastNoteOf(l.clientId, l.date + l.time).note.improve) : ''}</span></span>
    <span class="tag ${l.status}">${S.STATUS[l.status].short}</span>
  </button>`;
}

export function bindToday(root) {
  root.querySelectorAll('[data-confirm]').forEach((b) =>
    b.addEventListener('click', () => {
      S.setStatus(b.dataset.confirm, 'ok');
      toast('Zajęcia potwierdzone ✓', { undoable: true });
    })
  );
  root.querySelectorAll('[data-snooze]').forEach((b) =>
    b.addEventListener('click', () => {
      S.checkpoint();
      S.snoozeReminder(b.dataset.snooze, +b.dataset.h);
      toast(+b.dataset.h > Math.min(...state.settings.remind) ? `Przypomnę ponownie ${Math.min(...state.settings.remind)} h przed` : 'Pominięto', { undoable: true });
    })
  );
  root.querySelectorAll('[data-sms]').forEach((a) => {
    const l = S.lesson(a.dataset.sms);
    const c = S.client(l.clientId);
    // treść SMS z szablonu
    const k = relDay(l.date);
    const d = parseDate(l.date);
    const kiedy = ['dziś', 'jutro', 'pojutrze'].includes(k) ? k : `w ${DAYS_LONG[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`;
    a.href = smsHref(c.phone, state.settings.smsTemplate.replaceAll('{kiedy}', kiedy).replaceAll('{godzina}', l.time).replaceAll('{miejsce}', l.loc || 'basen').replaceAll('{imie}', firstName(c.name)));
  });
  root.querySelectorAll('[data-settle]').forEach((b) =>
    b.addEventListener('click', () => {
      const st = b.dataset.st;
      S.setStatus(b.dataset.settle, st);
      if (st === 'done') SH.noteSheet(b.dataset.settle, { afterDone: true });
      else toast(S.STATUS[st].label, { undoable: true });
    })
  );
  root.querySelector('[data-act="notes"]')?.addEventListener('click', () => {
    const l = S.missingNotes().sort((a, b) => b.date.localeCompare(a.date))[0];
    if (l) SH.noteSheet(l.id);
  });
  root.querySelector('[data-act="demo"]')?.addEventListener('click', () => {
    S.loadDemo();
    toast('Wczytano przykładowe dane — usuniesz je w Ustawieniach');
  });
}

// =============================================================== KLIENCI
let clientFilter = 'aktywny';
let clientQuery = '';
export function clientsView(sub) {
  if (sub) clientFilter = sub;
  const all = state.clients;
  const counts = { aktywny: 0, oczekujacy: 0, archiwum: 0 };
  all.forEach((c) => counts[c.status || 'aktywny']++);
  const q = clientQuery.trim().toLowerCase();
  const list = all
    .filter((c) => (q ? (c.name + ' ' + (c.phone || '') + ' ' + (c.guardian || '')).toLowerCase().includes(q) : (c.status || 'aktywny') === clientFilter))
    .sort((a, b) => a.name.localeCompare(b.name, 'pl'));
  const withPkg = all.filter((c) => S.activePackage(c.id)).length;

  return `
  <header class="board">
    <div class="top"><div><div class="eyebrow">Baza klientów</div><h1>Klienci</h1></div>
    <button class="iconbtn" data-need="write" data-act="new-client" aria-label="Nowy klient">${ico('plus')}</button></div>
    <div class="scores">
      <div><div class="v">${counts.aktywny}</div><div class="l">aktywnych</div></div>
      <div><div class="v ${counts.oczekujacy ? 'hot' : ''}">${counts.oczekujacy}</div><div class="l">czeka</div></div>
      <div><div class="v">${withPkg}</div><div class="l">z pakietem</div></div>
    </div>
    <div class="rope"></div>
  </header>
  <div class="wrap">
    <div class="stack">
      <label class="search"><span class="sr">Szukaj</span>${ico('search')}<input class="input" type="search" id="cq" placeholder="Szukaj: imię, telefon, rodzic…" value="${esc(clientQuery)}" autocomplete="off" /></label>
      <div class="chips">
        ${[
          ['aktywny', 'Aktywni'],
          ['oczekujacy', 'Lista oczekujących'],
          ['archiwum', 'Archiwum'],
        ]
          .map(([k, l]) => `<button class="chip ${!q && clientFilter === k ? 'on' : ''}" data-filter="${k}">${l}<span class="n">${counts[k]}</span></button>`)
          .join('')}
      </div>
    </div>
    <div id="clist">${clientList(list, q)}</div>
  </div>
  <button class="fab" data-need="write" data-act="new-client" aria-label="Nowy klient">${ico('plus')}</button>`;
}

function clientList(list, q) {
  if (!list.length)
    return `<div class="empty"><b>${q ? 'Brak wyników' : clientFilter === 'oczekujacy' ? 'Nikt nie czeka' : 'Pusto'}</b>${
      clientFilter === 'oczekujacy' && !q ? 'Gdy ktoś pyta o termin, a nie masz miejsca — dodaj go ze statusem „Czeka”. Przypomnę, gdy zwolni się okno.' : ''
    }</div>`;
  return `<div class="card list">${list
    .map((c) => {
      const n = S.nextLessonOf(c.id);
      const p = S.activePackage(c.id);
      const bal = S.balanceOf(c.id);
      return `<a class="item" href="#klient/${c.id}">
        ${capEl(c)}
        <span class="grow">
          <span class="t">${esc(c.name)}</span><br>
          <span class="s">${n ? `${relDay(n.date)} ${n.time}` : c.status === 'oczekujacy' ? esc(c.notes || 'czeka na termin') : 'brak zaplanowanych'}${c.kind === 'dziecko' && c.guardian ? ' · ' + esc(c.guardian) : ''}</span>
          ${p ? `<span class="minibar" title="Pakiet">${Array.from({ length: p.size }, (_, i) => `<i class="${i < p.uses.length ? 'u' : ''}"></i>`).join('')}</span>` : ''}
        </span>
        ${bal < 0 ? `<span class="tag debt">−${money(-bal)}</span>` : ''}
        ${ico('chev', 'chev')}
      </a>`;
    })
    .join('')}</div>`;
}

export function bindClients(root) {
  const inp = root.querySelector('#cq');
  inp?.addEventListener('input', () => {
    clientQuery = inp.value;
    const q = clientQuery.trim().toLowerCase();
    const list = state.clients
      .filter((c) => (q ? (c.name + ' ' + (c.phone || '') + ' ' + (c.guardian || '')).toLowerCase().includes(q) : (c.status || 'aktywny') === clientFilter))
      .sort((a, b) => a.name.localeCompare(b.name, 'pl'));
    root.querySelector('#clist').innerHTML = clientList(list, q);
    root.querySelectorAll('[data-filter]').forEach((b) => b.classList.toggle('on', !q && b.dataset.filter === clientFilter));
  });
  root.querySelectorAll('[data-filter]').forEach((b) =>
    b.addEventListener('click', () => {
      clientFilter = b.dataset.filter;
      clientQuery = '';
      location.hash = '#klienci/' + clientFilter;
    })
  );
}

// =============================================================== KLIENT
const TABS = [
  ['treningi', 'Treningi'],
  ['umiejetnosci', 'Umiejętności'],
  ['pakiety', 'Pakiety'],
  ['wplaty', 'Wpłaty'],
  ['terminy', 'Terminy'],
  ['dane', 'Dane'],
];
export function clientView(id, tab = 'treningi') {
  const c = S.client(id);
  if (!c) return `<div class="wrap"><div class="empty"><b>Nie ma takiego klienta</b><a href="#klienci">Wróć do listy</a></div></div>`;
  S.materialize(today(), addDays(today(), 28));
  const n = S.nextLessonOf(id);
  const bal = S.balanceOf(id);
  const p = S.activePackage(id);
  const age = c.birthYear ? new Date().getFullYear() - c.birthYear : null;

  return `
  <header class="board">
    <div class="top">
      <a class="iconbtn" href="#klienci" aria-label="Wróć">${ico('back')}</a>
      <button class="iconbtn" data-need="write" data-act="edit-client" aria-label="Edytuj">${ico('note')}</button>
    </div>
    <div class="profile" style="margin-top:12px">
      ${capEl(c, 'xl')}
      <div class="grow">
        <div class="eyebrow">${c.kind === 'dorosly' ? 'Dorosły' : 'Dziecko'}${age ? ` · ${age} ${plural(age, 'rok', 'lata', 'lat')}` : ''}${c.status === 'oczekujacy' ? ' · czeka na termin' : c.status === 'archiwum' ? ' · archiwum' : ''}</div>
        <h1>${esc(c.name)}</h1>
        ${c.goal ? `<div class="sub">🎯 ${esc(c.goal)}</div>` : ''}
      </div>
    </div>
    <div style="height:14px"></div>
    <div class="rope"></div>
  </header>
  <div class="wrap">
    ${SH.contactButtons(c, n)}
    <div class="card stats">
      <a href="${n ? '#' : ''}" data-next="${n?.id || ''}" style="text-decoration:none"><div class="v">${n ? `${relDay(n.date)}` : '—'}</div><div class="l">${n ? `następne · ${n.time}` : 'brak terminu'}</div></a>
      <div><div class="v ${bal < 0 ? 'neg' : bal > 0 ? 'pos' : ''}">${bal < 0 ? '−' : bal > 0 ? '+' : ''}${money(Math.abs(bal))}</div><div class="l">${bal < 0 ? 'do zapłaty' : bal > 0 ? 'nadpłata' : 'saldo'}</div></div>
      <div><div class="v">${p ? `${S.remaining(p)}<small style="font-size:16px">/${p.size}</small>` : '—'}</div><div class="l">${p ? 'zostało w pakiecie' : 'bez pakietu'}</div></div>
    </div>
    <div>
      <div class="tabs" role="tablist">${TABS.map(([k, l]) => `<button role="tab" class="${k === tab ? 'on' : ''}" data-tab="${k}">${l}</button>`).join('')}</div>
    </div>
    <div>${({ treningi: tabLog, umiejetnosci: tabSkills, pakiety: tabPackages, wplaty: tabPayments, terminy: tabSeries, dane: tabData }[tab] || tabLog)(c)}</div>
  </div>`;
}

function tabLog(c) {
  const all = S.lessonsOf(c.id);
  const past = all.filter((l) => ['done', 'absent', 'cancel'].includes(l.status) || S.lessonEnd(l) < Date.now());
  const next = S.nextLessonOf(c.id);
  const last = S.lastNoteOf(c.id);
  return `
    ${
      next
        ? `<div class="card pad stack" style="margin-bottom:16px">
            <div class="spread"><div><span class="lbl-s">Następne zajęcia</span><div class="num" style="font-size:24px">${relDay(next.date)} · ${next.time}</div></div><button class="btn sm" data-lesson="${next.id}">Otwórz</button></div>
            ${last?.note?.improve ? `<div class="entry" style="padding:0"><div class="improve small"><b>Plan: popraw</b> — ${esc(last.note.improve)}</div></div>` : ''}
          </div>`
        : ''
    }
    ${
      past.length
        ? `<div class="log">${past
            .slice(0, 40)
            .map(
              (l) => `<div class="entry">
                <span class="dot ${l.status}">${l.status === 'done' ? '✓' : l.status === 'absent' ? '!' : l.status === 'cancel' ? '×' : '?'}</span>
                <div class="spread"><div class="when">${fmtDate(l.date, { weekday: false, year: parseDate(l.date).getFullYear() !== new Date().getFullYear() })} · ${l.time}</div><span class="tag ${l.status}">${S.STATUS[l.status].short}</span></div>
                ${
                  l.note
                    ? `<button class="card small" data-lesson="${l.id}" style="text-align:left;width:100%;cursor:pointer">
                        ${l.note.done ? `<div><span class="k">Co robiliśmy</span>${esc(l.note.done)}</div>` : ''}
                        ${l.note.progress ? `<div><span class="k">Postępy</span>${esc(l.note.progress)}</div>` : ''}
                        ${l.note.improve ? `<div class="improve"><span class="k">Do poprawy</span>${esc(l.note.improve)}</div>` : ''}
                        ${l.note.by ? `<div class="hint">notatkę zapisał(a): ${esc(l.note.by)}</div>` : ''}
                      </button>`
                    : l.status === 'done'
                      ? `<button class="btn sm" data-addnote="${l.id}" style="margin-top:6px">${ico('note')}Dodaj notatkę</button>`
                      : l.status === 'plan' || l.status === 'ok'
                        ? `<button class="btn sm" data-lesson="${l.id}" style="margin-top:6px">Oznacz, jak poszło</button>`
                        : ''
                }
              </div>`
            )
            .join('')}</div>`
        : `<div class="empty"><b>Jeszcze bez treningów</b>Po zajęciach oznacz je jako „Odbyta” i zapisz notatkę — tu powstanie historia postępów.</div>`
    }`;
}

function tabSkills(c) {
  const sk = c.skills || {};
  const done = S.SKILLS.filter((s) => sk[s] === 3).length;
  return `
    <div class="spread" style="margin-bottom:10px"><div class="hint">Dotknij umiejętności, by zmienić poziom.</div><b class="num" style="font-size:22px">${done}/${S.SKILLS.length}</b></div>
    <div class="skills">${S.SKILLS.map((s) => {
      const lv = sk[s] || 0;
      return `<button class="skill" data-skill="${esc(s)}"><span><b>${esc(s)}</b><br><span class="lbl">${S.SKILL_LEVELS[lv]}</span></span><span class="lv">${[1, 2, 3].map((i) => `<i class="${i <= lv ? 'f' + lv : ''}"></i>`).join('')}</span></button>`;
    }).join('')}</div>
    <div class="legend" style="padding:12px 0 0"><span><i style="background:var(--sun)"></i>poznaje</span><span><i style="background:var(--water)"></i>z pomocą</span><span><i style="background:var(--ok)"></i>opanowane</span></div>`;
}

function tabPackages(c) {
  const list = S.packagesOf(c.id);
  return `
    <div class="btns" style="margin-bottom:14px"><button class="btn primary" data-need="write" data-act="new-package">${ico('ticket')}Nowy pakiet</button></div>
    ${
      list.length
        ? `<div class="stack" style="gap:16px">${list
            .map((p) => {
              const used = p.uses.slice().sort((a, b) => a.date.localeCompare(b.date));
              const left = S.remaining(p);
              const paid = state.payments.filter((x) => x.packageId === p.id).reduce((s, x) => s + x.amount, 0);
              return `<div class="card punch ${left === 0 ? 'used-up' : ''}">
                ${left === 0 ? '<span class="stamp">Wykorzystany</span>' : ''}
                <div class="spread">
                  <div><span class="lbl-s">Pakiet od ${fmtDate(p.boughtAt, { weekday: false })}</span><div class="big">${left}<small style="font-size:20px"> / ${p.size} zostało</small></div></div>
                </div>
                <div class="holes">${Array.from({ length: p.size }, (_, i) => {
                  const u = used[i];
                  return u
                    ? `<button class="hole used" data-use="${u.id}" data-pkg="${p.id}" data-lid="${u.lessonId || ''}" aria-label="Lekcja ${i + 1}: ${u.date}">${ico('check')}<span class="d">${parseDate(u.date).getDate()}.${pad(parseDate(u.date).getMonth() + 1)}</span></button>`
                    : `<button class="hole" ${S.can('write') ? `data-punch="${p.id}"` : 'disabled'} aria-label="Odhacz lekcję ${i + 1}">${i + 1}</button>`;
                }).join('')}</div>
                <div class="spread small"><span>${money(p.price)} · ${paid >= p.price ? '<b style="color:var(--ok)">opłacony</b>' : paid > 0 ? `wpłacono ${money(paid)}` : '<b style="color:var(--red)">nieopłacony</b>'}</span>
                <button class="btn ghost sm danger" data-need="delete" data-delpkg="${p.id}">Usuń</button></div>
              </div>`;
            })
            .join('')}</div>
            <div class="hint" style="margin-top:10px">Pusty kółek = dotknij, by odhaczyć ręcznie (np. lekcja sprzed założenia planera). Lekcje oznaczone „Odbyta” odhaczają się same.</div>`
        : `<div class="empty"><b>Brak pakietów</b>Gdy klient kupi np. 10 lekcji z góry, dodaj pakiet — każda odbyta lekcja odhaczy się automatycznie.</div>`
    }`;
}

function tabPayments(c) {
  const pays = S.paymentsOf(c.id).map((p) => ({ ...p, kind: 'pay' }));
  const charges = S.chargesOf(c.id).map((x) => ({ ...x, kind: 'charge' }));
  const all = [...pays, ...charges].sort((a, b) => b.date.localeCompare(a.date) || (a.kind === 'pay' ? -1 : 1));
  const bal = S.balanceOf(c.id);
  return `
    <div class="card pad spread" style="margin-bottom:14px">
      <div><span class="lbl-s">${bal < 0 ? 'Do zapłaty' : bal > 0 ? 'Nadpłata (na kolejne lekcje)' : 'Rozliczony'}</span><div class="num" style="font-size:36px;color:${bal < 0 ? 'var(--red)' : bal > 0 ? 'var(--ok)' : 'inherit'}">${money(Math.abs(bal))}</div></div>
      <button class="btn ok" data-need="write" data-act="new-payment">${ico('plus')}Wpłata</button>
    </div>
    ${
      all.length
        ? `<div class="card list">${all
            .map((x) =>
              x.kind === 'pay'
                ? `<button class="item" ${S.can('delete') ? `data-delpay="${x.id}"` : 'style="cursor:default"'}><span class="tag ok">wpłata</span><span class="grow"><span class="t">${fmtDate(x.date, { weekday: false })}</span><br><span class="s">${esc(x.method)}${x.note ? ' · ' + esc(x.note) : ''}${x.by ? ' · wpisał(a): ' + esc(x.by) : ''}</span></span><b class="num" style="font-size:20px;color:var(--ok)">+${money(x.amount)}</b></button>`
                : `<div class="item" style="cursor:default"><span class="tag plan">należn.</span><span class="grow"><span class="t">${fmtDate(x.date, { weekday: false })}</span><br><span class="s">${esc(x.label)}</span></span><b class="num" style="font-size:20px">−${money(x.amount)}</b></div>`
            )
            .join('')}</div>
          <div class="hint" style="margin-top:8px">Należności powstają z lekcji oznaczonych „Odbyta”${state.settings.chargeAbsent ? ' lub „Nieobecność”' : ''} (poza pakietem) i z zakupionych pakietów.${S.can('delete') ? ' Dotknij wpłaty, by ją usunąć.' : ''}</div>`
        : `<div class="empty"><b>Brak rozliczeń</b>Wpłaty i należności pojawią się tutaj.</div>`
    }`;
}

function tabSeries(c) {
  const t = today();
  const series = S.seriesOf(c.id).filter((s) => !s.endDate || s.endDate >= t);
  const upcoming = S.lessonsOf(c.id).filter((l) => l.date >= t && S.isLive(l) && !['done', 'absent'].includes(l.status)).reverse().slice(0, 10);
  return `
    <div class="sec-h"><h2 style="font-size:20px">Stałe terminy</h2><button class="more" data-need="write" data-act="new-series">+ Dodaj</button></div>
    ${
      series.length
        ? `<div class="card list" style="margin-bottom:18px">${series
            .map(
              (s) => `<div class="item" style="cursor:default">${ico('repeat', 'chev')}<span class="grow"><span class="t">Co tydzień: ${DAYS_LONG[s.weekday % 7]} ${s.time}</span><br><span class="s">${s.dur} min · ${esc(s.loc || '')} · od ${fmtDate(s.startDate, { weekday: false })}</span></span><button class="btn sm danger" data-need="delete" data-endseries="${s.id}">Zakończ</button></div>`
            )
            .join('')}</div>`
        : `<div class="empty" style="margin-bottom:18px"><b>Brak stałego terminu</b>Ustaw dzień i godzinę — zajęcia same pojawią się w grafiku co tydzień.</div>`
    }
    <div class="sec-h"><h2 style="font-size:20px">Najbliższe zajęcia</h2><button class="more" data-need="write" data-act="new-lesson-client">+ Pojedyncze</button></div>
    ${
      upcoming.length
        ? `<div class="card list">${upcoming
            .map((l) => `<button class="item" data-lesson="${l.id}"><span class="time">${l.time}</span><span class="grow"><span class="t">${fmtDate(l.date)}</span><br><span class="s">${esc(l.loc || '')}</span></span><span class="tag ${l.status}">${S.STATUS[l.status].short}</span></button>`)
            .join('')}</div>
          <div class="btns" style="margin-top:10px"><button class="btn sm" data-act="ics-client">${ico('cal')}Dodaj do kalendarza telefonu</button></div>`
        : `<div class="empty"><b>Nic zaplanowanego</b></div>`
    }`;
}

function tabData(c) {
  const row = (k, v) => (v ? `<div><span class="lbl-s">${k}</span><div>${v}</div></div>` : '');
  return `<div class="card pad stack">
    ${row('Telefon', c.phone ? `<a href="${telHref(c.phone)}">${esc(c.phone)}</a>` : '')}
    ${row('Rodzic / opiekun', esc(c.guardian || ''))}
    ${row('Rok urodzenia', esc(c.birthYear || ''))}
    ${row('Cel', esc(c.goal || ''))}
    ${row('Cena lekcji', money(c.price ?? state.settings.price))}
    ${row('Czas lekcji', `${c.dur || state.settings.dur} min`)}
    ${row('Notatki', esc(c.notes || '').replace(/\n/g, '<br>'))}
    ${row('W planerze od', fmtDate(new Date(c.createdAt).toISOString().slice(0, 10), { weekday: false, year: true }))}
    <button class="btn" data-need="write" data-act="edit-client">${ico('note')}Edytuj dane</button>
  </div>`;
}

export function bindClient(root, id) {
  const c = S.client(id);
  if (!c) return;
  const on = (sel, fn) => root.querySelectorAll(sel).forEach((b) => b.addEventListener('click', (e) => fn(b, e)));
  on('[data-tab]', (b) => (location.hash = `#klient/${id}/${b.dataset.tab}`));
  on('[data-act="edit-client"]', () => SH.clientFormSheet(id));
  on('[data-act="new-package"]', () => SH.packageSheet(id));
  on('[data-act="new-payment"]', () => SH.paymentSheet(id));
  on('[data-act="new-series"]', () => SH.seriesSheet(id));
  on('[data-act="new-lesson-client"]', () => SH.newLessonSheet({ clientId: id }));
  on('[data-act="ics-client"]', () => SH.exportICS(S.lessonsOf(id).filter((l) => l.date >= today() && l.date <= addDays(today(), 35)), `zajecia-${firstName(c.name).toLowerCase()}.ics`));
  on('[data-next]', (b, e) => {
    e.preventDefault();
    if (b.dataset.next) SH.lessonSheet(b.dataset.next);
  });
  on('[data-addnote]', (b) => SH.noteSheet(b.dataset.addnote));
  on('[data-skill]', (b) => {
    const s = b.dataset.skill;
    S.setSkill(id, s, ((c.skills?.[s] || 0) + 1) % 4);
  });
  on('[data-punch]', (b) => {
    S.punch(b.dataset.punch);
    toast('Odhaczono lekcję w pakiecie', { undoable: true });
  });
  on('[data-use]', async (b) => {
    if (b.dataset.lid && S.lesson(b.dataset.lid)) return SH.lessonSheet(b.dataset.lid);
    if (await confirmSheet('Cofnąć odhaczenie?', 'Ta lekcja wróci do puli pakietu.', 'Cofnij odhaczenie')) {
      S.unpunch(b.dataset.pkg, b.dataset.use);
    }
  });
  on('[data-delpkg]', async (b) => {
    if (await confirmSheet('Usunąć pakiet?', 'Odhaczone lekcje zostaną policzone jako pojedyncze. Wpłata za pakiet zostaje w historii.', 'Usuń pakiet', true)) {
      S.deletePackage(b.dataset.delpkg);
      toast('Pakiet usunięty', { undoable: true });
    }
  });
  on('[data-delpay]', async (b) => {
    const p = state.payments.find((x) => x.id === b.dataset.delpay);
    if (await confirmSheet('Usunąć wpłatę?', `${money(p.amount)} z ${fmtDate(p.date, { weekday: false })} (${esc(p.method)}).`, 'Usuń', true)) {
      S.deletePayment(p.id);
      toast('Wpłata usunięta', { undoable: true });
    }
  });
  on('[data-endseries]', async (b) => {
    if (await confirmSheet('Zakończyć stały termin?', 'Przyszłe, nieodbyte zajęcia z tego terminu znikną z grafiku. Historia zostaje.', 'Zakończ', true)) {
      S.endSeries(b.dataset.endseries);
      toast('Stały termin zakończony', { undoable: true });
    }
  });
}

// =============================================================== KASA
let moneyMonth = today().slice(0, 7);
export function moneyView() {
  const ym = moneyMonth;
  const [y, m] = ym.split('-').map(Number);
  const st = S.monthStats(ym);
  const debt = S.debtors();
  const debtSum = debt.reduce((s, x) => s - x.bal, 0);
  const pays = state.payments.filter((p) => p.date.startsWith(ym)).sort((a, b) => b.date.localeCompare(a.date));
  const months = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(y, m - 1 - i, 1);
    const k = `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
    months.push({ k, label: MONTHS_NOM[d.getMonth()].slice(0, 3), v: S.monthStats(k).received });
  }
  const max = Math.max(1, ...months.map((x) => x.v));
  const shift = (n) => {
    const d = new Date(y, m - 1 + n, 1);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
  };
  const pkgSold = state.packages.filter((p) => p.boughtAt.startsWith(ym));

  return `
  <header class="board">
    <div class="top">
      <div><div class="eyebrow">Rozliczenia</div><h1>Kasa</h1></div>
      <div class="row">
        <button class="iconbtn" data-month="${shift(-1)}" aria-label="Poprzedni miesiąc">${ico('left')}</button>
        <button class="iconbtn" data-month="${shift(1)}" aria-label="Następny miesiąc">${ico('right')}</button>
      </div>
    </div>
    <div class="sub">${MONTHS_NOM[m - 1]} ${y}</div>
    <div class="scores">
      <div><div class="v">${money(st.received).replace(' zł', '')}</div><div class="l">wpłynęło zł</div></div>
      <div><div class="v">${st.count}</div><div class="l">odbytych lekcji</div></div>
      <div><div class="v ${debtSum ? 'hot' : ''}">${money(debtSum).replace(' zł', '')}</div><div class="l">do odebrania zł</div></div>
    </div>
    <div class="rope"></div>
  </header>
  <div class="wrap">
    <div class="kpis">
      <div class="card kpi dark"><div class="v">${money(st.value)}</div><div class="l">wartość odbytych zajęć</div></div>
      <div class="card kpi"><div class="v">${st.count ? money(Math.round(st.value / st.count)) : '—'}</div><div class="l">średnio za lekcję</div></div>
      <div class="card kpi"><div class="v">${pkgSold.length}</div><div class="l">${plural(pkgSold.length, 'sprzedany pakiet', 'sprzedane pakiety', 'sprzedanych pakietów')}</div></div>
      <div class="card kpi"><div class="v">${st.cancelled}</div><div class="l">odwołanych lekcji</div></div>
    </div>

    <section>
      ${sec('01', 'Ostatnie 6 miesięcy')}
      <div class="card">
        <div class="bars" style="--n:6">${months.map((x) => `<div class="b"><span>${x.v ? Math.round(x.v) : ''}</span><i style="height:${(x.v / max) * 100}%;${x.k === ym ? 'background:var(--orange)' : ''}"></i></div>`).join('')}</div>
        <div class="bars-x" style="--n:6">${months.map((x) => `<span style="${x.k === ym ? 'color:var(--ink)' : ''}">${x.label}</span>`).join('')}</div>
      </div>
    </section>

    <section>
      ${sec('02', 'Do odebrania', cnt(debt.length))}
      ${
        debt.length
          ? `<div class="card list">${debt
              .map(
                ({ c, bal }) => `<div class="item">${capEl(c, 'sm')}<a class="grow" href="#klient/${c.id}/wplaty" style="text-decoration:none"><span class="t">${esc(c.name)}</span><br><span class="s">${c.phone ? esc(c.phone) : ''}</span></a><b class="num" style="font-size:20px;color:var(--red)">${money(-bal)}</b><button class="btn ok sm" data-need="write" data-pay="${c.id}">Wpłata</button></div>`
              )
              .join('')}</div>`
          : `<div class="empty"><b>Wszyscy rozliczeni</b>Nikt nie zalega z płatnością.</div>`
      }
    </section>

    <section>
      ${sec('03', 'Wpłaty w miesiącu', cnt(pays.length))}
      ${
        pays.length
          ? `<div class="card list">${pays
              .map((p) => {
                const c = S.client(p.clientId);
                return `<a class="item" href="#klient/${p.clientId}/wplaty">${capEl(c, 'sm')}<span class="grow"><span class="t">${esc(c?.name || '—')}</span><br><span class="s">${fmtDate(p.date, { weekday: false })} · ${esc(p.method)}${p.note ? ' · ' + esc(p.note) : ''}${p.by ? ' · ' + esc(p.by) : ''}</span></span><b class="num" style="font-size:20px;color:var(--ok)">+${money(p.amount)}</b></a>`;
              })
              .join('')}</div>`
          : `<div class="empty"><b>Brak wpłat</b>Dodaj wpłatę z karty klienta albo przy dłużniku powyżej.</div>`
      }
    </section>
  </div>`;
}
export function bindMoney(root) {
  root.querySelectorAll('[data-month]').forEach((b) => b.addEventListener('click', () => ((moneyMonth = b.dataset.month), window.dispatchEvent(new Event('rerender')))));
  root.querySelectorAll('[data-pay]').forEach((b) => b.addEventListener('click', () => SH.paymentSheet(b.dataset.pay)));
}

// =============================================================== USTAWIENIA
export function settingsView() {
  const st = state.settings;
  const lb = state.meta.lastBackup;
  const notif = 'Notification' in window ? Notification.permission : 'unsupported';
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent);
  return `
  <header class="board">
    <div class="top"><a class="iconbtn" href="#dzis" aria-label="Wróć">${ico('back')}</a></div>
    <h1 style="margin-top:10px">Ustawienia</h1>
    <div style="height:14px"></div>
    <div class="rope"></div>
  </header>
  <div class="wrap">
    ${
      !standalone
        ? `<section class="card pad stack">
            <h2 style="font-size:22px">📲 Zainstaluj na telefonie</h2>
            ${
              ios
                ? '<div>W Safari dotknij <b>Udostępnij</b> (kwadrat ze strzałką) → <b>Do ekranu początkowego</b>. Planer otworzy się jak zwykła aplikacja, a dane będą bezpieczniejsze (iPhone nie wyczyści ich po kilku dniach nieużywania).</div>'
                : '<div>W Chrome dotknij menu <b>⋮</b> → <b>Zainstaluj aplikację</b> (lub „Dodaj do ekranu głównego”).</div>'
            }
            <button class="btn" data-act="install" hidden>Zainstaluj teraz</button>
          </section>`
        : ''
    }

    <section class="card pad stack">
      <h2 style="font-size:22px">☁ Konto i synchronizacja</h2>
      <div id="acct" class="stack"></div>
    </section>

    <section class="card pad stack">
      <h2 style="font-size:22px">🔔 Przypomnienia</h2>
      <div class="hint">Planer pokazuje listę „Zadzwoń i potwierdź” ${st.remind.join(' h i ')} h przed zajęciami i wysyła powiadomienie, gdy jest otwarty lub działa w tle. Żeby przypomnienie przyszło <b>zawsze</b>, nawet przy wyłączonym telefonie — dodaj zajęcia do kalendarza telefonu (z alarmami ${st.remind.join(' h i ')} h).</div>
      <div class="btns">
        ${notif === 'granted' ? `<span class="okbox">${ico('check', 'chev')} Powiadomienia włączone</span><button class="btn sm" data-act="test-notif">Test</button>` : notif === 'unsupported' ? `<span class="hint">${ios && !standalone ? 'Na iPhonie powiadomienia działają po zainstalowaniu planera na ekranie początkowym.' : 'Ta przeglądarka nie obsługuje powiadomień.'}</span>` : `<button class="btn water" data-act="notif">${ico('bell')}Włącz powiadomienia</button>`}
        <button class="btn" data-act="ics-4w">${ico('cal')}Kalendarz: najbliższe 4 tygodnie</button>
      </div>
      <fieldset id="st-fs1" ${S.can('settings') ? '' : 'disabled'} style="border:0;padding:0;margin:0;display:grid;gap:14px">
      <form id="st-rem" class="grid2">
        <label class="field"><span>1. przypomnienie (h przed)</span><input type="number" name="r1" min="1" max="96" value="${st.remind[0]}" /></label>
        <label class="field"><span>2. przypomnienie (h przed)</span><input type="number" name="r2" min="1" max="96" value="${st.remind[1] ?? ''}" /></label>
      </form>
      <label class="field"><span>Szablon SMS z przypomnieniem</span><textarea id="st-sms">${esc(st.smsTemplate)}</textarea><span class="hint">Możesz użyć: {imie} {kiedy} {godzina} {miejsce}</span></label>
      </fieldset>
    </section>

    <section class="card pad stack">
      <h2 style="font-size:22px">⏱ Godziny pracy</h2>
      ${S.can('settings') ? '' : '<div class="hint">Ustawienia planera zmienia Ada.</div>'}
      <fieldset ${S.can('settings') ? '' : 'disabled'} style="border:0;padding:0;margin:0">
      <form id="st-work" class="stack">
        <label class="field"><span>Twoje imię</span><input name="name" value="${esc(st.name)}" /></label>
        <div class="grid2">
          <label class="field"><span>Od</span><input type="time" name="workStart" value="${st.workStart}" step="900" /></label>
          <label class="field"><span>Do</span><input type="time" name="workEnd" value="${st.workEnd}" step="900" /></label>
        </div>
        <div class="field"><span>Dni pracy</span><div class="daypick">${[1, 2, 3, 4, 5, 6, 7]
          .map((d) => `<label><input type="checkbox" name="workDays" value="${d}" ${st.workDays.includes(d) ? 'checked' : ''}><span>${['', 'PN', 'WT', 'ŚR', 'CZ', 'PT', 'SB', 'ND'][d]}</span></label>`)
          .join('')}</div></div>
        <div class="grid3">
          <label class="field"><span>Lekcja (min)</span><input type="number" name="dur" min="15" step="5" value="${st.dur}" /></label>
          <label class="field"><span>Cena (zł)</span><input type="number" name="price" min="0" value="${st.price}" /></label>
          <label class="field"><span>Przerwa (min)</span><input type="number" name="gap" min="0" step="5" value="${st.gap}" /></label>
        </div>
        <label class="field"><span>Miejsca zajęć (po przecinku)</span><input name="locations" value="${esc(st.locations.join(', '))}" placeholder="np. Basen Delfin, Aquapark" /></label>
        <div class="grid2">
          <label class="field"><span>Domyślny pakiet (lekcji)</span><input type="number" name="packageSize" min="1" value="${st.packageSize}" /></label>
        </div>
        <label class="toggle"><span><b>Nieobecność bez odwołania jest płatna</b><br><span class="hint">liczy się do pakietu / należności</span></span><input type="checkbox" name="chargeAbsent" ${st.chargeAbsent ? 'checked' : ''} /></label>
      </form>
      </fieldset>
    </section>

    <section class="card pad stack">
      <h2 style="font-size:22px">💾 Kopia zapasowa</h2>
      <div class="hint">${isLinked() ? 'Dane są bezpieczne w chmurze. Kopia do pliku to dodatkowe zabezpieczenie — np. raz w miesiącu.' : 'Dane są zapisane <b>tylko na tym urządzeniu</b>. Raz w tygodniu zapisz kopię (np. wyślij sobie mailem lub zapisz na Dysku/iCloud) — albo załóż konto, a dane będą też w chmurze.'}</div>
      <div class="small">Ostatnia kopia: <b>${lb ? new Date(lb).toLocaleString('pl-PL', { dateStyle: 'medium', timeStyle: 'short' }) : 'nigdy'}</b></div>
      <div class="btns">
        <button class="btn primary" data-act="backup">${ico('save')}Zapisz kopię</button>
        ${S.can('delete') ? `<label class="btn">${ico('upload')}Wczytaj kopię<input type="file" accept=".json,application/json" id="restore" hidden /></label>` : ''}
      </div>
    </section>

    <section class="card pad stack" ${isLinked() ? 'hidden' : ''}>
      <h2 style="font-size:22px">⚠️ Strefa ostrożności</h2>
      <div class="btns">
        ${state.clients.length ? '' : `<button class="btn" data-act="demo">${ico('eye')}Wczytaj przykładowe dane</button>`}
        <button class="btn danger" data-act="wipe">${ico('trash')}Usuń wszystkie dane</button>
      </div>
    </section>
    <div class="footnote">Planer Ady v1.1 · DELFINADA</div>
  </div>`;
}

export function bindSettings(root, { requestNotif, testNotif, installPrompt }) {
  const st = state.settings;
  const work = root.querySelector('#st-work');
  work.addEventListener('change', () => {
    const f = new FormData(work);
    const days = f.getAll('workDays').map(Number);
    S.updateSettings({
      name: f.get('name') || 'Ada',
      workStart: f.get('workStart') || '07:00',
      workEnd: f.get('workEnd') || '21:00',
      workDays: days,
      dur: +f.get('dur') || 45,
      price: +f.get('price') || 0,
      gap: +f.get('gap') || 0,
      locations: String(f.get('locations') || '').split(',').map((s) => s.trim()).filter(Boolean),
      packageSize: +f.get('packageSize') || 10,
      chargeAbsent: !!f.get('chargeAbsent'),
    });
    toast('Zapisano');
  });
  const rem = root.querySelector('#st-rem');
  rem.addEventListener('change', () => {
    const f = new FormData(rem);
    S.updateSettings({ remind: [+f.get('r1'), +f.get('r2')].filter((x) => x > 0).sort((a, b) => b - a) });
    toast('Zapisano');
  });
  root.querySelector('#st-sms').addEventListener('change', (e) => {
    S.updateSettings({ smsTemplate: e.target.value });
    toast('Zapisano szablon');
  });
  const on = (a, fn) => root.querySelector(`[data-act="${a}"]`)?.addEventListener('click', fn);
  on('notif', requestNotif);
  on('test-notif', testNotif);
  on('ics-4w', () => SH.exportICS(S.lessonsBetween(today(), addDays(today(), 28)), 'planer-ady-4-tygodnie.ics'));
  on('backup', async () => {
    const { shareFile } = await import('./ics.js');
    const txt = S.exportJSON();
    await shareFile(txt, `planer-ady-kopia-${today()}.json`, 'application/json');
    toast('Kopia zapisana');
  });
  renderAccount(root.querySelector('#acct'));
  root.querySelector('#restore')?.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const text = await file.text();
    if (await confirmSheet('Wczytać kopię?', `Obecne dane zostaną <b>zastąpione</b> danymi z pliku „${esc(file.name)}”.`, 'Wczytaj', true)) {
      try {
        S.importJSON(text);
        toast('Kopia wczytana ✓');
      } catch (err) {
        toast('Błąd: ' + err.message);
      }
    }
    e.target.value = '';
  });
  on('demo', () => {
    S.loadDemo();
    location.hash = '#dzis';
  });
  on('wipe', async () => {
    if (await confirmSheet('Usunąć wszystko?', 'Wszyscy klienci, grafik, notatki i rozliczenia znikną z tego urządzenia. Najpierw zapisz kopię!', 'Usuń wszystko', true)) {
      S.wipe();
      location.hash = '#dzis';
      toast('Dane usunięte');
    }
  });
  const ib = root.querySelector('[data-act="install"]');
  if (ib && installPrompt()) {
    ib.hidden = false;
    ib.onclick = () => installPrompt()?.prompt();
  }
}
