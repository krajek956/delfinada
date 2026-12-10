-- =============================================================
--  PLANER ADY — synchronizacja w chmurze (Supabase / PostgreSQL)
--  Uruchom w: Supabase → SQL Editor → New query → wklej całość → Run
--  Można uruchamiać wielokrotnie (bezpieczne ponowne wykonanie).
--
--  Model:
--   • planer_workspaces — planer (jeden na właścicielkę, np. Adę)
--   • planer_members    — kto ma dostęp i z jaką rolą:
--        wlasciciel — wszystko, łącznie z usuwaniem i ustawieniami
--        pomocnik   — dodaje i edytuje (klienci, zajęcia, wpłaty, pakiety), NIE usuwa
--        podglad    — tylko odczyt
--   • planer_invites    — jednorazowe kody zaproszeń (ważne 7 dni)
--   • planer_rows       — dane planera: jeden wiersz = jeden rekord (klient, lekcja,
--                         stały termin, pakiet, wpłata, ustawienia), treść w JSON.
--                         Usuwanie jest „miękkie” (deleted = true), żeby inne
--                         urządzenia dowiedziały się o nim przy synchronizacji.
--  Bezpieczeństwo: Row Level Security — dane widzą wyłącznie członkowie planera.
-- =============================================================

create extension if not exists "pgcrypto";

-- ---------- tabele ----------
create table if not exists public.planer_workspaces (
  id         uuid primary key default gen_random_uuid(),
  nazwa      text not null default 'Planer',
  owner_id   uuid not null references auth.users(id) on delete cascade,
  utworzono  timestamptz not null default now()
);
create unique index if not exists planer_workspaces_owner on public.planer_workspaces(owner_id);

create table if not exists public.planer_members (
  workspace_id uuid not null references public.planer_workspaces(id) on delete cascade,
  user_id      uuid not null references auth.users(id) on delete cascade,
  rola         text not null check (rola in ('wlasciciel','pomocnik','podglad')),
  email        text,
  dodano       timestamptz not null default now(),
  primary key (workspace_id, user_id)
);
create index if not exists planer_members_user on public.planer_members(user_id);

create table if not exists public.planer_invites (
  kod          text primary key,
  workspace_id uuid not null references public.planer_workspaces(id) on delete cascade,
  rola         text not null check (rola in ('pomocnik','podglad')),
  utworzono    timestamptz not null default now(),
  wygasa       timestamptz not null default now() + interval '7 days',
  uzyty        timestamptz,
  uzyty_przez  uuid references auth.users(id) on delete set null
);

create table if not exists public.planer_rows (
  workspace_id uuid not null references public.planer_workspaces(id) on delete cascade,
  id           text not null,
  kind         text not null check (kind in ('client','series','lesson','package','payment','settings')),
  data         jsonb not null,
  deleted      boolean not null default false,
  updated_at   timestamptz not null default now(),
  updated_by   uuid,
  primary key (workspace_id, id)
);
create index if not exists planer_rows_sync on public.planer_rows(workspace_id, updated_at);

-- ---------- funkcje pomocnicze ----------
-- Rola zalogowanej osoby w danym planerze (null = brak dostępu)
create or replace function public.planer_rola(ws uuid)
returns text language sql stable security definer set search_path = public as $$
  select rola from public.planer_members where workspace_id = ws and user_id = auth.uid();
$$;

-- Utwórz planer dla zalogowanej osoby (lub zwróć istniejący) — zostaje właścicielką
create or replace function public.planer_utworz(p_nazwa text default 'Planer')
returns uuid language plpgsql security definer set search_path = public as $$
declare ws uuid;
begin
  if auth.uid() is null then
    raise exception 'Musisz być zalogowana/zalogowany' using errcode = '42501';
  end if;
  select w.id into ws from public.planer_workspaces w where w.owner_id = auth.uid();
  if ws is null then
    insert into public.planer_workspaces (nazwa, owner_id)
    values (coalesce(nullif(trim(p_nazwa), ''), 'Planer'), auth.uid())
    returning id into ws;
  end if;
  insert into public.planer_members (workspace_id, user_id, rola, email)
  values (ws, auth.uid(), 'wlasciciel', (select u.email from auth.users u where u.id = auth.uid()))
  on conflict (workspace_id, user_id) do update set rola = 'wlasciciel';
  return ws;
end;
$$;

-- Wygeneruj jednorazowy kod zaproszenia (tylko właścicielka)
create or replace function public.planer_zapros(p_ws uuid, p_rola text default 'pomocnik')
returns text language plpgsql security definer set search_path = public as $$
declare
  abc constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';  -- bez mylących 0/O, 1/I
  k text;
  b bytea;
begin
  if public.planer_rola(p_ws) is distinct from 'wlasciciel' then
    raise exception 'Tylko właścicielka planera może zapraszać' using errcode = '42501';
  end if;
  if p_rola not in ('pomocnik','podglad') then
    raise exception 'Nieznana rola: %', p_rola;
  end if;
  loop
    b := gen_random_bytes(8);
    k := '';
    for i in 0..7 loop
      k := k || substr(abc, (get_byte(b, i) % length(abc)) + 1, 1);
    end loop;
    exit when not exists (select 1 from public.planer_invites where kod = k);
  end loop;
  insert into public.planer_invites (kod, workspace_id, rola) values (k, p_ws, p_rola);
  return k;
end;
$$;

