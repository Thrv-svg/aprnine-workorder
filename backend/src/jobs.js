// Akses data tabel `jobs` (satu baris = satu pekerjaan, dari pengajuan sampai selesai).
import { pool, placeholders } from './db.js';
import { addDays } from './lib/dates.js';
import { HttpError } from './lib/http.js';

export const JOB_STATUSES = ['diajukan', 'dikerjakan', 'menunggu_verifikasi', 'selesai', 'ditolak'];

// Tanggal pekerjaan (WIB): tanggal rekap kalau sudah selesai; kalau belum, tanggal hasil
// dikirim atau tanggal pengajuan. Waktu di database UTC, jadi +7 jam.
export const JOB_DATE_SQL =
  'COALESCE(j.work_date, DATE(DATE_ADD(COALESCE(j.result_at, j.submitted_at), INTERVAL 7 HOUR)))';

const JOB_SELECT = `
  SELECT
    j.id, j.user_id, u.name AS employee_name, j.customer_id, c.name AS customer_name, j.item_name,
    j.target_stitch, j.target_qty, j.request_note,
    j.actual_stitch, j.actual_qty, j.photo_url, j.result_note,
    j.price_per_item, j.total_work_value, j.employee_wage,
    j.status, j.owner_note, j.reject_reason, j.revision_note,
    j.submitted_at, j.approved_at, j.rejected_at, j.result_at, j.revision_at, j.verified_at,
    j.work_date, ${JOB_DATE_SQL} AS job_date, j.attendance_date,
    EXISTS (
      SELECT 1 FROM payroll_periods p WHERE j.work_date BETWEEN p.start_date AND p.end_date
    ) AS period_closed
  FROM jobs j
  JOIN users u ON u.id = j.user_id
  JOIN customers c ON c.id = j.customer_id`;

const SORTS = {
  recent: 'j.updated_at DESC, j.id DESC',
  oldest_request: 'j.submitted_at ASC, j.id ASC',
  oldest_result: 'j.result_at ASC, j.id ASC',
  oldest_approved: 'j.approved_at ASC, j.id ASC',
  date: 'job_date ASC, j.id ASC',
};

export async function listJobs({ userId, statuses, start, end, sort = 'recent', limit = 300 } = {}) {
  const where = [];
  const params = [];
  if (userId) {
    where.push('j.user_id = ?');
    params.push(userId);
  }
  if (statuses?.length) {
    where.push(`j.status IN (${placeholders(statuses)})`);
    params.push(...statuses);
  }
  if (start && end) {
    where.push(`${JOB_DATE_SQL} BETWEEN ? AND ?`);
    params.push(start, end);
  }
  const [rows] = await pool.query(
    `${JOB_SELECT}
     ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
     ORDER BY ${SORTS[sort] || SORTS.recent}
     LIMIT ?`,
    [...params, limit]
  );
  return rows;
}

export async function getJob(id) {
  const [[job]] = await pool.query(`${JOB_SELECT} WHERE j.id = ?`, [id]);
  return job || null;
}

// Jumlah pekerjaan per status (semua status selalu ada, minimal 0).
export async function countByStatus(userId) {
  const [rows] = await pool.query(
    `SELECT status, COUNT(*) AS total FROM jobs ${userId ? 'WHERE user_id = ?' : ''} GROUP BY status`,
    userId ? [userId] : []
  );
  const counts = Object.fromEntries(JOB_STATUSES.map((s) => [s, 0]));
  for (const row of rows) counts[row.status] = Number(row.total);
  return counts;
}

// Konsumen diketik bebas: pakai yang sudah ada (tanpa beda huruf besar/kecil) atau buat baru.
export async function findOrCreateCustomer(conn, name) {
  const select = () =>
    conn.query('SELECT id FROM customers WHERE LOWER(name) = LOWER(?) LIMIT 1', [name]);
  const [[found]] = await select();
  if (found) return found.id;
  try {
    const [result] = await conn.query('INSERT INTO customers (name) VALUES (?)', [name]);
    return result.insertId;
  } catch (err) {
    if (err.code !== 'ER_DUP_ENTRY') throw err;
    const [[again]] = await select();
    return again.id;
  }
}

// Tanggal masuk rekap untuk pekerjaan yang diverifikasi hari ini. Kalau periode minggu ini
// sudah ditutup, pekerjaan otomatis masuk periode berikutnya (gaji tidak hilang/dobel).
export async function resolveWorkDate(conn, date) {
  let workDate = date;
  for (let i = 0; i < 10; i += 1) {
    const [[closed]] = await conn.query(
      'SELECT end_date FROM payroll_periods WHERE ? BETWEEN start_date AND end_date LIMIT 1',
      [workDate]
    );
    if (!closed) return workDate;
    workDate = addDays(closed.end_date, 1);
  }
  throw new HttpError(500, 'Gagal menentukan periode gaji');
}

export const STATUS_LABELS = {
  diajukan: 'Diajukan',
  dikerjakan: 'Perlu revisi',
  menunggu_verifikasi: 'Menunggu verifikasi',
  selesai: 'Selesai',
  ditolak: 'Ditolak',
};
