// Warstwa dostępu do Supabase dla synchronizacji planera.
// Każda funkcja zwraca dane albo rzuca błąd { message, code, permission, offline }.
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';

let sb = null;
let loading = null;

function loadLib() {
  if (window.supabase?.createClient) return Promise.resolve();
  if (!loading) {
    loading = new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = new URL('../vendor/supabase.js', import.meta.url).href;
      s.onload = res;
      s.onerror = () => {
        loading = null;
        rej(Object.assign(new Error('Brak internetu — nie można połączyć z chmurą'), { offline: true }));
      };
      document.head.appendChild(s);
    });
  }
  return loading;
}

async function client() {
  if (sb) return sb;
  await loadLib();
  sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { storageKey: 'planerAdy.auth', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  });
  return sb;
}

function fail(error) {
  const msg = String(error?.message || error || 'Błąd');
  const offline = /fetch|network|Load failed|NetworkError|ERR_/i.test(msg) && !error?.code;
  const permission = error?.code === '42501' || /row-level security|permission denied/i.test(msg);
  const e = new Error(translate(msg));
  Object.assign(e, { code: error?.code, offline, permission });
  throw e;
}

function translate(msg) {
  if (/Invalid login credentials/i.test(msg)) return 'Nieprawidłowy e-mail lub hasło.';
  if (/Email not confirmed/i.test(msg)) return 'Potwierdź adres e-mail (link w wiadomości), potem się zaloguj.';
  if (/User already registered/i.test(msg)) return 'To konto już istnieje — zaloguj się.';
  if (/Password should be at least/i.test(msg)) return 'Hasło musi mieć co najmniej 6 znaków.';
  if (/planer_\w+/.test(msg) && /Could not find|schema cache|does not exist/i.test(msg))
    return 'Baza planera w Supabase nie jest jeszcze przygotowana: trzeba raz uruchomić plik backend/schema-planer.sql (instrukcja: backend/README-planer.md).';
  if (/rate limit/i.test(msg)) return 'Zbyt wiele prób — odczekaj chwilę.';
  if (/fetch|NetworkError|Load failed/i.test(msg)) return 'Brak połączenia z internetem.';
  if (/row-level security|permission denied/i.test(msg)) return 'Brak uprawnień do tej zmiany.';
  return msg;
}

const run = async (q) => {
  let res;
  try {
    res = await q;
  } catch (e) {
    fail(e);
  }
  if (res.error) fail(res.error);
  return res.data;
};

export const supabaseBackend = {
  async session() {
    const c = await client();
    const { data } = await c.auth.getSession();
    const u = data.session?.user;
    return u ? { id: u.id, email: u.email } : null;
  },
  async signIn(email, password) {
    const c = await client();
    const d = await run(c.auth.signInWithPassword({ email, password }));
    return { id: d.user.id, email: d.user.email };
  },
  async signUp(email, password) {
    const c = await client();
    const d = await run(c.auth.signUp({ email, password, options: { emailRedirectTo: location.origin + location.pathname } }));
    return d.session ? { id: d.user.id, email: d.user.email } : null; // null = trzeba potwierdzić e-mail
  },
  async signOut() {
    const c = await client();
    await c.auth.signOut().catch(() => {});
  },
  async resetPassword(email) {
    const c = await client();
    await run(c.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname }));
  },
  async memberships(userId) {
    const c = await client();
    return run(c.from('planer_members').select('workspace_id, rola').eq('user_id', userId));
  },
  async createWorkspace(name) {
    const c = await client();
    return run(c.rpc('planer_utworz', { p_nazwa: name }));
  },
  async join(code) {
    const c = await client();
    return run(c.rpc('planer_dolacz', { p_kod: code }));
  },
  async invite(ws, rola) {
    const c = await client();
    return run(c.rpc('planer_zapros', { p_ws: ws, p_rola: rola }));
  },
  async members(ws) {
    const c = await client();
    return run(c.from('planer_members').select('user_id, email, rola, dodano').eq('workspace_id', ws).order('dodano'));
  },
  async invites(ws) {
    const c = await client();
    return run(
      c.from('planer_invites').select('kod, rola, wygasa').eq('workspace_id', ws).is('uzyty', null).gt('wygasa', new Date().toISOString()).order('utworzono', { ascending: false })
    );
  },
  async cancelInvite(code) {
    const c = await client();
    return run(c.from('planer_invites').delete().eq('kod', code));
  },
  async removeMember(ws, userId) {
    const c = await client();
    return run(c.from('planer_members').delete().eq('workspace_id', ws).eq('user_id', userId));
  },
  async pull(ws, since, offset, limit) {
    const c = await client();
    let q = c.from('planer_rows').select('id, kind, data, deleted, updated_at').eq('workspace_id', ws);
    if (since) q = q.gte('updated_at', since);
    return run(q.order('updated_at').order('id').range(offset, offset + limit - 1));
  },
  async pullIds(ws, ids) {
    const c = await client();
    return run(c.from('planer_rows').select('id, kind, data, deleted, updated_at').eq('workspace_id', ws).in('id', ids));
  },
  async upsert(rows) {
    const c = await client();
    return run(c.from('planer_rows').upsert(rows, { onConflict: 'workspace_id,id' }));
  },
  async softDelete(ws, ids) {
    const c = await client();
    return run(c.from('planer_rows').update({ deleted: true }).eq('workspace_id', ws).in('id', ids));
  },
  subscribe(ws, onRow, onStatus) {
    let ch = null;
    client().then((c) => {
      ch = c
        .channel('planer-' + ws)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'planer_rows', filter: `workspace_id=eq.${ws}` }, (p) => p.new && onRow(p.new))
        .subscribe((st) => onStatus(st === 'SUBSCRIBED'));
    }, () => onStatus(false));
    return () => ch && sb?.removeChannel(ch);
  },
};
