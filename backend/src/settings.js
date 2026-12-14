// Pengaturan aplikasi yang bisa diubah owner (tabel app_settings).
import { pool } from './db.js';
import { isMonday, isValidDate } from './lib/dates.js';
import { badRequest } from './lib/http.js';
import { MAX_STITCH } from './lib/validate.js';

// Nilai bawaan kalau baris pengaturan belum ada di database.
export const DEFAULT_SETTINGS = {
  min_stitch: 4700,
  meal_allowance: 15000,
  attendance_bonus: 10000,
  allowance_start: '2026-12-14',
};

const NUMBER_FIELDS = {
  min_stitch: { label: 'Minimal stitching', max: MAX_STITCH },
  meal_allowance: { label: 'Uang makan per hari', max: 1_000_000 },
  attendance_bonus: { label: 'Bonus kehadiran', max: 10_000_000 },
};

export async function getSettings(conn = pool) {
  const [rows] = await conn.query('SELECT setting_key, setting_value FROM app_settings');
  const settings = { ...DEFAULT_SETTINGS };
  for (const { setting_key: key, setting_value: value } of rows) {
    if (key in NUMBER_FIELDS) {
      const num = Number(value);
      if (Number.isInteger(num) && num >= 0) settings[key] = num;
    } else if (key === 'allowance_start' && isValidDate(value)) {
      settings[key] = value;
    }
  }
  return settings;
}

// Hanya field yang dikirim yang diubah. Angka bulat >= 0.
export async function updateSettings(body) {
  const updates = [];
  for (const [key, { label, max }] of Object.entries(NUMBER_FIELDS)) {
    if (body[key] === undefined) continue;
    const raw = typeof body[key] === 'string' ? body[key].trim() : body[key];
    const num = raw === '' || raw === null ? NaN : Number(raw);
    if (!Number.isInteger(num) || num < 0 || num > max) {
      throw badRequest(`${label} harus angka bulat 0 - ${max.toLocaleString('id-ID')}`);
    }
    updates.push([key, String(num)]);
  }
  if (body.allowance_start !== undefined) {
    if (!isValidDate(body.allowance_start) || !isMonday(body.allowance_start)) {
      throw badRequest('Tanggal mulai uang makan harus hari Senin');
    }
    updates.push(['allowance_start', body.allowance_start]);
  }
  if (!updates.length) throw badRequest('Tidak ada pengaturan yang diubah');

  await pool.query(
    `INSERT INTO app_settings (setting_key, setting_value) VALUES ?
     ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)`,
    [updates]
  );
  return getSettings();
}
