import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import multer from 'multer';
import { ALLOWED_ORIGINS } from './config.js';
import { pool } from './db.js';
import { requireAuth, requireRole } from './auth.js';
import { HAS_CLOUDINARY, MAX_PHOTO_MB, UPLOAD_DIR } from './storage.js';
import { HttpError, route } from './lib/http.js';
import authRoutes from './routes/auth.js';
import employeeRoutes from './routes/employee.js';
import ownerRoutes from './routes/owner.js';
import payrollRoutes from './routes/payroll.js';
import { getSettings } from './settings.js';

const app = express();
app.set('trust proxy', 1);

app.use(
  cors({
    origin: (origin, cb) => {
      if (!origin || ALLOWED_ORIGINS.includes(origin.replace(/\/$/, ''))) return cb(null, true);
      return cb(new HttpError(403, `Origin ${origin} tidak diizinkan oleh CORS`));
    },
    credentials: true,
  })
);
app.use(express.json({ limit: '100kb' }));
app.use(cookieParser());

if (!HAS_CLOUDINARY) {
  app.use('/uploads', requireAuth, express.static(UPLOAD_DIR));
}

app.get('/api/health', async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', database: 'connected', storage: HAS_CLOUDINARY ? 'cloudinary' : 'local' });
  } catch (err) {
    res.status(500).json({ status: 'error', database: err.code || 'error' });
  }
});

app.use('/api/auth', authRoutes);

// Saran nama konsumen untuk form pengajuan.
app.get(
  '/api/customers',
  requireAuth,
  route(async (_req, res) => {
    const [rows] = await pool.query('SELECT id, name FROM customers ORDER BY name ASC LIMIT 1000');
    res.json(rows);
  })
);

// Pengaturan yang perlu diketahui semua pengguna (mis. minimal stitching di form input).
app.get(
  '/api/settings',
  requireAuth,
  route(async (_req, res) => {
    res.json(await getSettings());
  })
);

app.use('/api/me', requireAuth, requireRole('karyawan'), employeeRoutes);
app.use('/api/owner', requireAuth, requireRole('owner'), ownerRoutes);
app.use('/api/payroll', requireAuth, payrollRoutes);

app.use('/api', (_req, res) => res.status(404).json({ error: 'Endpoint tidak ditemukan' }));

// Semua error dijawab JSON. Pesan error database tidak dikirim ke pengguna.
// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message, ...err.extra });
  }
  if (err instanceof multer.MulterError) {
    const message =
      err.code === 'LIMIT_FILE_SIZE' ? `Ukuran foto maksimal ${MAX_PHOTO_MB} MB` : 'Upload foto gagal';
    return res.status(400).json({ error: message });
  }
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Format data tidak valid' });
  }
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Data terlalu besar' });
  }
  if (err.code === 'ER_LOCK_DEADLOCK' || err.code === 'ER_LOCK_WAIT_TIMEOUT') {
    return res.status(409).json({ error: 'Data sedang diproses permintaan lain. Muat ulang lalu coba lagi.' });
  }
  console.error('Unhandled error:', err);
  res.status(500).json({ error: 'Terjadi kesalahan di server. Coba lagi sebentar.' });
});

export default app;