-- Dołącz do planera kodem zaproszenia
create or replace function public.planer_dolacz(p_kod text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  inv public.planer_invites%rowtype;
  r text;
begin
  if auth.uid() is null then
    raise exception 'Musisz być zalogowana/zalogowany' using errcode = '42501';
  end if;
  select * into inv from public.planer_invites
  where kod = upper(replace(trim(p_kod), ' ', '')) for update;
  if not found then raise exception 'Nieprawidłowy kod zaproszenia'; end if;
  if inv.uzyty is not null then raise exception 'Ten kod został już wykorzystany'; end if;
  if inv.wygasa < now() then raise exception 'Kod wygasł — poproś o nowy'; end if;

  insert into public.planer_members as m (workspace_id, user_id, rola, email)
  values (inv.workspace_id, auth.uid(), inv.rola, (select u.email from auth.users u where u.id = auth.uid()))
  on conflict (workspace_id, user_id)
    do update set rola = case when m.rola = 'wlasciciel' then 'wlasciciel' else excluded.rola end
  returning m.rola into r;

  update public.planer_invites set uzyty = now(), uzyty_przez = auth.uid() where kod = inv.kod;
  return jsonb_build_object('workspace_id', inv.workspace_id, 'rola', r);
end;
$$;

-- Znacznik czasu i autor zmiany + blokada „wskrzeszania” usuniętych danych przez nie-właściciela
create or replace function public.planer_rows_stamp()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.updated_at := clock_timestamp();
  new.updated_by := auth.uid();
  if tg_op = 'UPDATE' then
    if new.workspace_id <> old.workspace_id or new.id <> old.id then
      raise exception 'Nie można zmienić identyfikatora rekordu' using errcode = '42501';
    end if;
    if old.deleted and not new.deleted
       and public.planer_rola(new.workspace_id) is distinct from 'wlasciciel' then
      raise exception 'Tylko właścicielka może przywrócić usunięte dane' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists planer_rows_stamp on public.planer_rows;
create trigger planer_rows_stamp
  before insert or update on public.planer_rows
  for each row execute function public.planer_rows_stamp();

-- ---------- Row Level Security ----------
alter table public.planer_workspaces enable row level security;
alter table public.planer_members    enable row level security;
alter table public.planer_invites    enable row level security;
alter table public.planer_rows       enable row level security;

-- planery: widzą członkowie, nazwę zmienia właścicielka
drop policy if exists pw_select on public.planer_workspaces;
create policy pw_select on public.planer_workspaces for select
  using (public.planer_rola(id) is not null);
drop policy if exists pw_update on public.planer_workspaces;
create policy pw_update on public.planer_workspaces for update
  using (public.planer_rola(id) = 'wlasciciel');

-- członkowie: widzą się nawzajem; właścicielka zmienia role i odbiera dostęp; każdy może sam odejść
drop policy if exists pm_select on public.planer_members;
create policy pm_select on public.planer_members for select
  using (public.planer_rola(workspace_id) is not null);
drop policy if exists pm_update on public.planer_members;
create policy pm_update on public.planer_members for update
  using (public.planer_rola(workspace_id) = 'wlasciciel' and user_id <> auth.uid())
  with check (rola in ('pomocnik','podglad'));
drop policy if exists pm_delete on public.planer_members;
create policy pm_delete on public.planer_members for delete
  using (
    (public.planer_rola(workspace_id) = 'wlasciciel' and user_id <> auth.uid())
    or (user_id = auth.uid() and rola <> 'wlasciciel')
  );

-- zaproszenia: widzi i usuwa właścicielka (tworzenie tylko przez planer_zapros)
drop policy if exists pi_select on public.planer_invites;
create policy pi_select on public.planer_invites for select
  using (public.planer_rola(workspace_id) = 'wlasciciel');
drop policy if exists pi_delete on public.planer_invites;
create policy pi_delete on public.planer_invites for delete
  using (public.planer_rola(workspace_id) = 'wlasciciel');

-- dane: odczyt — członkowie; zapis — właścicielka (wszystko) i pomocnik (bez usuwania i ustawień)
drop policy if exists pr_select on public.planer_rows;
create policy pr_select on public.planer_rows for select
  using (public.planer_rola(workspace_id) is not null);
drop policy if exists pr_insert on public.planer_rows;
create policy pr_insert on public.planer_rows for insert
  with check (
    case public.planer_rola(workspace_id)
      when 'wlasciciel' then true
      when 'pomocnik'   then not deleted and kind <> 'settings'
      else false
    end
  );
drop policy if exists pr_update on public.planer_rows;
create policy pr_update on public.planer_rows for update
  using (public.planer_rola(workspace_id) in ('wlasciciel','pomocnik'))
  with check (
    case public.planer_rola(workspace_id)
      when 'wlasciciel' then true
      when 'pomocnik'   then not deleted and kind <> 'settings'
      else false
    end
  );
-- brak polityki DELETE: wierszy nie usuwa się fizycznie (tylko deleted = true)

-- ---------- uprawnienia ----------
revoke all on public.planer_workspaces, public.planer_members, public.planer_invites, public.planer_rows from anon;
grant select, update          on public.planer_workspaces to authenticated;
grant select, update, delete  on public.planer_members    to authenticated;
grant select, delete          on public.planer_invites    to authenticated;
grant select, insert, update  on public.planer_rows       to authenticated;

revoke execute on function public.planer_rola(uuid), public.planer_utworz(text),
  public.planer_zapros(uuid, text), public.planer_dolacz(text) from public, anon;
grant execute on function public.planer_rola(uuid), public.planer_utworz(text),
  public.planer_zapros(uuid, text), public.planer_dolacz(text) to authenticated;

-- ---------- zmiany na żywo (Realtime) ----------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables
                     where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'planer_rows') then
    execute 'alter publication supabase_realtime add table public.planer_rows';
  end if;
end $$;
