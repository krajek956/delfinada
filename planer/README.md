# Planer Ady 🏊 — DELFINADA

Aplikacja do planowania treningów pływania: klienci, grafik tygodniowy, przypomnienia o telefonach,
notatki z zajęć, pakiety lekcji i rozliczenia.

**Adres:** https://www.delfinada.pl/planer/

## Instalacja na telefonie

- **iPhone (Safari):** otwórz adres → *Udostępnij* (kwadrat ze strzałką) → *Do ekranu początkowego*.
- **Android (Chrome):** otwórz adres → menu ⋮ → *Zainstaluj aplikację*.

Po instalacji planer otwiera się jak zwykła aplikacja i działa bez internetu.

## Co potrafi

| Moduł | Co robi |
|---|---|
| **Dziś** | lista „Zadzwoń i potwierdź” (24 h i 12 h przed zajęciami), „Jak poszło?” po zajęciach, plan dnia, alerty: kończące się pakiety, zaległe płatności, lekcje bez notatki, lista oczekujących, kopia zapasowa |
| **Grafik** | tydzień jak tory basenu; wolne okna podświetlone (dotknij → nowe zajęcia); kafelki przeciąga się palcem (przytrzymaj ~0,3 s); „Wolne” szuka terminu dla nowego klienta |
| **Klienci** | baza z wyszukiwarką, lista oczekujących, archiwum; karta klienta: historia treningów z notatkami (co było / postępy / do poprawy), umiejętności, pakiety (karnet do odhaczania), wpłaty i saldo, stałe terminy |
| **Kasa** | wpłaty w miesiącu, wartość zajęć, dłużnicy z szybką wpłatą, wykres 6 miesięcy |

- **Stałe terminy** — np. „wtorek 16:00 co tydzień” wypełniają grafik same.
- **Pakiety** — lekcja oznaczona jako „Odbyta” odhacza się w pakiecie automatycznie.
- **SMS / WhatsApp** — przypomnienie z gotowym tekstem (szablon w Ustawieniach).
- **Cofnij** — każdą zmianę można cofnąć z dymka na dole ekranu.

## Przypomnienia — jak działają

1. **W aplikacji:** ekran *Dziś* i znaczek na ikonie pokazują, do kogo trzeba zadzwonić.
2. **Powiadomienia:** po włączeniu w Ustawieniach planer powiadamia, gdy jest otwarty lub działa w tle
   (Android po instalacji sprawdza też okresowo w tle; iPhone wymaga instalacji na ekranie początkowym, iOS 16.4+).
3. **Kalendarz telefonu (najpewniejsze):** *Do kalendarza* eksportuje zajęcia z alarmami 24 h i 12 h —
   telefon przypomni nawet przy zamkniętej aplikacji. Po większych zmianach w grafiku wyeksportuj ponownie.

## Dane, synchronizacja i prywatność

- **Bez konta:** dane są zapisane wyłącznie na urządzeniu. Warto raz w tygodniu zrobić
  **kopię zapasową** (Ustawienia → Zapisz kopię).
- **Z kontem (synchronizacja):** dane są też w chmurze (Supabase, serwer w UE), widoczne na kilku
  urządzeniach i u zaproszonych osób (role: *pomocnik* i *podgląd*). Działa offline: zmiany wysyłają
  się same po powrocie internetu. Jednorazowe włączenie po stronie Supabase opisuje
  [`backend/README-planer.md`](../backend/README-planer.md).

## Technicznie

Czysty HTML/CSS/JS (moduły ES), bez budowania. PWA z service workerem (`sw.js`) w zakresie `/planer/`.
Czcionki (Big Shoulders Display, Instrument Sans) dołączone lokalnie w `fonts/`.

```
planer/
  index.html, app.css, manifest.webmanifest, sw.js
  js/   main.js (start, routing, przypomnienia) · store.js (dane, logika, uprawnienia) · week.js (grafik)
        views.js (pozostałe ekrany) · sheets.js (formularze) · ics.js (kalendarz) · ui.js · util.js
        sync.js (synchronizacja) · backend.js (Supabase) · account.js (konto, zaproszenia) · config.js
  vendor/supabase.js (supabase-js 2.74.0, lokalnie — działa offline)
  icons/, fonts/
```
