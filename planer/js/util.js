// Drobne narzędzia: daty, formatowanie, escapowanie.

export const pad = (n) => String(n).padStart(2, '0');
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

export const DAYS_SHORT = ['ND', 'PN', 'WT', 'ŚR', 'CZ', 'PT', 'SB'];
export const DAYS_LONG = ['niedziela', 'poniedziałek', 'wtorek', 'środa', 'czwartek', 'piątek', 'sobota'];
export const MONTHS = ['stycznia', 'lutego', 'marca', 'kwietnia', 'maja', 'czerwca', 'lipca', 'sierpnia', 'września', 'października', 'listopada', 'grudnia'];
export const MONTHS_NOM = ['Styczeń', 'Luty', 'Marzec', 'Kwiecień', 'Maj', 'Czerwiec', 'Lipiec', 'Sierpień', 'Wrzesień', 'Październik', 'Listopad', 'Grudzień'];

export const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const hm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
export const today = () => ymd(new Date());

export function parseDate(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}
export function at(dateStr, time = '00:00') {
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = time.split(':').map(Number);
  return new Date(y, m - 1, d, hh, mm);
}
export function addDays(dateStr, n) {
  const d = parseDate(dateStr);
  d.setDate(d.getDate() + n);
  return ymd(d);
}
export function weekStart(dateStr) {
  const d = parseDate(dateStr);
  const wd = (d.getDay() + 6) % 7; // pn = 0
  d.setDate(d.getDate() - wd);
  return ymd(d);
}
/** dzień tygodnia 1 = pn … 7 = nd */
export const isoWeekday = (dateStr) => ((parseDate(dateStr).getDay() + 6) % 7) + 1;

export const toMin = (t) => {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
};
export const fromMin = (m) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;

export function fmtDate(dateStr, { weekday = true, year = false } = {}) {
  const d = parseDate(dateStr);
  let s = `${d.getDate()} ${MONTHS[d.getMonth()]}`;
  if (year) s += ` ${d.getFullYear()}`;
  if (weekday) s = `${DAYS_LONG[d.getDay()]}, ${s}`;
  return s;
}
export function relDay(dateStr) {
  const t = today();
  if (dateStr === t) return 'dziś';
  if (dateStr === addDays(t, 1)) return 'jutro';
  if (dateStr === addDays(t, -1)) return 'wczoraj';
  if (dateStr === addDays(t, 2)) return 'pojutrze';
  const d = parseDate(dateStr);
  return `${DAYS_SHORT[d.getDay()].toLowerCase()} ${d.getDate()}.${pad(d.getMonth() + 1)}`;
}
export function inHours(date) {
  const h = (date - Date.now()) / 36e5;
  if (h < 0) return 'minęło';
  if (h < 1) return `za ${Math.max(1, Math.round(h * 60))} min`;
  return `za ${Math.round(h)} h`;
}

export const money = (n) =>
  (Math.round(n * 100) / 100).toLocaleString('pl-PL', { minimumFractionDigits: 0, maximumFractionDigits: 2 }) + ' zł';

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

export const initials = (name) =>
  String(name || '?')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('');
export const firstName = (name) => String(name || '').trim().split(/\s+/)[0] || '';

export function plural(n, one, few, many) {
  const a = Math.abs(n);
  if (a === 1) return one;
  const l = a % 10, t = a % 100;
  if (l >= 2 && l <= 4 && (t < 12 || t > 14)) return few;
  return many;
}

/** Numer telefonu do linków tel:/sms:/wa.me */
export function telHref(phone) {
  return 'tel:' + String(phone || '').replace(/[^\d+]/g, '');
}
export function waNumber(phone) {
  let p = String(phone || '').replace(/[^\d]/g, '');
  if (p.length === 9) p = '48' + p; // polski numer bez kierunkowego
  return p;
}
export function smsHref(phone, body) {
  const num = String(phone || '').replace(/[^\d+]/g, '');
  const ios = /iPad|iPhone|iPod|Macintosh/.test(navigator.userAgent) && 'ontouchend' in document;
  return `sms:${num}${ios ? '&' : '?'}body=${encodeURIComponent(body)}`;
}
