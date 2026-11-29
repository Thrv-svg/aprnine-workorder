// Endpoint karyawan (/api/me): semua data otomatis dibatasi ke akun yang login.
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

const router = express.Router();

function readRequestInput(body) {
  return {
    customerName: cleanText(body.customer_name, { label: 'Nama konsumen', min: 2, max: 120, required: true }),
    itemName: cleanText(body.item_name, { label: 'Nama barang', min: 2, max: 150, required: true }),
    targetStitch: requireInt(body.target_stitch, { label: 'Target stitching', max: MAX_STITCH }),
    targetQty: requireInt(body.target_qty, { label: 'Target jumlah barang', max: MAX_QTY }),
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

// Beranda: pendapatan minggu ini, jumlah per status, pekerjaan yang perlu ditindaklanjuti.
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
    const [counts, inProgress, rejected, recent] = await Promise.all([
      countByStatus(userId),
      listJobs({ userId, statuses: ['dikerjakan'], sort: 'oldest_approved', limit: 20 }),
      listJobs({ userId, statuses: ['ditolak'], limit: 1 }),
      listJobs({ userId, limit: 5 }),
    ]);
    res.json({
      week,
      income: { wage: Number(income.wage), jobs: Number(income.jobs) },
      counts,
      in_progress: inProgress,
      latest_rejected: rejected[0] || null,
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

// Langkah 1: ajukan pekerjaan (tanpa foto). Gaji masih perkiraan dari target.
router.post(
  '/jobs',
  route(async (req, res) => {
    const input = readRequestInput(req.body);
    const wage = calcWage(input.targetStitch, input.targetQty);

    const id = await withTransaction(async (conn) => {
      // Kunci per karyawan: kiriman ganda (klik dobel) diproses satu per satu.
      await conn.query('SELECT id FROM users WHERE id = ? FOR UPDATE', [req.user.id]);
      const customerId = await findOrCreateCustomer(conn, input.customerName);

      const [[duplicate]] = await conn.query(
        `SELECT id FROM jobs
         WHERE user_id = ? AND customer_id = ? AND item_name = ?
           AND target_stitch = ? AND target_qty = ?
           AND submitted_at >= NOW() - INTERVAL 2 MINUTE
         LIMIT 1`,
        [req.user.id, customerId, input.itemName, input.targetStitch, input.targetQty]
      );
      if (duplicate) {
        throw conflict(
          'Pengajuan yang sama baru saja terkirim. Cek Riwayat pekerjaan. ' +
            'Kalau memang ada 2 pekerjaan sama, tunggu 2 menit lalu ajukan lagi.'
        );
      }

      const [result] = await conn.query(
        `INSERT INTO jobs (
           user_id, customer_id, item_name, target_stitch, target_qty, request_note,
           price_per_item, total_work_value, employee_wage, status, submitted_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'diajukan', NOW())`,
        [
          req.user.id,
          customerId,
          input.itemName,
          input.targetStitch,
          input.targetQty,
          input.note,
          wage.price_per_item,
          wage.total_work_value,
          wage.employee_wage,
        ]
      );
      return result.insertId;
    });

    res.status(201).json({ message: 'Pekerjaan berhasil diajukan', job: await getJob(id) });
  })
);

// Edit pengajuan (status Diajukan) atau ajukan ulang (status Ditolak).
router.put(
  '/jobs/:id',
  route(async (req, res) => {
    const id = requireId(req.params.id);
    const input = readRequestInput(req.body);
    const wage = calcWage(input.targetStitch, input.targetQty);

    const resubmitted = await withTransaction(async (conn) => {
      const [[job]] = await conn.query('SELECT user_id, status FROM jobs WHERE id = ? FOR UPDATE', [id]);
      if (!job || job.user_id !== req.user.id) throw notFound('Pekerjaan tidak ditemukan');
      if (!['diajukan', 'ditolak'].includes(job.status)) throw conflict(lockedMessage(job.status));

      const customerId = await findOrCreateCustomer(conn, input.customerName);
      const isResubmit = job.status === 'ditolak';
      // Alasan penolakan lama disimpan supaya owner tahu ini pengajuan ulang.
      await conn.query(
        `UPDATE jobs SET
           customer_id = ?, item_name = ?, target_stitch = ?, target_qty = ?, request_note = ?,
           price_per_item = ?, total_work_value = ?, employee_wage = ?,
           status = 'diajukan'${isResubmit ? ', submitted_at = NOW()' : ''}
         WHERE id = ?`,
        [
          customerId,
          input.itemName,
          input.targetStitch,
          input.targetQty,
          input.note,
          wage.price_per_item,
          wage.total_work_value,
          wage.employee_wage,
          id,
        ]
      );
      return isResubmit;
    });

    res.json({
      message: resubmitted ? 'Pekerjaan berhasil diajukan ulang' : 'Perubahan pengajuan disimpan',
      job: await getJob(id),
    });
  })
);

// Batalkan pengajuan: hanya selama belum diproses owner.
router.delete(
  '/jobs/:id',
  route(async (req, res) => {
    const job = await getOwnJob(req.user.id, req.params.id);
    const [result] = await pool.query(
      `DELETE FROM jobs WHERE id = ? AND user_id = ? AND status = 'diajukan'`,
      [job.id, req.user.id]
    );
    if (!result.affectedRows) throw conflict(lockedMessage(job.status));
    res.json({ message: 'Pengajuan dibatalkan' });
  })
);

// Langkah 2: kirim hasil (jumlah & stitching aktual + foto). Gaji final dari hasil aktual.
router.post(
  '/jobs/:id/result',
  uploadPhoto,
  route(async (req, res) => {
    const actualQty = requireInt(req.body.actual_qty, { label: 'Jumlah barang selesai', max: MAX_QTY });
    const actualStitch = requireInt(req.body.actual_stitch, { label: 'Stitching aktual', max: MAX_STITCH });
    const note = cleanText(req.body.note, { label: 'Catatan', max: 500 });

    const job = await getOwnJob(req.user.id, req.params.id);
    if (job.status !== 'dikerjakan') throw conflict(lockedMessage(job.status));
    // Saat revisi, foto lama boleh dipakai lagi.
    if (!req.file && !job.photo_url) throw badRequest('Foto hasil pekerjaan wajib diunggah');

    const photoUrl = req.file ? await savePhoto(req.file) : job.photo_url;
    const wage = calcWage(actualStitch, actualQty);
    const [result] = await pool.query(
      `UPDATE jobs SET
         actual_qty = ?, actual_stitch = ?, result_note = ?, photo_url = ?,
         price_per_item = ?, total_work_value = ?, employee_wage = ?,
         status = 'menunggu_verifikasi', result_at = NOW()
       WHERE id = ? AND user_id = ? AND status = 'dikerjakan'`,
      [
        actualQty,
        actualStitch,
        note,
        photoUrl,
        wage.price_per_item,
        wage.total_work_value,
        wage.employee_wage,
        job.id,
        req.user.id,
      ]
    );
    if (!result.affectedRows) throw conflict('Hasil pekerjaan ini sudah terkirim. Muat ulang halaman.');

    res.json({ message: 'Hasil berhasil dikirim', job: await getJob(job.id) });
  })
);

export default router;
