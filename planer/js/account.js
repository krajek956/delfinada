// Ustawienia → Konto i synchronizacja.
import * as S from './store.js';
import { state } from './store.js';
import * as Y from './sync.js';
import { esc } from './util.js';
import { ico, toast, confirmSheet } from './ui.js';

const ROLE = { wlasciciel: 'Właścicielka', pomocnik: 'Pomocnik', podglad: 'Podgląd' };
const ROLE_DESC = {
  pomocnik: 'dodaje i edytuje klientów, zajęcia, wpłaty i pakiety — bez usuwania i zmiany ustawień',
  podglad: 'tylko ogląda grafik, klientów i rozliczenia',
};

let pendingUser = null; // zalogowany, ale jeszcze bez planera
let lastCode = null;

export function statusLine(st = Y.getStatus()) {
  if (!Y.isLinked()) return '';
  const p = st.pending ? ` · ${st.pending} ${st.pending === 1 ? 'zmiana czeka' : 'zmian czeka'}` : '';
  if (st.state === 'offline') return `☁ offline${p}`;
  if (st.state === 'error') return `☁ błąd synchronizacji${p}`;
  if (st.state === 'syncing') return `☁ synchronizuję…`;
  if (st.pending) return `☁ wysyłam${p}`;
  return `☁ zsynchronizowano${st.live ? ' · na żywo' : ''}`;
}

export function notifyMe() {
  const v = localStorage.getItem('planerAdy.notifyMe');
  if (v !== null) return v === '1';
  return S.getRole() === 'wlasciciel';
}

export async function renderAccount(el) {
  const draw = (html) => {
    el.innerHTML = html;
    bind(el);
  };
  if (Y.isLinked()) return draw(linkedHTML());
  if (pendingUser) return draw(chooseHTML(pendingUser));
  draw(loginHTML());
  // sesja mogła zostać (np. po potwierdzeniu e-maila)
  try {
    const u = await Y.currentUser();
    if (u && !Y.isLinked()) await afterLogin(u, el);
  } catch {
    /* offline — zostaw formularz */
  }
}

function loginHTML() {
  return `
    <div class="hint">Zaloguj się, żeby dane były bezpieczne w chmurze i widoczne na kilku urządzeniach (np. telefon Ady i telefon pomocnika). Bez konta planer działa tylko na tym telefonie.</div>
    <form class="stack" id="acc-login">
      <label class="field"><span>E-mail</span><input name="email" type="email" autocomplete="username" required /></label>
      <label class="field"><span>Hasło</span><input name="password" type="password" autocomplete="current-password" minlength="6" required /></label>
      <div class="btns">
        <button class="btn primary" data-mode="in">Zaloguj</button>
        <button class="btn" data-mode="up">Załóż konto</button>
        <button type="button" class="btn ghost sm" data-act-acc="reset">Nie pamiętam hasła</button>
      </div>
      <div id="acc-msg"></div>
    </form>`;
}

function chooseHTML(u) {
  const n = state.clients.length;
  return `
    <div class="okbox">Zalogowano jako <b>${esc(u.email)}</b></div>
    <div class="card pad stack">
      <b>To mój planer (Ada)</b>
      <div class="hint">Utworzę planer w chmurze${n ? ` i wyślę dane z tego telefonu (${n} ${n === 1 ? 'klient' : 'klientów'})` : ''}.</div>
      <button class="btn primary" data-act-acc="create">${ico('upload')}Utwórz planer w chmurze</button>
    </div>
    <div class="card pad stack">
      <b>Mam kod zaproszenia</b>
      <div class="hint">Kod wygeneruje Ada w swoich Ustawieniach. Dane z tego urządzenia zostaną zastąpione danymi z planera Ady.</div>
      <form class="row" id="acc-join"><input class="input grow" name="code" placeholder="np. K7MP2QXA" autocapitalize="characters" autocomplete="off" required style="text-transform:uppercase;letter-spacing:.15em" /><button class="btn dark">Dołącz</button></form>
    </div>
    <button class="btn ghost sm" data-act-acc="logout-pending">Wyloguj</button>
    <div id="acc-msg"></div>`;
}

