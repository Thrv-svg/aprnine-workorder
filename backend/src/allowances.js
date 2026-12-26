// Uang makan & bonus kehadiran, dihitung dari jam upload pekerjaan (jobs.submitted_at, WIB).
//
// 1 shift = 1 hari kerja:
//   - shift siang: tanggal upload.
//   - shift malam: Minggu malam -> Senin subuh dihitung hari Senin, jadi upload mulai jam 18:00
//     dihitung hari besoknya.
// Karyawan tukar shift tiap minggu, jadi shift tidak diatur manual: dibaca dari jam upload minggu itu.
//
// Yang dihitung cuma hari yang pekerjaannya sudah diverifikasi owner (harinya tetap hari upload).
// Uang makan = hari kerja x nominal per hari, maksimal 6 hari per minggu (Senin-Minggu).
// Bonus      = kalau masuk penuh Senin-Sabtu.
// Pekerjaan yang baru diverifikasi setelah periodenya ditutup tidak hilang: harinya dibayar di periode
// berikutnya sebagai hari susulan, plus bonus minggu itu kalau jadinya penuh. Hari yang sudah dibayar
// dicatat di attendance_days supaya tidak dobel.
import { addDays, weekOf } from './lib/dates.js';

export const FULL_WEEK_DAYS = 6;

const MORNING = 8; // sebelum jam 08:00 = dini hari, ciri shift malam
const EVENING = 18; // mulai jam 18:00 = bisa lembur shift siang, bisa awal shift malam
const LATE_LOOKBACK_DAYS = 8 * 7; // seberapa jauh ke belakang upload susulan dicek

const weekStart = (day) => weekOf(day).start;
const isSunday = (day) => new Date(`${day}T00:00:00Z`).getUTCDay() === 0;
const countWorkdays = (days) => new Set(days.filter((d) => !isSunday(d))).size;
const wibMidnight = (day) => new Date(`${day}T00:00:00+07:00`);

