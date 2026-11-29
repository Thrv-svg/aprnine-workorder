// Tanggal berupa string 'YYYY-MM-DD'. Periode gaji = minggu Senin-Minggu (WIB).
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

const toUtcDate = (dateStr) => new Date(`${dateStr}T00:00:00Z`);
const toDateStr = (date) => date.toISOString().slice(0, 10);

export function todayWIB() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
}

export function isValidDate(value) {
  const str = String(value || '');
  return DATE_RE.test(str) && !Number.isNaN(toUtcDate(str).getTime()) && toDateStr(toUtcDate(str)) === str;
}

export function addDays(dateStr, days) {
  const date = toUtcDate(dateStr);
  date.setUTCDate(date.getUTCDate() + days);
  return toDateStr(date);
}

export function isMonday(dateStr) {
  return toUtcDate(dateStr).getUTCDay() === 1;
}

// Minggu (Senin-Minggu) yang memuat tanggal ini.
export function weekOf(dateStr = todayWIB()) {
  const day = toUtcDate(dateStr).getUTCDay();
  const start = addDays(dateStr, day === 0 ? -6 : 1 - day);
  const end = addDays(start, 6);
  return { start, end, label: periodLabel(start, end) };
}

export function periodLabel(start, end) {
  const s = toUtcDate(start);
  const e = toUtcDate(end);
  const sameMonth = s.getUTCMonth() === e.getUTCMonth() && s.getUTCFullYear() === e.getUTCFullYear();
  const first = sameMonth ? `${s.getUTCDate()}` : `${s.getUTCDate()} ${MONTHS[s.getUTCMonth()]}`;
  return `${first}–${e.getUTCDate()} ${MONTHS[e.getUTCMonth()]} ${e.getUTCFullYear()}`;
}

// Minggu dari query ?start=YYYY-MM-DD (tanggal apa pun dinormalkan ke Senin-nya).
export function weekFromQuery(query) {
  return weekOf(isValidDate(query.start) ? query.start : todayWIB());
}
