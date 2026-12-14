// Uang makan & bonus kehadiran.
//
// Hari kerja = hari karyawan mengupload pekerjaan (jobs.attendance_date, WIB), menurut shift:
//   - siang: tanggal upload apa adanya.
//   - malam: shift Minggu malam -> Senin subuh dihitung hari Senin. Upload jam 12:00 sampai
//     11:59 besoknya dihitung hari "besok" (tanggal WIB + 12 jam).
// Uang makan  = jumlah hari kerja x nominal per hari (hari Minggu juga dapat).
// Bonus       = kalau masuk penuh Senin-Sabtu (6 hari) di periode itu.
// Upload yang masuk setelah periodenya ditutup tidak hilang: uang makannya ikut periode berikutnya
// (tanpa bonus). Hari yang sudah dibayar dicatat di attendance_days supaya tidak dobel.

export const FULL_WEEK_DAYS = 6;
export const SHIFTS = ['siang', 'malam'];

const WIB_MS = 7 * 3600 * 1000;
const NIGHT_SHIFT_MS = 12 * 3600 * 1000;

// Hari kerja (YYYY-MM-DD) untuk upload pada waktu `now` menurut shift karyawan.
export function attendanceDateFor(shift, now = new Date()) {
  const offset = WIB_MS + (shift === 'malam' ? NIGHT_SHIFT_MS : 0);
  return new Date(now.getTime() + offset).toISOString().slice(0, 10);
}

const isSunday = (day) => new Date(`${day}T00:00:00Z`).getUTCDay() === 0;

// Hari kerja yang belum dibayar untuk periode [start, end]: hari di dalam periode, ditambah hari
// dari periode lama yang sudah ditutup (upload yang telat masuk). Hasil: Map user_id -> [hari].
async function unpaidDays(conn, { start, end, settings, userId }) {
  const params = [settings.allowance_start, end, start, start];
  const [rows] = await conn.query(
    `SELECT DISTINCT j.user_id, j.attendance_date AS day
     FROM jobs j
     LEFT JOIN attendance_days a ON a.user_id = j.user_id AND a.work_day = j.attendance_date
     WHERE j.attendance_date IS NOT NULL AND j.status <> 'ditolak' AND a.user_id IS NULL
       AND j.attendance_date >= ? AND j.attendance_date <= ?
       AND (j.attendance_date >= ? OR EXISTS (
         SELECT 1 FROM payroll_periods p
         WHERE j.attendance_date BETWEEN p.start_date AND p.end_date AND p.end_date < ?
       ))
       ${userId ? 'AND j.user_id = ?' : ''}
     ORDER BY j.user_id, day`,
    userId ? [...params, userId] : params
  );
  const byUser = new Map();
  for (const { user_id: id, day } of rows) {
    if (!byUser.has(id)) byUser.set(id, []);
    byUser.get(id).push(day);
  }
  return byUser;
}

function summarize(days, { start, end, settings }) {
  const inPeriod = days.filter((d) => d >= start && d <= end);
  const workdays = inPeriod.filter((d) => !isSunday(d)).length;
  const fullWeek = workdays >= FULL_WEEK_DAYS;
  return {
    days,
    meal_days: days.length,
    late_days: days.length - inPeriod.length,
    workdays,
    meal_amount: days.length * settings.meal_allowance,
    bonus_amount: fullWeek ? settings.attendance_bonus : 0,
    full_week: fullWeek,
  };
}

// Rincian uang makan & bonus per karyawan untuk periode yang belum ditutup.
export async function computeAllowances(conn, { start, end, settings, userId }) {
  const byUser = await unpaidDays(conn, { start, end, settings, userId });
  const result = new Map();
  for (const [id, days] of byUser) result.set(id, summarize(days, { start, end, settings }));
  return result;
}

export const emptyAllowance = () => ({
  days: [],
  meal_days: 0,
  late_days: 0,
  workdays: 0,
  meal_amount: 0,
  bonus_amount: 0,
  full_week: false,
});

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
