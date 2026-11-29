const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

export function formatRupiah(value) {
  return `Rp${Math.round(Number(value || 0)).toLocaleString('id-ID')}`;
}

export function formatNumber(value) {
  return Math.round(Number(value || 0)).toLocaleString('id-ID');
}

// 'YYYY-MM-DD' dibaca sebagai tanggal kalender (tanpa geser zona waktu).
function toDate(value) {
  if (!value) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [y, m, d] = value.split('-').map(Number);
    return new Date(y, m - 1, d);
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatDate(value) {
  const d = toDate(value);
  if (!d) return '-';
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

export function formatDateTime(value) {
  const d = toDate(value);
  if (!d) return '-';
  const time = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  return `${formatDate(value)} ${time}`;
}

export function formatPeriod(start, end) {
  const s = toDate(start);
  const e = toDate(end);
  if (!s || !e) return '-';
  const sameMonth = s.getMonth() === e.getMonth() && s.getFullYear() === e.getFullYear();
  const first = sameMonth ? `${s.getDate()}` : `${s.getDate()} ${MONTHS[s.getMonth()]}`;
  return `${first}–${e.getDate()} ${MONTHS[e.getMonth()]} ${e.getFullYear()}`;
}

export const firstName = (name = '') => name.trim().split(/\s+/)[0] || name;
export const initial = (name = '') => (name.trim()[0] || '?').toUpperCase();