function groupBy(rows, keyOf) {
  const groups = new Map();
  for (const row of rows) {
    const key = keyOf(row);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  return groups;
}

// Shift malam = upload dini hari lebih banyak daripada upload siang. Kalau tidak kelihatan dari situ
// (misalnya cuma upload di atas jam 18:00), pakai shift yang hari Senin-Sabtunya lebih banyak,
// karena tidak ada shift yang jatuh di hari Minggu.
function isNightShift(uploads) {
  const dawn = uploads.filter((u) => u.hour < MORNING).length;
  const daytime = uploads.filter((u) => u.hour >= MORNING && u.hour < EVENING).length;
  if (dawn !== daytime) return dawn > daytime;
  return countWorkdays(uploads.map((u) => u.nightDay)) > countWorkdays(uploads.map((u) => u.day));
}

// Hari kerja (YYYY-MM-DD, urut) dari semua upload satu karyawan: [{ day, hour, verified }] menurut WIB.
// Upload yang belum diverifikasi tidak dapat hari, tapi tetap ikut dipakai untuk membaca shift supaya
// shift-nya tidak berubah-ubah selama owner memverifikasi satu per satu.
export function workdaysOf(uploads) {
  const dated = uploads.map((u) => ({
    ...u,
    nightDay: u.hour >= EVENING ? addDays(u.day, 1) : u.day,
  }));
  const days = new Set();
  // Dikelompokkan memakai nightDay: upload Minggu malam sudah termasuk minggu berikutnya.
  for (const week of groupBy(dated, (u) => weekStart(u.nightDay)).values()) {
    const night = isNightShift(week);
    for (const u of week) if (u.verified) days.add(night ? u.nightDay : u.day);
  }
  return [...days].sort();
}

// Hari yang dibayar sekarang: belum pernah dibayar dan minggunya belum sampai 6 hari.
function payableDays(days, paid) {
  const perWeek = new Map();
  const take = (day) => perWeek.set(weekStart(day), (perWeek.get(weekStart(day)) || 0) + 1);
  paid.forEach(take);
  return days.filter((day) => {
    if (paid.has(day) || (perWeek.get(weekStart(day)) || 0) >= FULL_WEEK_DAYS) return false;
    take(day);
    return true;
  });
}

function summarize({ days, paid, bonusWeeks }, { start, settings }) {
  const present = days.filter((d) => d >= start);
  const payable = payableDays(days, paid);
  const late = payable.filter((d) => d < start);
  const isFull = (week) => countWorkdays(days.filter((d) => weekStart(d) === week)) >= FULL_WEEK_DAYS;
  // Minggu ini, ditambah minggu lama yang baru lengkap karena upload susulan dan belum dapat bonus.
  const lateWeeks = [...new Set(late.map(weekStart))].filter((week) => !bonusWeeks.has(week));
  const bonuses = [start, ...lateWeeks].filter(isFull).length;
  return {
    present, // semua hari masuk di periode ini
    days: payable, // hari yang dibayar di periode ini (termasuk susulan)
    meal_days: payable.length,
    late_days: late.length,
    workdays: countWorkdays(present),
    meal_amount: payable.length * settings.meal_allowance,
    bonus_amount: bonuses * settings.attendance_bonus,
  };
}

export const emptyAllowance = () => ({
  present: [],
  days: [],
  meal_days: 0,
  late_days: 0,
  workdays: 0,
  meal_amount: 0,
  bonus_amount: 0,
});

// Rincian uang makan & bonus per karyawan untuk periode [start, end] yang belum ditutup, ditambah
// hari susulan dari periode lama yang sudah ditutup. Hasil: Map user_id -> rincian.
export async function computeAllowances(conn, { start, end, settings, userId }) {
  const lookback = addDays(start, -LATE_LOOKBACK_DAYS);
  const from = lookback > settings.allowance_start ? lookback : settings.allowance_start;
  const onlyUser = userId ? 'AND user_id = ?' : '';
  const userParam = userId ? [userId] : [];

  // Diambil sampai minggu sesudahnya: shift untuk upload Minggu malam baru kelihatan dari situ.
  const [uploads] = await conn.query(
    `SELECT user_id, status = 'selesai' AS verified,
            DATE_FORMAT(submitted_at + INTERVAL 7 HOUR, '%Y-%m-%d') AS day,
            HOUR(submitted_at + INTERVAL 7 HOUR) AS hour
     FROM jobs
     WHERE status <> 'ditolak' AND submitted_at >= ? AND submitted_at < ? ${onlyUser}`,
    [wibMidnight(addDays(from, -1)), wibMidnight(addDays(end, 8)), ...userParam]
  );
  const [paidDays] = await conn.query(
    `SELECT user_id, work_day FROM attendance_days WHERE work_day BETWEEN ? AND ? ${onlyUser}`,
    [from, end, ...userParam]
  );
  const [closed] = await conn.query(
    'SELECT start_date, end_date FROM payroll_periods WHERE end_date >= ? AND end_date < ?',
    [from, start]
  );
  const [bonuses] = await conn.query(
    `SELECT pp.user_id, pr.start_date
     FROM payroll_payments pp JOIN payroll_periods pr ON pr.id = pp.period_id
     WHERE pp.bonus_amount > 0 AND pr.end_date >= ? AND pr.end_date < ? ${onlyUser}`,
    [from, start, ...userParam]
  );

  const isClosed = (day) => closed.some((p) => day >= p.start_date && day <= p.end_date);
  const paidByUser = groupBy(paidDays, (r) => r.user_id);
  const bonusByUser = groupBy(bonuses, (r) => r.user_id);
  const result = new Map();
  for (const [id, list] of groupBy(uploads, (u) => u.user_id)) {
    const info = summarize(
      {
        days: workdaysOf(list).filter((d) => d >= from && d <= end && (d >= start || isClosed(d))),
        paid: new Set((paidByUser.get(id) || []).map((r) => r.work_day)),
        bonusWeeks: new Set((bonusByUser.get(id) || []).map((r) => r.start_date)),
      },
      { start, settings }
    );
    if (info.present.length || info.days.length) result.set(id, info);
  }
  return result;
}

// Periode yang sudah ditutup: jumlah hari susulan yang ikut dibayar di periode itu
// (pp = payroll_payments, pr = payroll_periods).
export const LATE_DAYS_SQL = `(
  SELECT COUNT(*) FROM attendance_days a
  WHERE a.period_id = pp.period_id AND a.user_id = pp.user_id AND a.work_day < pr.start_date
)`;

// Tandai hari-hari ini sudah dibayar lewat periode `periodId`.
export async function claimDays(conn, periodId, allowances) {
  const rows = [];
  for (const [userId, info] of allowances) {
    for (const day of info.days) rows.push([userId, day, periodId]);
  }
  if (rows.length) {
    await conn.query('INSERT INTO attendance_days (user_id, work_day, period_id) VALUES ?', [rows]);
  }
}
