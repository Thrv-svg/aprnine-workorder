// Endpoint karyawan (/api/me): semua data otomatis dibatasi ke akun yang login.
// Alur 1 tahap: karyawan mengirim pekerjaan + foto sekaligus, owner langsung memverifikasi.
import express from 'express';
import { pool, withTransaction } from '../db.js';
import { savePhoto, uploadPhoto } from '../storage.js';
import {
  JOB_STATUSES,
  STATUS_LABELS,
  countByStatus,
  findOrCreateCustomer,
  getJob,
  listJobs,
} from '../jobs.js';
import { weekOf } from '../lib/dates.js';
import { calcWage } from '../lib/wage.js';
import { MAX_QTY, MAX_STITCH, cleanText, requireId, requireInt } from '../lib/validate.js';
import { badRequest, conflict, notFound, route } from '../lib/http.js';
import { FULL_WEEK_DAYS, LATE_DAYS_SQL, computeAllowances, emptyAllowance } from '../allowances.js';
import { getSettings } from '../settings.js';

const router = express.Router();

// Status yang masih boleh diubah/dibatalkan karyawan: belum dicek owner, atau diminta revisi.
const EDITABLE = ['menunggu_verifikasi', 'dikerjakan'];

async function readJobInput(body) {
  const { min_stitch: minStitch } = await getSettings();
  return {
    customerName: cleanText(body.customer_name, { label: 'Nama konsumen', min: 2, max: 120, required: true }),
    itemName: cleanText(body.item_name, { label: 'Nama barang', min: 2, max: 150, required: true }),
    stitch: requireInt(body.stitch_per_item, {
      label: 'Stitching per barang',
      min: Math.max(minStitch, 1),
      max: MAX_STITCH,
    }),
    qty: requireInt(body.quantity_pcs, { label: 'Jumlah barang', max: MAX_QTY }),
    note: cleanText(body.note, { label: 'Catatan', max: 500 }),
  };
}

async function getOwnJob(userId, rawId) {
  const job = await getJob(requireId(rawId));
  if (!job || job.user_id !== userId) throw notFound('Pekerjaan tidak ditemukan');
  return job;
}

const lockedMessage = (status) =>
  `Pekerjaan ini berstatus "${STATUS_LABELS[status] || status}" dan tidak bisa diubah. Muat ulang halaman.`;

// Beranda: pendapatan minggu ini, jumlah per status, pekerjaan yang diminta revisi.
router.get(
  '/summary',
  route(async (req, res) => {
    const userId = req.user.id;
    const week = weekOf();
    const [[income]] = await pool.query(
      `SELECT COALESCE(SUM(employee_wage), 0) AS wage, COUNT(*) AS jobs
       FROM jobs WHERE user_id = ? AND status = 'selesai' AND work_date BETWEEN ? AND ?`,
      [userId, week.start, week.end]
    );
    const settings = await getSettings();
    const [counts, revisions, recent, allowances, [[closed]]] = await Promise.all([
      countByStatus(userId),
      listJobs({ userId, statuses: ['dikerjakan'], sort: 'recent', limit: 20 }),
      listJobs({ userId, limit: 5 }),
      computeAllowances(pool, { start: week.start, end: week.end, settings, userId }),
      pool.query(
        `SELECT pp.meal_days, pp.meal_amount, pp.bonus_amount, ${LATE_DAYS_SQL} AS late_days
         FROM payroll_payments pp JOIN payroll_periods pr ON pr.id = pp.period_id
         WHERE pp.user_id = ? AND pr.start_date = ?`,
        [userId, week.start]
      ),
    ]);
    const allowance = allowances.get(userId) || emptyAllowance();
    // Periode minggu ini sudah ditutup: pakai angka yang tersimpan, sama dengan yang dibayar.
    const pay = closed || allowance;
    const wage = Number(income.wage);
    res.json({
      week,
      income: {
        wage,
        jobs: Number(income.jobs),
        meal_days: pay.meal_days,
        late_days: pay.late_days,
        meal_amount: pay.meal_amount,
        bonus_amount: pay.bonus_amount,
        total: wage + pay.meal_amount + pay.bonus_amount,
      },
      attendance: {
        days: allowance.present,
        workdays: allowance.workdays,
        full_week_days: FULL_WEEK_DAYS,
        meal_allowance: settings.meal_allowance,
        attendance_bonus: settings.attendance_bonus,
        active: week.end >= settings.allowance_start,
      },
      counts,
      revisions,
      recent,
    });
  })
);

router.get(
  '/jobs',
  route(async (req, res) => {
    const status = JOB_STATUSES.includes(req.query.status) ? [req.query.status] : undefined;
    const [items, counts] = await Promise.all([
      listJobs({ userId: req.user.id, statuses: status }),
      countByStatus(req.user.id),
    ]);
    res.json({ items, counts });
  })
);

router.get(
  '/jobs/:id',
  route(async (req, res) => {
    res.json(await getOwnJob(req.user.id, req.params.id));
  })
);

