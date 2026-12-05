// Endpoint owner/admin (/api/owner).
import express from 'express';
import { pool, placeholders, withTransaction } from '../db.js';
import {
  JOB_DATE_SQL,
  JOB_STATUSES,
  STATUS_LABELS,
  getJob,
  listJobs,
  resolveWorkDate,
} from '../jobs.js';
import { isValidDate, todayWIB, weekFromQuery } from '../lib/dates.js';
import { cleanText, requireId, requireIdList } from '../lib/validate.js';
import { badRequest, conflict, notFound, route } from '../lib/http.js';

const router = express.Router();

const readReason = (body) =>
  cleanText(body.reason, { label: 'Alasan', min: 3, max: 500, required: true });
const readNote = (body) => cleanText(body.note, { label: 'Catatan', max: 500 });

// Ubah status satu pekerjaan hanya kalau statusnya masih `fromStatus` (aman dari klik ganda).
async function transition(rawId, fromStatus, setSql, params) {
  const id = requireId(rawId);
  const [result] = await pool.query(
    `UPDATE jobs SET ${setSql} WHERE id = ? AND status = ?`,
    [...params, id, fromStatus]
  );
  if (!result.affectedRows) {
    const job = await getJob(id);
    if (!job) throw notFound('Pekerjaan tidak ditemukan');
    throw conflict(`Pekerjaan ini sudah berstatus "${STATUS_LABELS[job.status]}". Muat ulang halaman.`);
  }
  return getJob(id);
}

// Angka untuk badge menu: pengajuan baru, hasil menunggu, akun menunggu, gaji belum dibayar.
router.get(
  '/summary',
  route(async (_req, res) => {
    const [[jobs]] = await pool.query(
      `SELECT COALESCE(SUM(status = 'diajukan'), 0) AS requests,
              COALESCE(SUM(status = 'menunggu_verifikasi'), 0) AS results
       FROM jobs`
    );
    const [[accounts]] = await pool.query(
      `SELECT COUNT(*) AS pending FROM users WHERE role = 'karyawan' AND approval_status = 'pending'`
    );
    const [[unpaid]] = await pool.query(
      `SELECT COUNT(*) AS total, COALESCE(SUM(total_wage), 0) AS amount
       FROM payroll_payments WHERE payment_status = 'Belum Dibayar'`
    );
    res.json({
      requests: Number(jobs.requests),
      results: Number(jobs.results),
      pending_accounts: Number(accounts.pending),
      unpaid_payments: Number(unpaid.total),
      unpaid_amount: Number(unpaid.amount),
    });
  })
);

router.get(
  '/dashboard',
  route(async (req, res) => {
    const week = weekFromQuery(req.query);
    const [[employees]] = await pool.query(
      `SELECT COUNT(*) AS active FROM users
       WHERE role = 'karyawan' AND is_active = 1 AND approval_status = 'approved'`
    );
    const [[kpi]] = await pool.query(
      `SELECT
         COUNT(*) AS total_jobs,
         COALESCE(SUM(j.status = 'selesai'), 0) AS completed_jobs,
         COALESCE(SUM(CASE WHEN j.status = 'selesai' THEN j.total_work_value ELSE 0 END), 0) AS total_work_value,
         COALESCE(SUM(CASE WHEN j.status = 'selesai' THEN j.employee_wage ELSE 0 END), 0) AS total_wage
       FROM jobs j
       WHERE j.status <> 'ditolak' AND ${JOB_DATE_SQL} BETWEEN ? AND ?`,
      [week.start, week.end]
    );
    // Semua karyawan aktif tampil (walau 0), plus karyawan nonaktif yang masih punya gaji di periode ini.
    const [productivity] = await pool.query(
      `SELECT u.id, u.name, COALESCE(SUM(j.employee_wage), 0) AS total_wage, COUNT(j.id) AS jobs
       FROM users u
       LEFT JOIN jobs j
         ON j.user_id = u.id AND j.status = 'selesai' AND j.work_date BETWEEN ? AND ?
       WHERE u.role = 'karyawan'
         AND ((u.is_active = 1 AND u.approval_status = 'approved') OR j.id IS NOT NULL)
       GROUP BY u.id, u.name
       ORDER BY u.name ASC`,
      [week.start, week.end]
    );
    res.json({
      period: week,
      summary: {
        active_employees: Number(employees.active),
        total_jobs: Number(kpi.total_jobs),
        completed_jobs: Number(kpi.completed_jobs),
        total_work_value: Number(kpi.total_work_value),
        total_wage: Number(kpi.total_wage),
      },
      productivity: productivity.map((p) => ({ ...p, total_wage: Number(p.total_wage), jobs: Number(p.jobs) })),
    });
  })
);

// Daftar pekerjaan: ?status=a,b &start=&end= (tanggal pekerjaan) &sort=
router.get(
  '/jobs',
  route(async (req, res) => {
    const statuses = String(req.query.status || '')
      .split(',')
      .filter((s) => JOB_STATUSES.includes(s));
    const { start, end } = req.query;
    if ((start || end) && !(isValidDate(start) && isValidDate(end) && start <= end)) {
      throw badRequest('Rentang tanggal tidak valid');
    }
    const limit = Math.min(Math.max(Number(req.query.limit) || 500, 1), 5000);
    const items = await listJobs({ statuses, start, end, sort: req.query.sort, limit });
    res.json({ items });
  })
);

