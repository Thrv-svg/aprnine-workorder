// Periode gaji = minggu Senin-Minggu menurut WIB. Tanggal berupa string 'YYYY-MM-DD'.
import { formatPeriod } from './format';

const toUtc = (dateStr) => new Date(`${dateStr}T00:00:00Z`);

export function todayWIB() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
}

export function addDays(dateStr, days) {
  const d = toUtc(dateStr);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function weekOf(dateStr = todayWIB()) {
  const day = toUtc(dateStr).getUTCDay();
  const start = addDays(dateStr, day === 0 ? -6 : 1 - day);
  const end = addDays(start, 6);
  return { start, end, label: formatPeriod(start, end) };
}

// Daftar minggu terbaru (minggu ini dulu) untuk pilihan periode.
export function recentWeeks(count = 26) {
  const current = weekOf();
  return Array.from({ length: count }, (_, i) => weekOf(addDays(current.start, -7 * i)));
}
