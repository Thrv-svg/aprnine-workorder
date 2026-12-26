// Rekap gaji mingguan, tutup periode, dan pembayaran (/api/payroll).
import express from 'express';
import { requireRole } from '../auth.js';
import { pool, placeholders, withTransaction } from '../db.js';
import { addDays, isMonday, isValidDate, periodLabel, todayWIB, weekFromQuery } from '../lib/dates.js';
import { requireIdList } from '../lib/validate.js';
import { badRequest, conflict, route } from '../lib/http.js';
import { LATE_DAYS_SQL, claimDays, computeAllowances, emptyAllowance } from '../allowances.js';
import { getSettings } from '../settings.js';

const router = express.Router();
const ownerOnly = requireRole('owner');
const PAYMENT_STATUSES = ['Belum Dibayar', 'Sudah Dibayar'];

// Gaji pekerjaan per karyawan (hanya pekerjaan Selesai) di periode [start, end].
async function wageRecap(conn, start, end) {
  const [rows] = await conn.query(
    `SELECT user_id, COUNT(*) AS total_jobs, SUM(employee_wage) AS total_wage
     FROM jobs WHERE status = 'selesai' AND work_date BETWEEN ? AND ?
     GROUP BY user_id`,
    [start, end]
  );
  return new Map(rows.map((r) => [r.user_id, { total_jobs: Number(r.total_jobs), total_wage: Number(r.total_wage) }]));
}

const payTotal = (r) => r.total_wage + r.meal_amount + r.bonus_amount;

// Rekap mingguan per karyawan: gaji pekerjaan Selesai + uang makan + bonus kehadiran.
// Periode yang sudah ditutup memakai angka yang tersimpan saat ditutup.
router.get(
  '/recap',
  ownerOnly,
  route(async (req, res) => {
    const week = weekFromQuery(req.query);
    const settings = await getSettings();
    const [[closed]] = await pool.query(
      `SELECT id, period_label, start_date, end_date, created_at FROM payroll_periods
       WHERE start_date <= ? AND end_date >= ? LIMIT 1`,
      [week.end, week.start]
    );

    let items;
    if (closed) {
      [items] = await pool.query(
        `SELECT pp.user_id, u.name AS employee_name, pp.total_jobs, pp.total_wage,
                pp.meal_days, ${LATE_DAYS_SQL} AS late_days, pp.meal_amount, pp.bonus_amount,
                pp.payment_status, pp.paid_at
         FROM payroll_payments pp
         JOIN users u ON u.id = pp.user_id
         JOIN payroll_periods pr ON pr.id = pp.period_id
         WHERE pp.period_id = ? ORDER BY u.name ASC`,
        [closed.id]
      );
    } else {
      const [wages, allowances] = await Promise.all([
        wageRecap(pool, week.start, week.end),
        computeAllowances(pool, { start: week.start, end: week.end, settings }),
      ]);
      const ids = [...new Set([...wages.keys(), ...allowances.keys()])];
      const [users] = ids.length
        ? await pool.query(`SELECT id, name FROM users WHERE id IN (${placeholders(ids)})`, ids)
        : [[]];
      items = users
        .map((u) => {
          const wage = wages.get(u.id) || { total_jobs: 0, total_wage: 0 };
          const allowance = allowances.get(u.id) || emptyAllowance();
          return {
            user_id: u.id,
            employee_name: u.name,
            ...wage,
            meal_days: allowance.meal_days,
            late_days: allowance.late_days,
            meal_amount: allowance.meal_amount,
            bonus_amount: allowance.bonus_amount,
            workdays: allowance.workdays,
            payment_status: null,
            paid_at: null,
          };
        })
        .sort((a, b) => a.employee_name.localeCompare(b.employee_name, 'id'));
    }

    const [[waiting]] = await pool.query(
      `SELECT COUNT(*) AS total FROM jobs WHERE status = 'menunggu_verifikasi'`
    );
    items = items.map((r) => ({ ...r, total_pay: payTotal(r) }));
    const sum = (key) => items.reduce((total, r) => total + r[key], 0);
    res.json({
      period: week,
      closed_period: closed || null,
      is_future: week.start > todayWIB(),
      waiting_results: Number(waiting.total),
      settings: {
        meal_allowance: settings.meal_allowance,
        attendance_bonus: settings.attendance_bonus,
        allowance_start: settings.allowance_start,
      },
      rows: items,
      totals: {
        total_jobs: sum('total_jobs'),
        total_wage: sum('total_wage'),
        meal_amount: sum('meal_amount'),
        bonus_amount: sum('bonus_amount'),
        total_pay: sum('total_pay'),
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

      const settings = await getSettings(conn);
      const wages = await wageRecap(conn, start, end);
      const allowances = await computeAllowances(conn, { start, end, settings });
      const ids = [...new Set([...wages.keys(), ...allowances.keys()])];
      if (!ids.length) throw badRequest('Belum ada pekerjaan di periode ini.');

      const [period] = await conn.query(
        `INSERT INTO payroll_periods (period_label, start_date, end_date, status)
         VALUES (?, ?, ?, 'Ditutup')`,
        [label, start, end]
      );
      await conn.query(
        `INSERT INTO payroll_payments
           (period_id, user_id, total_jobs, total_wage, meal_days, meal_amount, bonus_amount, payment_status)
         VALUES ?`,
        [
          ids.map((id) => {
            const wage = wages.get(id) || { total_jobs: 0, total_wage: 0 };
            const allowance = allowances.get(id) || emptyAllowance();
            return [
              period.insertId,
              id,
              wage.total_jobs,
              wage.total_wage,
              allowance.meal_days,
              allowance.meal_amount,
              allowance.bonus_amount,
              'Belum Dibayar',
            ];
          }),
        ]
      );
      await claimDays(conn, period.insertId, allowances);
      return ids.length;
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
              pp.total_jobs, pp.total_wage, pp.meal_days, ${LATE_DAYS_SQL} AS late_days,
              pp.meal_amount, pp.bonus_amount,
              pp.total_wage + pp.meal_amount + pp.bonus_amount AS total_pay,
              pp.payment_status, pp.paid_at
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
