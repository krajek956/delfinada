// Eksport do kalendarza telefonu (.ics) z alarmami 24 h i 12 h przed zajęciami.
// Kalendarz w iPhonie i Androidzie przypomni o telefonie nawet przy zamkniętej aplikacji.

import { state, client, lessonStart, lessonEnd } from './store.js';

const z = (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const escTxt = (s) => String(s || '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1');

// RFC 5545: linie max 75 oktetów
function fold(line) {
  const bytes = new TextEncoder().encode(line);
  if (bytes.length <= 75) return line;
  const out = [];
  let cur = '';
  let len = 0;
  for (const ch of line) {
    const n = new TextEncoder().encode(ch).length;
    if (len + n > (out.length ? 74 : 75)) {
      out.push(cur);
      cur = '';
      len = 0;
    }
    cur += ch;
    len += n;
  }
  out.push(cur);
  return out.join('\r\n ');
}

export function buildICS(lessons) {
  const hours = state.settings.remind;
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//DELFINADA//Planer Ady//PL',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:Planer Ady — zajęcia',
  ];
  const stamp = z(new Date());
  for (const l of lessons) {
    const c = client(l.clientId);
    if (!c) continue;
    const desc = [
      c.guardian ? `Kontakt: ${c.guardian}` : '',
      c.phone ? `Telefon: ${c.phone}` : '',
      'Zadzwoń i potwierdź zajęcia.',
      c.goal ? `Cel: ${c.goal}` : '',
    ]
      .filter(Boolean)
      .join('\n');
    lines.push(
      'BEGIN:VEVENT',
      `UID:${l.id}@planer.delfinada.pl`,
      `DTSTAMP:${stamp}`,
      `DTSTART:${z(lessonStart(l))}`,
      `DTEND:${z(lessonEnd(l))}`,
      `SUMMARY:${escTxt('🏊 ' + c.name)}`,
      `LOCATION:${escTxt(l.loc)}`,
      `DESCRIPTION:${escTxt(desc)}`,
      'STATUS:CONFIRMED'
    );
    for (const h of hours) {
      lines.push(
        'BEGIN:VALARM',
        'ACTION:DISPLAY',
        `TRIGGER:-PT${h}H`,
        `DESCRIPTION:${escTxt(`☎ Potwierdź zajęcia (za ${h} h): ${c.name}${c.phone ? ", tel. " + c.phone : ""}`)}`,
        'END:VALARM'
      );
    }
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}

/** Udostępnij plik (telefon) albo pobierz (komputer). */
export async function shareFile(text, filename, mime) {
  const file = new File([text], filename, { type: mime });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: filename });
      return 'shared';
    } catch (e) {
      if (e.name === 'AbortError') return 'aborted';
    }
  }
  const url = URL.createObjectURL(file);
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return 'downloaded';
}
