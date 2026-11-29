// Jalankan server lokal: node --env-file=../.env server.js
// Di Vercel tidak ada listen: api/index.js (atau file ini) cukup meng-export app.
import app from './src/app.js';
import { pool } from './src/db.js';
import { HAS_CLOUDINARY } from './src/storage.js';

if (!process.env.VERCEL) {
  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', async () => {
    console.log(`APR NINE API berjalan di port ${port} (foto: ${HAS_CLOUDINARY ? 'Cloudinary' : 'lokal'})`);
    try {
      const conn = await pool.getConnection();
      console.log(`Terkoneksi ke MySQL ${process.env.DB_HOST} -> ${process.env.DB_NAME}`);
      conn.release();
    } catch (err) {
      console.error('Gagal koneksi ke MySQL:', err.code || err.message);
    }
  });
}

export default app;
