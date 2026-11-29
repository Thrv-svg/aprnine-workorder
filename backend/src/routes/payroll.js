// Rekap gaji mingguan, tutup periode, dan pembayaran (/api/payroll).
import express from 'express';
import { requireRole } from '../auth.js';
import { pool, placeholders, withTransaction } from '../db.js';
import { addDays, isMonday, isValidDate, periodLabel, todayWIB, weekFromQuery } from '../lib/dates.js';
import { requireIdList } from '../lib/validate.js';
import { badRequest, conflict, route } from '../lib/http.js';

const router = express.Router();
const ownerOnly = requireRole('owner');
const PAYMENT_STATUSES = ['Belum Dibayar', 'Sudah Dibayar'];

// Rekap hanya dari pekerjaan Selesai (sudah diverifikasi), dikelompokkan per karyawan.
router.get(
  '/recap',
  ownerOnly,
  route(async (req, res) => {
    const week = weekFromQuery(req.query);
    const [[closed]] = await pool.query(
      `SELECT id, period_label, start_date, end_date, created_at FROM payroll_periods
       WHERE start_date <= ? AND end_date >= ? LIMIT 1`,
      [week.end, week.start]
    );
    const [rows] = await pool.query(
      `SELECT u.id AS user_id, u.name AS employee_name,
              COUNT(j.id) AS total_jobs, COALESCE(SUM(j.employee_wage), 0) AS total_wage,
              pp.payment_status, pp.paid_at
       FROM jobs j
       JOIN users u ON u.id = j.user_id
       LEFT JOIN payroll_payments pp ON pp.user_id = u.id AND pp.period_id = ?
       WHERE j.status = 'selesai' AND j.work_date BETWEEN ? AND ?
       GROUP BY u.id, u.name, pp.payment_status, pp.paid_at
       ORDER BY u.name ASC`,
      [closed?.id ?? 0, week.start, week.end]
    );
    const [[waiting]] = await pool.query(
      `SELECT COUNT(*) AS total FROM jobs WHERE status = 'menunggu_verifikasi'`
    );

    const items = rows.map((r) => ({ ...r, total_jobs: Number(r.total_jobs), total_wage: Number(r.total_wage) }));
    res.json({
      period: week,
      closed_period: closed || null,
      is_future: week.start > todayWIB(),
      waiting_results: Number(waiting.total),
      rows: items,
      totals: {
        total_jobs: items.reduce((sum, r) => sum + r.total_jobs, 0),
        total_wage: items.reduce((sum, r) => sum + r.total_wage, 0),
      },
    });
  })
);

// Tutup periode (Senin-Minggu) dan buat daftar gaji per karyawan.
router.post(
  '/close-period',
  ownerOnly,
  route(async (req, res) => {
    const start = req.body.start_date;
    if (!isValidDate(start) || !isMonday(start)) {
      throw badRequest('Periode tidak valid: harus minggu Senin-Minggu');
    }
    if (start > todayWIB()) throw badRequest('Periode yang belum dimulai tidak bisa ditutup');
    const end = addDays(start, 6);
    const label = periodLabel(start, end);

    const created = await withTransaction(async (conn) => {
      // Kunci baris owner: penutupan periode diproses satu per satu (aman dari klik ganda).
      await conn.query('SELECT id FROM users WHERE id = ? FOR UPDATE', [req.user.id]);
      const [[overlap]] = await conn.query(
        `SELECT period_label FROM payroll_periods
         WHERE start_date <= ? AND end_date >= ? LIMIT 1`,
        [end, start]
      );
      if (overlap) throw conflict(`Periode ${overlap.period_label} sudah ditutup sebelumnya.`);

      const [recap] = await conn.query(
        `SELECT user_id, COUNT(*) AS total_jobs, SUM(employee_wage) AS total_wage
         FROM jobs WHERE status = 'selesai' AND work_date BETWEEN ? AND ?
         GROUP BY user_id`,
        [start, end]
      );
      if (!recap.length) throw badRequest('Belum ada pekerjaan selesai di periode ini.');

      const [period] = await conn.query(
        `INSERT INTO payroll_periods (period_label, start_date, end_date, status)
         VALUES (?, ?, ?, 'Ditutup')`,
        [label, start, end]
      );
      await conn.query(
        `INSERT INTO payroll_payments (period_id, user_id, total_jobs, total_wage, payment_status)
         VALUES ?`,
        [recap.map((r) => [period.insertId, r.user_id, r.total_jobs, r.total_wage, 'Belum Dibayar'])]
      );
      return recap.length;
    }).catch((err) => {
      if (err.code === 'ER_DUP_ENTRY') throw conflict(`Periode ${label} sudah ditutup sebelumnya.`);
      throw err;
    });

    res.status(201).json({
      message: `Periode ${label} ditutup. ${created} karyawan masuk daftar pembayaran gaji.`,
    });
  })
);

// Daftar gaji per periode. Karyawan hanya melihat miliknya sendiri.
router.get(
  '/payments',
  route(async (req, res) => {
    const where = [];
    const params = [];
    if (req.user.role !== 'owner') {
      where.push('pp.user_id = ?');
      params.push(req.user.id);
    }
    if (PAYMENT_STATUSES.includes(req.query.status)) {
      where.push('pp.payment_status = ?');
      params.push(req.query.status);
    }
    const [rows] = await pool.query(
      `SELECT pp.id, pp.period_id, pp.user_id, u.name AS employee_name,
              pr.period_label, pr.start_date, pr.end_date,
              pp.total_jobs, pp.total_wage, pp.payment_status, pp.paid_at
       FROM payroll_payments pp
       JOIN users u ON u.id = pp.user_id
       JOIN payroll_periods pr ON pr.id = pp.period_id
       ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
       ORDER BY pr.start_date DESC, u.name ASC`,
      params
    );
    res.json(rows);
  })
);

router.post(
  '/pay',
  ownerOnly,
  route(async (req, res) => {
    const ids = requireIdList(req.body.ids, 'karyawan');
    // Hanya yang belum dibayar: klik ganda tidak menimpa tanggal bayar yang sudah tercatat.
    const [result] = await pool.query(
      `UPDATE payroll_payments SET payment_status = 'Sudah Dibayar', paid_at = NOW()
       WHERE id IN (${placeholders(ids)}) AND payment_status = 'Belum Dibayar'`,
      ids
    );
    if (!result.affectedRows) throw conflict('Pembayaran yang dipilih sudah tercatat sebelumnya.');
    res.json({ message: `Pembayaran untuk ${result.affectedRows} karyawan berhasil dicatat` });
  })
);

export default router;