// ACC pengajuan (bisa banyak sekaligus).
router.post(
  '/jobs/approve',
  route(async (req, res) => {
    const ids = requireIdList(req.body.ids, 'pengajuan');
    const note = readNote(req.body);
    const [result] = await pool.query(
      `UPDATE jobs SET status = 'dikerjakan', approved_at = NOW(), owner_note = ?
       WHERE id IN (${placeholders(ids)}) AND status = 'diajukan'`,
      [note, ...ids]
    );
    if (!result.affectedRows) throw conflict('Pengajuan yang dipilih sudah diproses sebelumnya.');
    const skipped = ids.length - result.affectedRows;
    res.json({
      message:
        `${result.affectedRows} pengajuan disetujui` +
        (skipped ? ` (${skipped} sudah diproses sebelumnya)` : ''),
    });
  })
);

router.post(
  '/jobs/:id/reject',
  route(async (req, res) => {
    const reason = readReason(req.body);
    const job = await transition(
      req.params.id,
      'diajukan',
      `status = 'ditolak', reject_reason = ?, rejected_at = NOW()`,
      [reason]
    );
    res.json({ message: 'Pengajuan ditolak. Alasan terlihat oleh karyawan.', job });
  })
);

// Verifikasi hasil -> Selesai. Masuk rekap minggu ini, atau minggu berikutnya kalau sudah ditutup.
router.post(
  '/jobs/:id/verify',
  route(async (req, res) => {
    const id = requireId(req.params.id);
    const note = readNote(req.body) || 'Sesuai, diterima.';
    const today = todayWIB();

    const workDate = await withTransaction(async (conn) => {
      const [[job]] = await conn.query('SELECT status FROM jobs WHERE id = ? FOR UPDATE', [id]);
      if (!job) throw notFound('Pekerjaan tidak ditemukan');
      if (job.status !== 'menunggu_verifikasi') {
        throw conflict(`Pekerjaan ini sudah berstatus "${STATUS_LABELS[job.status]}". Muat ulang halaman.`);
      }
      const date = await resolveWorkDate(conn, today);
      await conn.query(
        `UPDATE jobs SET status = 'selesai', verified_at = NOW(), work_date = ?, owner_note = ? WHERE id = ?`,
        [date, note, id]
      );
      return date;
    });

    const movedNote =
      workDate === today ? '' : ' Periode minggu ini sudah ditutup, jadi masuk rekap periode berikutnya.';
    res.json({ message: `Hasil diverifikasi dan masuk rekap gaji.${movedNote}`, job: await getJob(id) });
  })
);

// Minta revisi: hasil dikembalikan ke karyawan untuk diperbaiki dan dikirim ulang.
router.post(
  '/jobs/:id/revision',
  route(async (req, res) => {
    const reason = readReason(req.body);
    const job = await transition(
      req.params.id,
      'menunggu_verifikasi',
      `status = 'dikerjakan', revision_note = ?, revision_at = NOW()`,
      [reason]
    );
    res.json({ message: 'Permintaan revisi dikirim ke karyawan.', job });
  })
);

// ---------- Akun karyawan ----------

const ACCOUNT_STATUSES = ['pending', 'approved', 'rejected'];

router.get(
  '/accounts',
  route(async (req, res) => {
    const status = ACCOUNT_STATUSES.includes(req.query.status) ? req.query.status : 'pending';
    const [items] = await pool.query(
      `SELECT id, name, email, avatar_url, approval_status, created_at
       FROM users WHERE role = 'karyawan' AND approval_status = ?
       ORDER BY created_at DESC, id DESC`,
      [status]
    );
    const [[counts]] = await pool.query(
      `SELECT
         COALESCE(SUM(approval_status = 'pending'), 0) AS pending,
         COALESCE(SUM(approval_status = 'approved'), 0) AS approved,
         COALESCE(SUM(approval_status = 'rejected'), 0) AS rejected
       FROM users WHERE role = 'karyawan'`
    );
    res.json({
      items,
      counts: {
        pending: Number(counts.pending),
        approved: Number(counts.approved),
        rejected: Number(counts.rejected),
      },
    });
  })
);

router.post(
  '/accounts/:id/status',
  route(async (req, res) => {
    const { status } = req.body;
    if (!['approved', 'rejected'].includes(status)) throw badRequest('Status akun tidak valid');
    const [result] = await pool.query(
      `UPDATE users SET approval_status = ? WHERE id = ? AND role = 'karyawan'`,
      [status, requireId(req.params.id)]
    );
    if (!result.affectedRows) throw notFound('Akun karyawan tidak ditemukan');
    res.json({
      message: status === 'approved' ? 'Akun karyawan disetujui' : 'Akses akun karyawan dicabut',
    });
  })
);

export default router;