function linkedHTML() {
  const info = Y.getInfo();
  const st = Y.getStatus();
  const owner = info.role === 'wlasciciel';
  return `
    <div class="spread"><div><b>${esc(info.email)}</b><br><span class="hint">${ROLE[info.role]}${info.role !== 'wlasciciel' ? ' — ' + ROLE_DESC[info.role] : ''}</span></div></div>
    <div class="${st.state === 'error' ? 'warnbox' : 'okbox'}" id="acc-status">${esc(statusLine(st))}${st.error ? `<br><span class="small">${esc(st.error)}</span>` : ''}${st.at ? `<br><span class="small">Ostatnio: ${new Date(st.at).toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' })}</span>` : ''}</div>
    <div class="btns"><button class="btn sm" data-act-acc="sync">${ico('repeat')}Synchronizuj teraz</button></div>
    <label class="toggle"><span><b>Przypomnienia o telefonach na tym urządzeniu</b><br><span class="hint">powiadomienia 24 h / 12 h przed zajęciami</span></span><input type="checkbox" id="acc-notify" ${notifyMe() ? 'checked' : ''} /></label>
    ${
      owner
        ? `<div class="stack">
            <div class="lbl-s">Osoby z dostępem</div>
            <div class="card list" id="acc-members"><div class="item hint">Wczytuję…</div></div>
            <div class="lbl-s">Zaproś osobę</div>
            <div class="seg" id="acc-role">
              <label><input type="radio" name="irole" value="pomocnik" checked><span>Pomocnik</span></label>
              <label><input type="radio" name="irole" value="podglad"><span>Podgląd</span></label>
            </div>
            <div class="hint" id="acc-role-desc">${ROLE_DESC.pomocnik}</div>
            <button class="btn water" data-act-acc="invite">${ico('user')}Utwórz kod zaproszenia</button>
            <div id="acc-code">${lastCode ? codeHTML(lastCode) : ''}</div>
            <div id="acc-invites"></div>
          </div>`
        : ''
    }
    <button class="btn danger" data-act-acc="logout">Wyloguj z tego urządzenia</button>
    <div id="acc-msg"></div>`;
}

function codeHTML({ kod, rola }) {
  return `<div class="card pad stack" style="text-align:center">
    <span class="lbl-s">Kod dla: ${ROLE[rola]} · ważny 7 dni · jednorazowy</span>
    <div class="num" style="font-size:44px;letter-spacing:.12em">${esc(kod)}</div>
    <div class="hint">Druga osoba: otwiera planer → Ustawienia → zakłada konto → „Mam kod zaproszenia”.</div>
    <button class="btn sm" data-act-acc="share-code" data-code="${esc(kod)}">${ico('sms')}Wyślij kod</button>
  </div>`;
}

function msg(el, text, ok = false) {
  const m = el.querySelector('#acc-msg');
  if (m) m.innerHTML = text ? `<div class="${ok ? 'okbox' : 'warnbox'}">${esc(text)}</div>` : '';
}
function busy(btn, on) {
  if (!btn) return;
  btn.disabled = on;
  if (on) btn.dataset.label = btn.innerHTML, (btn.innerHTML = 'Chwileczkę…');
  else if (btn.dataset.label) btn.innerHTML = btn.dataset.label;
}

async function afterLogin(u, el) {
  const m = await Y.membership(u);
  if (m) {
    const n = state.clients.length;
    if (n && !(await confirmSheet('Połączyć z planerem w chmurze?', `To konto ma już planer (${ROLE[m.rola]}). Dane na <b>tym</b> urządzeniu (${n} klientów) zostaną zastąpione danymi z chmury.`, 'Połącz'))) {
      pendingUser = u;
      return renderAccount(el);
    }
    await Y.linkExisting(u, m);
    pendingUser = null;
    toast('Połączono z chmurą ✓');
    return window.dispatchEvent(new Event('rerender'));
  }
  pendingUser = u;
  renderAccount(el);
}

async function loadOwnerLists(el) {
  const box = el.querySelector('#acc-members');
  if (!box) return;
  try {
    const [ms, inv] = await Promise.all([Y.members(), Y.invites()]);
    const me = Y.getInfo().userId;
    box.innerHTML = ms
      .map(
        (m) => `<div class="item" style="cursor:default"><span class="grow"><span class="t">${esc(m.email || '—')}</span><br><span class="s">${ROLE[m.rola]}</span></span>${
          m.user_id !== me ? `<button class="btn sm danger" data-rm="${m.user_id}" data-email="${esc(m.email || '')}">Odbierz dostęp</button>` : '<span class="tag ok">to Ty</span>'
        }</div>`
      )
      .join('');
    el.querySelector('#acc-invites').innerHTML = inv.length
      ? `<div class="lbl-s" style="margin:6px 0">Niewykorzystane kody</div><div class="card list">${inv
          .map((i) => `<div class="item" style="cursor:default"><span class="grow num" style="font-size:20px;letter-spacing:.1em">${esc(i.kod)}</span><span class="s">${ROLE[i.rola]}</span><button class="btn sm ghost danger" data-cancel="${esc(i.kod)}">Anuluj</button></div>`)
          .join('')}</div>`
      : '';
    box.querySelectorAll('[data-rm]').forEach((b) =>
      b.addEventListener('click', async () => {
        if (await confirmSheet('Odebrać dostęp?', `<b>${esc(b.dataset.email)}</b> straci dostęp do planera, a dane znikną z jego urządzenia przy najbliższej synchronizacji.`, 'Odbierz', true)) {
          await Y.removeMember(b.dataset.rm).then(() => toast('Dostęp odebrany'), (e) => toast(e.message));
          loadOwnerLists(el);
        }
      })
    );
    el.querySelectorAll('[data-cancel]').forEach((b) =>
      b.addEventListener('click', async () => {
        await Y.cancelInvite(b.dataset.cancel).catch((e) => toast(e.message));
        if (lastCode?.kod === b.dataset.cancel) (lastCode = null), (el.querySelector('#acc-code').innerHTML = '');
        loadOwnerLists(el);
      })
    );
  } catch (e) {
    box.innerHTML = `<div class="item hint">${esc(e.offline ? 'Brak internetu — lista pojawi się po połączeniu.' : e.message)}</div>`;
  }
}

function bind(el) {
  const login = el.querySelector('#acc-login');
  if (login) {
    let mode = 'in';
    login.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => (mode = b.dataset.mode)));
    login.addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = new FormData(login);
      const btn = login.querySelector(`[data-mode="${mode}"]`);
      busy(btn, true);
      msg(el, '');
      try {
        if (mode === 'up') {
          const u = await Y.signUp(f.get('email'), f.get('password'));
          if (!u) {
            busy(btn, false);
            return msg(el, 'Konto założone. Kliknij link w e-mailu (sprawdź też SPAM), potem wróć tu i zaloguj się.', true);
          }
          await afterLogin(u, el);
        } else {
          const u = await Y.signIn(f.get('email'), f.get('password'));
          await afterLogin(u, el);
        }
      } catch (err) {
        busy(btn, false);
        msg(el, err.message);
      }
    });
  }
  const on = (act, fn) => el.querySelector(`[data-act-acc="${act}"]`)?.addEventListener('click', fn);
  on('reset', async () => {
    const email = el.querySelector('[name=email]')?.value;
    if (!email) return msg(el, 'Wpisz najpierw e-mail.');
    try {
      await Y.resetPassword(email);
      msg(el, 'Wysłano e-mail z linkiem do zmiany hasła.', true);
    } catch (e) {
      msg(el, e.message);
    }
  });
  on('create', async (e) => {
    const btn = e.currentTarget;
    busy(btn, true);
    try {
      await Y.createAndUpload(pendingUser, `Planer ${state.settings.name || 'Ady'}`);
      pendingUser = null;
      toast('Planer w chmurze utworzony — dane są wysyłane ✓');
      window.dispatchEvent(new Event('rerender'));
    } catch (err) {
      busy(btn, false);
      msg(el, err.message);
    }
  });
  el.querySelector('#acc-join')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const code = new FormData(e.target).get('code');
    const btn = e.target.querySelector('button');
    if (state.clients.length && !(await confirmSheet('Dołączyć do planera?', `Dane na tym urządzeniu (${state.clients.length} klientów) zostaną zastąpione danymi z planera, do którego dołączasz.`, 'Dołącz'))) return;
    busy(btn, true);
    try {
      const r = await Y.joinWithCode(pendingUser, code);
      pendingUser = null;
      toast(`Dołączono jako: ${ROLE[r.rola]} ✓`);
      location.hash = '#dzis';
    } catch (err) {
      busy(btn, false);
      msg(el, err.message);
    }
  });
  on('logout-pending', async () => {
    await Y.signOut({ wipe: false });
    pendingUser = null;
    renderAccount(el);
  });
  on('logout', async () => {
    const owner = Y.getInfo()?.role === 'wlasciciel';
    const pend = Y.getStatus().pending;
    if (
      !(await confirmSheet(
        'Wylogować?',
        `${pend ? `<b>Uwaga: ${pend} zmian jeszcze nie wysłano</b> — połącz się z internetem przed wylogowaniem.<br><br>` : ''}Dane ${owner ? 'zostaną w chmurze, a' : 'planera'} znikną z tego urządzenia. Po ponownym zalogowaniu wrócą.`,
        'Wyloguj',
        true
      ))
    )
      return;
    await Y.signOut({ wipe: true });
    toast('Wylogowano');
    window.dispatchEvent(new Event('rerender'));
  });
  on('sync', () => Y._debug.syncNow({ full: true }).then(() => renderAccount(el)));
  el.querySelector('#acc-notify')?.addEventListener('change', (e) => {
    localStorage.setItem('planerAdy.notifyMe', e.target.checked ? '1' : '0');
    toast(e.target.checked ? 'Przypomnienia włączone na tym urządzeniu' : 'Przypomnienia wyłączone na tym urządzeniu');
  });
  el.querySelectorAll('[name=irole]').forEach((r) => r.addEventListener('change', () => (el.querySelector('#acc-role-desc').textContent = ROLE_DESC[r.value])));
  on('invite', async (e) => {
    const rola = el.querySelector('[name=irole]:checked').value;
    const btn = e.currentTarget;
    busy(btn, true);
    try {
      const kod = await Y.invite(rola);
      lastCode = { kod, rola };
      el.querySelector('#acc-code').innerHTML = codeHTML(lastCode);
      bindShare(el);
      loadOwnerLists(el);
    } catch (err) {
      msg(el, err.message);
    }
    busy(btn, false);
  });
  bindShare(el);
  if (Y.isLinked() && Y.getInfo().role === 'wlasciciel') loadOwnerLists(el);
}

function bindShare(el) {
  el.querySelector('[data-act-acc="share-code"]')?.addEventListener('click', async (e) => {
    const kod = e.currentTarget.dataset.code;
    const text = `Zaproszenie do Planera Ady 🏊\n1. Otwórz ${location.origin + location.pathname}\n2. Ustawienia → Załóż konto\n3. „Mam kod zaproszenia”: ${kod}`;
    if (navigator.share) {
      try {
        await navigator.share({ text });
        return;
      } catch (err) {
        if (err.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      toast('Skopiowano zaproszenie — wklej je w SMS lub WhatsApp');
    } catch {
      toast(`Kod: ${kod}`);
    }
  });
}
