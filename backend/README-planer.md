# Planer Ady — włączenie synchronizacji w chmurze ☁🐬

Synchronizacja korzysta z **tego samego projektu Supabase**, co aplikacja dla rodziców.
Wszystko robisz w przeglądarce, zajmie to ok. 10 minut. Robi się to **raz**.

## Krok 1 — utwórz tabele planera

1. Wejdź na **https://supabase.com** → projekt `delfinada`.
2. Menu po lewej → **SQL Editor** → **New query**.
3. Wklej całą zawartość pliku [`schema-planer.sql`](schema-planer.sql) i kliknij **Run**.
4. Powinno pojawić się „Success”. (Komunikaty typu *NOTICE … does not exist, skipping* są w porządku.)

To tworzy osobne tabele `planer_*`. Nie zmienia niczego w aplikacji dla rodziców.
Plik można bezpiecznie uruchomić ponownie, np. po aktualizacji.

## Krok 2 — adres powrotu z e-maili

Linki z e-maili (potwierdzenie konta, reset hasła) muszą wracać do planera.

1. **Authentication** → **URL Configuration**.
2. W **Redirect URLs** kliknij **Add URL** i dodaj:
   ```
   https://www.delfinada.pl/planer/
   ```
3. **Save**.

> Jeśli w projekcie wyłączone jest *Confirm email* (zalecane w `README.md`), konto działa od razu
> po założeniu, bez klikania w link.

## Krok 3 — sprawdź „na żywo” (Realtime)

SQL z kroku 1 sam dodaje tabelę do Realtime. Sprawdź to tak:
**Database** → **Publications** → `supabase_realtime` → na liście powinna być tabela **planer_rows**.
Jeśli jej nie ma, włącz przełącznik przy `planer_rows`.

Bez Realtime synchronizacja też działa, tylko zmiany pojawiają się co ~20 s zamiast od razu.

## Krok 4 — Ada zakłada planer w chmurze

Na telefonie Ady, w zainstalowanym planerze:

1. **Ustawienia** (zębatka na ekranie *Dziś*) → **Konto i synchronizacja**.
2. Wpisz e-mail i hasło → **Załóż konto** (a jeśli konto już jest — **Zaloguj**).
3. **To mój planer (Ada)** → **Utwórz planer w chmurze**.
   Wszystko, co Ada ma już w telefonie, zostanie wysłane do chmury.
4. **Zaproś osobę** → *Pomocnik* → **Utwórz kod zaproszenia** → **Wyślij kod** (SMS/WhatsApp).

## Krok 5 — pomocnik dołącza

Na swoim telefonie:

1. Otwórz **https://www.delfinada.pl/planer/** i zainstaluj (Safari: *Udostępnij → Do ekranu początkowego*;
   Chrome: *⋮ → Zainstaluj aplikację*).
2. **Ustawienia** → **Załóż konto** (własny e-mail i hasło).
3. **Mam kod zaproszenia** → wpisz kod od Ady → **Dołącz**.

Gotowe: grafik, klienci i rozliczenia są widoczne u obu osób, a zmiany pojawiają się po 1–2 sekundach.

## Role

| | Ada (właścicielka) | Pomocnik | Podgląd |
|---|:-:|:-:|:-:|
| oglądanie wszystkiego | ✓ | ✓ | ✓ |
| dodawanie i edycja: klienci, zajęcia, notatki, wpłaty, pakiety | ✓ | ✓ | — |
| usuwanie czegokolwiek | ✓ | — | — |
| zmiana stałego terminu „na wszystkie kolejne tygodnie” | ✓ | — | — |
| ustawienia planera (godziny, ceny, szablon SMS) | ✓ | — | — |
| zapraszanie i odbieranie dostępu | ✓ | — | — |

- Uprawnienia pilnuje **baza danych** (Row Level Security), nie tylko aplikacja.
- Przy wpłatach i notatkach widać, kto je wpisał.
- Przypomnienia „zadzwoń do klienta” domyślnie dostaje tylko Ada. Każdy może to zmienić na swoim
  urządzeniu (Ustawienia → Konto → *Przypomnienia o telefonach na tym urządzeniu*).
- Ada może w każdej chwili **odebrać dostęp** (Ustawienia → Osoby z dostępem). Dane znikają wtedy
  z telefonu tej osoby przy najbliższej synchronizacji.

## Jak to działa (dla ciekawych)

- Każdy rekord (klient, lekcja, wpłata…) to jeden wiersz w `planer_rows` z treścią w JSON.
- Zmiany zapisują się najpierw w telefonie, więc planer działa bez internetu (np. na basenie).
  W tle są wysyłane, a po powrocie zasięgu wszystko się wyrównuje.
- Usunięcie oznacza rekord jako `deleted = true`, dzięki czemu inne urządzenia też się o nim dowiadują.
- Lekcje ze stałych terminów każde urządzenie generuje samo, pod tym samym identyfikatorem.
  Do chmury trafiają dopiero, gdy coś w nich zmienisz (status, notatka, przesunięcie).
- Konto w planerze to zwykłe konto Supabase. Trigger z aplikacji dla rodziców założy mu profil
  z rolą `rodzic`, ale na nic to nie wpływa: dane planera są w osobnych tabelach z własnymi uprawnieniami.
