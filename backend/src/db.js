import mysql from 'mysql2/promise';
import { DB_CONFIG } from './config.js';

// Semua waktu disimpan dalam UTC (sama di TiDB online maupun MariaDB lokal).
// Tanggal kerja WIB dihitung di aplikasi, bukan dari jam server database.
export const pool = mysql.createPool({
  ...DB_CONFIG,
  timezone: 'Z',
  dateStrings: ['DATE'],
  decimalNumbers: true,
  waitForConnections: true,
  connectionLimit: 10,
});

pool.on('connection', (conn) => {
  conn.query("SET time_zone = '+00:00'");
});

export async function withTransaction(work) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const result = await work(conn);
    await conn.commit();
    return result;
  } catch (err) {
    await conn.rollback().catch(() => {});
    throw err;
  } finally {
    conn.release();
  }
}

export const placeholders = (list) => list.map(() => '?').join(',');