// Kirim pekerjaan + foto sekaligus. Langsung menunggu verifikasi owner.
router.post(
  '/jobs',
  uploadPhoto,
  route(async (req, res) => {
    const input = await readJobInput(req.body);
    if (!req.file) throw badRequest('Foto hasil pekerjaan wajib diunggah');
    const wage = calcWage(input.stitch, input.qty);

    // Cek kiriman ganda sebelum upload foto, supaya foto tidak tersimpan dobel.
    const [[recent]] = await pool.query(
      `SELECT j.id FROM jobs j JOIN customers c ON c.id = j.customer_id
       WHERE j.user_id = ? AND LOWER(c.name) = LOWER(?) AND j.item_name = ?
         AND j.actual_stitch = ? AND j.actual_qty = ? AND j.submitted_at >= NOW() - INTERVAL 2 MINUTE
       LIMIT 1`,
      [req.user.id, input.customerName, input.itemName, input.stitch, input.qty]
    );
    if (recent) {
      throw conflict(
        'Pekerjaan yang sama baru saja terkirim. Cek Riwayat pekerjaan. ' +
          'Kalau memang ada 2 pekerjaan sama, tunggu 2 menit lalu kirim lagi.'
      );
    }

    const photoUrl = await savePhoto(req.file);
    const id = await withTransaction(async (conn) => {
      // Kunci per karyawan: kiriman paralel (klik dobel) diproses satu per satu.
      await conn.query('SELECT id FROM users WHERE id = ? FOR UPDATE', [req.user.id]);
      const customerId = await findOrCreateCustomer(conn, input.customerName);
      const [[duplicate]] = await conn.query(
        `SELECT id FROM jobs
         WHERE user_id = ? AND customer_id = ? AND item_name = ?
           AND actual_stitch = ? AND actual_qty = ? AND submitted_at >= NOW() - INTERVAL 2 MINUTE
         LIMIT 1`,
        [req.user.id, customerId, input.itemName, input.stitch, input.qty]
      );
      if (duplicate) throw conflict('Pekerjaan yang sama baru saja terkirim. Cek Riwayat pekerjaan.');

      const [result] = await conn.query(
        `INSERT INTO jobs (
           user_id, customer_id, item_name, target_stitch, target_qty, actual_stitch, actual_qty,
           photo_url, result_note, price_per_item, total_work_value, employee_wage,
           status, submitted_at, result_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'menunggu_verifikasi', NOW(), NOW())`,
        [
          req.user.id,
          customerId,
          input.itemName,
          input.stitch,
          input.qty,
          input.stitch,
          input.qty,
          photoUrl,
          input.note,
          wage.price_per_item,
          wage.total_work_value,
          wage.employee_wage,
        ]
      );
      return result.insertId;
    });

    res.status(201).json({ message: 'Pekerjaan terkirim, menunggu verifikasi owner', job: await getJob(id) });
  })
);

// Edit (belum dicek owner) atau perbaiki (diminta revisi). Foto lama dipakai kalau tidak diganti.
router.put(
  '/jobs/:id',
  uploadPhoto,
  route(async (req, res) => {
    const input = await readJobInput(req.body);
    const job = await getOwnJob(req.user.id, req.params.id);
    if (!EDITABLE.includes(job.status)) throw conflict(lockedMessage(job.status));
    if (!req.file && !job.photo_url) throw badRequest('Foto hasil pekerjaan wajib diunggah');

    const photoUrl = req.file ? await savePhoto(req.file) : job.photo_url;
    const wage = calcWage(input.stitch, input.qty);
    const wasRevision = job.status === 'dikerjakan';

    await withTransaction(async (conn) => {
      const customerId = await findOrCreateCustomer(conn, input.customerName);
      const [result] = await conn.query(
        `UPDATE jobs SET
           customer_id = ?, item_name = ?, target_stitch = ?, target_qty = ?, actual_stitch = ?, actual_qty = ?,
           photo_url = ?, result_note = ?, price_per_item = ?, total_work_value = ?, employee_wage = ?,
           status = 'menunggu_verifikasi', result_at = NOW()
         WHERE id = ? AND user_id = ? AND status IN ('menunggu_verifikasi', 'dikerjakan')`,
        [
          customerId,
          input.itemName,
          input.stitch,
          input.qty,
          input.stitch,
          input.qty,
          photoUrl,
          input.note,
          wage.price_per_item,
          wage.total_work_value,
          wage.employee_wage,
          job.id,
          req.user.id,
        ]
      );
      if (!result.affectedRows) throw conflict('Pekerjaan ini baru saja diproses owner. Muat ulang halaman.');
    });

    res.json({
      message: wasRevision ? 'Perbaikan terkirim, menunggu verifikasi owner' : 'Perubahan disimpan',
      job: await getJob(job.id),
    });
  })
);

// Batalkan kiriman: hanya selama belum diverifikasi owner.
router.delete(
  '/jobs/:id',
  route(async (req, res) => {
    const job = await getOwnJob(req.user.id, req.params.id);
    const [result] = await pool.query(
      `DELETE FROM jobs WHERE id = ? AND user_id = ? AND status IN ('menunggu_verifikasi', 'dikerjakan')`,
      [job.id, req.user.id]
    );
    if (!result.affectedRows) throw conflict(lockedMessage(job.status));
    res.json({ message: 'Pekerjaan dibatalkan' });
  })
);

export default router;
