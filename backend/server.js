import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import mysql from 'mysql2/promise';
import multer from 'multer';
import jwt from 'jsonwebtoken';
import { OAuth2Client } from 'google-auth-library';
import { v2 as cloudinary } from 'cloudinary';
import fs from 'fs';
import path from 'path';

const app = express();
app.set('trust proxy', 1);

const ALLOWED_ORIGINS = (
  process.env.FRONTEND_ORIGINS ||
  process.env.FRONTEND_ORIGIN ||
  'http://localhost:5174'
)
  .split(',')
  .map((o) => o.trim().replace(/\/$/, ''))
  .filter(Boolean);

const GOOGLE_CLIENT_ID = (process.env.GOOGLE_CLIENT_ID || '').trim();
const OWNER_EMAIL = (process.env.OWNER_EMAIL || '').trim().toLowerCase();
const JWT_SECRET = process.env.JWT_SECRET;
const COOKIE_NAME = 'aprnine_session';

if (!JWT_SECRET) {
  console.error('FATAL: JWT_SECRET belum diset di environment variables');
  process.exit(1);
}

const googleClient = new OAuth2Client(GOOGLE_CLIENT_ID);

const HAS_CLOUDINARY = Boolean(
  process.env.CLOUDINARY_CLOUD_NAME &&
    process.env.CLOUDINARY_API_KEY &&
    process.env.CLOUDINARY_API_SECRET
);

if (!HAS_CLOUDINARY && process.env.NODE_ENV === 'production') {
  console.warn(
    'PERINGATAN: Cloudinary belum diset. Foto disimpan di disk server dan akan hilang saat server restart.'
  );
}

if (HAS_CLOUDINARY) {
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
  });
}

app.use(
  cors({
    origin: (origin, cb) => {
      if (!origin || ALLOWED_ORIGINS.includes(origin.replace(/\/$/, ''))) {
        return cb(null, true);
      }
      return cb(new Error(`Origin ${origin} tidak diizinkan oleh CORS`));
    },
    credentials: true,
  })
);
app.use(express.json());
app.use(cookieParser());

const UPLOAD_DIR =
  process.env.UPLOAD_DIR || (process.env.VERCEL ? '/tmp/uploads' : path.resolve('uploads'));
if (!HAS_CLOUDINARY && !fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype && file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('File foto harus berupa gambar'));
    }
  },
});

async function saveUploadedPhoto(file) {
  if (!file) return null;

  if (HAS_CLOUDINARY) {
    const dataUri = `data:${file.mimetype};base64,${file.buffer.toString('base64')}`;
    const result = await cloudinary.uploader.upload(dataUri, {
      folder: 'aprnine-workorder',
      resource_type: 'image',
    });
    return result.secure_url;
  }

  const ext = path.extname(file.originalname || '.jpg').toLowerCase() || '.jpg';
  const filename = `work-${Date.now()}-${Math.round(Math.random() * 1e6)}${ext}`;
  fs.writeFileSync(path.join(UPLOAD_DIR, filename), file.buffer);
  return `/uploads/${filename}`;
}

const pool = mysql.createPool({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT || 3306),
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  ssl:
    process.env.DB_SSL === 'true'
      ? { minVersion: 'TLSv1.2', rejectUnauthorized: true }
      : undefined,
  waitForConnections: true,
  connectionLimit: 10,
});

function getCurrentWeekRange() {
  const now = new Date();
  const day = now.getDay();
  const diffToMonday = day === 0 ? -6 : 1 - day;
  const monday = new Date(now);
  monday.setDate(now.getDate() + diffToMonday);
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  const toIso = (d) => d.toISOString().slice(0, 10);
  return { start: toIso(monday), end: toIso(sunday) };
}

const MAX_STITCH = 1_000_000;
const MAX_QTY = 100_000;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// Tanggal hari ini menurut WIB (server online berjalan di UTC).
function todayInJakarta() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
}

function isValidDate(value) {
  return DATE_RE.test(String(value || '')) && !Number.isNaN(Date.parse(value));
}

// Periode gaji yang sudah ditutup dan mencakup tanggal ini (null kalau tidak ada).
async function findClosedPeriodForDate(db, date) {
  const [[period]] = await db.query(
    `SELECT id, period_label FROM payroll_periods
     WHERE status = 'Ditutup' AND ? BETWEEN start_date AND end_date
     LIMIT 1`,
    [date]
  );
  return period || null;
}

// Daftar id angka positif yang unik, atau null kalau ada yang tidak valid.
function parseIdList(ids) {
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > 500) return null;
  const parsed = ids.map(Number);
  if (!parsed.every((id) => Number.isInteger(id) && id > 0)) return null;
  return [...new Set(parsed)];
}

function getDateRange(query) {
  const fallback = getCurrentWeekRange();
  return {
    start: query.start_date || fallback.start,
    end: query.end_date || fallback.end,
  };
}

function createSessionToken(user) {
  return jwt.sign({ uid: user.id, sub: user.google_sub }, JWT_SECRET, { expiresIn: '7d' });
}

function setSessionCookie(res, token) {
  const isProd = process.env.NODE_ENV === 'production';
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? 'none' : 'lax',
    path: '/',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
}

function clearSessionCookie(res) {
  const isProd = process.env.NODE_ENV === 'production';
  res.clearCookie(COOKIE_NAME, {
    path: '/',
    secure: isProd,
    sameSite: isProd ? 'none' : 'lax',
  });
}

async function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
  const token = bearerToken || req.cookies?.[COOKIE_NAME];

  if (!token) {
    return res.status(401).json({ error: 'Sesi tidak ditemukan. Silakan login dengan Google.' });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    const [[user]] = await pool.query(
      `SELECT id, google_sub, name, email, role, position, avatar_url, is_active, approval_status
       FROM users WHERE id = ?`,
      [decoded.uid]
    );

    if (
      !user ||
      !user.is_active ||
      user.google_sub !== decoded.sub ||
      (user.role !== 'owner' && user.approval_status !== 'approved')
    ) {
      clearSessionCookie(res);
      return res.status(401).json({ error: 'Akun tidak valid atau nonaktif.' });
    }

    if (user.role === 'owner' && (!OWNER_EMAIL || (user.email || '').toLowerCase() !== OWNER_EMAIL)) {
      clearSessionCookie(res);
      return res.status(403).json({ error: 'Akses Owner hanya diizinkan untuk akun Google resmi admin.' });
    }

    req.user = user;
    next();
  } catch {
    clearSessionCookie(res);
    return res.status(401).json({ error: 'Sesi kedaluwarsa. Silakan login kembali.' });
  }
}

function requireRole(allowedRole) {
  return (req, res, next) => {
    if (!req.user || req.user.role !== allowedRole) {
      return res.status(403).json({ error: 'Akses ditolak untuk peran akun Anda.' });
    }
    next();
  };
}

if (!HAS_CLOUDINARY) {
  app.use('/uploads', requireAuth, express.static(UPLOAD_DIR));
}

// Healthcheck untuk verifikasi deploy Render & koneksi database cloud
app.get('/api/health', async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({
      status: 'ok',
      database: 'connected',
      storage: HAS_CLOUDINARY ? 'cloudinary' : 'local',
    });
  } catch (err) {
    res.status(500).json({ status: 'error', database: err.code || err.message });
  }
});

// ==================== AUTH ROUTES (GOOGLE OAUTH) ====================

function checkGoogleConfig(res) {
  if (!GOOGLE_CLIENT_ID || GOOGLE_CLIENT_ID.includes('GANTI_DENGAN')) {
    res.status(500).json({ error: 'GOOGLE_CLIENT_ID belum dikonfigurasi' });
    return false;
  }
  if (!OWNER_EMAIL || OWNER_EMAIL.includes('ganti.dengan')) {
    res.status(500).json({ error: 'OWNER_EMAIL belum dikonfigurasi' });
    return false;
  }
  return true;
}

// Verifikasi ID token Google. Return null kalau tidak valid.
async function verifyGoogleCredential(credential) {
  const ticket = await googleClient.verifyIdToken({
    idToken: credential,
    audience: GOOGLE_CLIENT_ID,
  });
  const payload = ticket.getPayload();
  if (!payload || !payload.sub || !payload.email || !payload.email_verified) {
    return null;
  }
  const email = payload.email.trim().toLowerCase();
  return {
    googleSub: payload.sub,
    email,
    googleName: (payload.name || email.split('@')[0]).trim(),
    avatarUrl: payload.picture || null,
  };
}

const USER_COLUMNS =
  'id, google_sub, name, email, role, position, avatar_url, is_active, approval_status';

function publicUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    position: user.position,
    avatar_url: user.avatar_url,
    is_active: user.is_active,
  };
}

// Nama karyawan: 3-100 karakter, huruf/spasi/titik/apostrof/strip saja.
function normalizeEmployeeName(raw) {
  const name = String(raw || '').replace(/\s+/g, ' ').trim();
  if (name.length < 3 || name.length > 100) return null;
  if (!/^[\p{L} .'-]+$/u.test(name)) return null;
  return name;
}

app.post('/api/auth/google', async (req, res) => {
  const { credential } = req.body;
  if (!credential) {
    return res.status(400).json({ error: 'Token Google tidak ditemukan.' });
  }
  if (!checkGoogleConfig(res)) return;

  let google;
  try {
    google = await verifyGoogleCredential(credential);
  } catch (err) {
    console.error('Google auth error:', err.message);
  }
  if (!google) {
    return res.status(401).json({ error: 'Verifikasi login Google gagal.' });
  }

  const { googleSub, email, googleName, avatarUrl } = google;
  const isDesignatedOwner = email === OWNER_EMAIL;

  try {
    const conn = await pool.getConnection();
    let user = null;

    try {
      await conn.beginTransaction();

      const [[bySub]] = await conn.query(
        `SELECT ${USER_COLUMNS} FROM users WHERE google_sub = ? FOR UPDATE`,
        [googleSub]
      );

      if (bySub) {
        // Nama & role tidak pernah diubah dari Google: nama ditentukan saat daftar.
        await conn.query('UPDATE users SET email = ?, avatar_url = ? WHERE id = ?', [
          email,
          avatarUrl,
          bySub.id,
        ]);
        user = { ...bySub, email, avatar_url: avatarUrl };
      } else {
        const [[byEmail]] = await conn.query(
          `SELECT ${USER_COLUMNS} FROM users WHERE email = ? FOR UPDATE`,
          [email]
        );

        if (byEmail) {
          await conn.query('UPDATE users SET google_sub = ?, avatar_url = ? WHERE id = ?', [
            googleSub,
            avatarUrl,
            byEmail.id,
          ]);
          user = { ...byEmail, google_sub: googleSub, avatar_url: avatarUrl };
        } else if (isDesignatedOwner) {
          const [ins] = await conn.query(
            `INSERT INTO users (google_sub, name, email, role, position, avatar_url, is_active, approval_status)
             VALUES (?, ?, ?, 'owner', 'Owner / Admin', ?, 1, 'approved')`,
            [googleSub, googleName, email, avatarUrl]
          );
          user = {
            id: ins.insertId,
            google_sub: googleSub,
            name: googleName,
            email,
            role: 'owner',
            position: 'Owner / Admin',
            avatar_url: avatarUrl,
            is_active: 1,
            approval_status: 'approved',
          };
        }
      }

      await conn.commit();
    } catch (dbErr) {
      await conn.rollback();
      throw dbErr;
    } finally {
      conn.release();
    }

    // Akun Google baru (bukan owner): wajib daftar dengan nama karyawan dulu.
    if (!user) {
      return res.json({ needs_registration: true, email, suggested_name: googleName });
    }

    if (user.role === 'owner' && user.email !== OWNER_EMAIL) {
      return res.status(403).json({ error: 'Akun Google ini tidak terdaftar sebagai Owner resmi.' });
    }
    if (user.role !== 'owner' && user.approval_status === 'pending') {
      return res.status(403).json({
        account_status: 'pending',
        error: `Akun atas nama "${user.name}" masih menunggu persetujuan Owner.`,
      });
    }
    if (user.role !== 'owner' && user.approval_status === 'rejected') {
      return res.status(403).json({
        account_status: 'rejected',
        error: 'Pendaftaran akun ini ditolak Owner. Hubungi Owner jika ini keliru.',
      });
    }
    if (!user.is_active) {
      return res.status(403).json({ error: 'Akun Anda telah dinonaktifkan oleh Owner.' });
    }

    const token = createSessionToken(user);
    setSessionCookie(res, token);
    res.json({ token, user: publicUser(user) });
  } catch (err) {
    console.error('Login error:', err.message);
    res.status(500).json({ error: 'Login gagal karena kesalahan server.' });
  }
});

app.post('/api/auth/register', async (req, res) => {
  const { credential, name } = req.body;
  if (!credential) {
    return res.status(400).json({ error: 'Token Google tidak ditemukan. Login ulang dengan Google.' });
  }
  if (!checkGoogleConfig(res)) return;

  const employeeName = normalizeEmployeeName(name);
  if (!employeeName) {
    return res.status(400).json({
      error: 'Nama karyawan wajib diisi (3-100 huruf, tanpa angka atau simbol).',
    });
  }

  let google;
  try {
    google = await verifyGoogleCredential(credential);
  } catch (err) {
    console.error('Google register error:', err.message);
  }
  if (!google) {
    return res.status(401).json({ error: 'Sesi Google kedaluwarsa. Login ulang dengan Google.' });
  }

  const { googleSub, email, avatarUrl } = google;
  if (email === OWNER_EMAIL) {
    return res.status(400).json({ error: 'Akun Owner tidak perlu mendaftar. Silakan login.' });
  }

  try {
    const [[existing]] = await pool.query(
      'SELECT id FROM users WHERE google_sub = ? OR email = ?',
      [googleSub, email]
    );
    if (existing) {
      return res.status(409).json({ error: 'Akun Google ini sudah terdaftar. Silakan login.' });
    }

    // 1 nama = 1 orang: tolak nama yang sudah dipakai akun lain (kecuali yang ditolak).
    const [[sameName]] = await pool.query(
      `SELECT id FROM users
       WHERE LOWER(name) = LOWER(?) AND approval_status <> 'rejected'`,
      [employeeName]
    );
    if (sameName) {
      return res.status(409).json({
        error: `Nama "${employeeName}" sudah terdaftar. Tambahkan nama belakang atau hubungi Owner.`,
      });
    }

    await pool.query(
      `INSERT INTO users (google_sub, name, email, role, position, avatar_url, is_active, approval_status)
       VALUES (?, ?, ?, 'karyawan', 'Karyawan Produksi', ?, 1, 'pending')`,
      [googleSub, employeeName, email, avatarUrl]
    );

    res.status(201).json({
      account_status: 'pending',
      message: `Pendaftaran atas nama "${employeeName}" terkirim. Tunggu persetujuan Owner, lalu login lagi.`,
    });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'Akun Google ini sudah terdaftar. Silakan login.' });
    }
    console.error('Register error:', err.message);
    res.status(500).json({ error: 'Pendaftaran gagal karena kesalahan server.' });
  }
});

app.get('/api/auth/me', requireAuth, (req, res) => {
  res.json({
    user: {
      id: req.user.id,
      name: req.user.name,
      email: req.user.email,
      role: req.user.role,
      position: req.user.position,
      avatar_url: req.user.avatar_url,
      is_active: req.user.is_active,
    },
  });
});

app.post('/api/auth/logout', (_req, res) => {
  clearSessionCookie(res);
  res.json({ message: 'Berhasil keluar' });
});

// ==================== MASTER DATA ====================

app.get('/api/customers', requireAuth, async (_req, res) => {
  try {
    const [customers] = await pool.query('SELECT id, name FROM customers ORDER BY name ASC');
    res.json(customers);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ==================== KARYAWAN ROUTES ====================

app.get('/api/employee/dashboard', requireAuth, requireRole('karyawan'), async (req, res) => {
  const { start, end } = getDateRange(req.query);

  try {
    const [[stats]] = await pool.query(
      `SELECT
        COALESCE(SUM(CASE WHEN status = 'Disetujui' THEN employee_wage ELSE 0 END), 0) AS approved_wage,
        COALESCE(SUM(CASE WHEN status = 'Menunggu' THEN employee_wage ELSE 0 END), 0) AS pending_wage,
        COALESCE(SUM(CASE WHEN status = 'Disetujui' THEN 1 ELSE 0 END), 0) AS approved_jobs,
        COALESCE(SUM(CASE WHEN status = 'Disetujui' THEN quantity_pcs ELSE 0 END), 0) AS total_pcs,
        COALESCE(SUM(CASE WHEN status = 'Disetujui' THEN stitch_per_item * quantity_pcs ELSE 0 END), 0) AS total_stitching
      FROM work_submissions
      WHERE user_id = ?
        AND DATE(submitted_at) BETWEEN ? AND ?`,
      [req.user.id, start, end]
    );

    res.json({ user: req.user, period: { start, end }, stats });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post(
  '/api/submissions',
  requireAuth,
  requireRole('karyawan'),
  upload.single('photo'),
  async (req, res) => {
    const { customer_id, item_name, stitch_per_item, quantity_pcs, submitted_at } = req.body;
    const stitch = Number(stitch_per_item);
    const qty = Number(quantity_pcs);
    const customerId = Number(customer_id);
    const itemName = String(item_name || '').trim();

    if (!Number.isInteger(customerId) || customerId <= 0 || !itemName) {
      return res.status(400).json({ error: 'Konsumen dan nama barang wajib diisi' });
    }
    if (itemName.length > 150) {
      return res.status(400).json({ error: 'Nama barang maksimal 150 karakter' });
    }
    if (!Number.isInteger(stitch) || stitch < 1 || stitch > MAX_STITCH) {
      return res
        .status(400)
        .json({ error: `Stitch per barang harus angka bulat 1 - ${MAX_STITCH.toLocaleString('id-ID')}` });
    }
    if (!Number.isInteger(qty) || qty < 1 || qty > MAX_QTY) {
      return res
        .status(400)
        .json({ error: `Jumlah pcs harus angka bulat 1 - ${MAX_QTY.toLocaleString('id-ID')}` });
    }
    if (!req.file) {
      return res.status(400).json({ error: 'Foto hasil pekerjaan wajib diunggah' });
    }

    // Tanggal pekerjaan: format YYYY-MM-DD, tidak boleh di masa depan (zona WIB).
    let workDate = null;
    if (submitted_at) {
      const m = /^(\d{4}-\d{2}-\d{2})(?:[ T]\d{2}:\d{2}(?::\d{2})?)?$/.exec(String(submitted_at));
      if (!m || Number.isNaN(Date.parse(m[1]))) {
        return res.status(400).json({ error: 'Format tanggal pekerjaan tidak valid' });
      }
      workDate = m[1];
      if (workDate > todayInJakarta()) {
        return res.status(400).json({ error: 'Tanggal pekerjaan tidak boleh di masa depan' });
      }
    } else {
      workDate = todayInJakarta();
    }

    const pricePerItem = stitch * 0.15;
    const totalWorkValue = pricePerItem * qty;
    const employeeWage = totalWorkValue * 0.25;
    let conn;

    try {
      const [[customer]] = await pool.query('SELECT id FROM customers WHERE id = ?', [customerId]);
      if (!customer) {
        return res.status(400).json({ error: 'Konsumen tidak ditemukan' });
      }
      const closedPeriod = await findClosedPeriodForDate(pool, workDate);
      if (closedPeriod) {
        return res.status(400).json({
          error: `Periode ${closedPeriod.period_label} sudah ditutup. Pilih tanggal lain atau hubungi Admin.`,
        });
      }

      const photoUrl = await saveUploadedPhoto(req.file);

      conn = await pool.getConnection();
      await conn.beginTransaction();

      // Kunci baris user ini supaya kiriman paralel dari user yang sama diproses satu per satu.
      await conn.query('SELECT id FROM users WHERE id = ? FOR UPDATE', [req.user.id]);

      // Tolak pekerjaan kembar (klik dobel / koneksi lambat) dalam 2 menit terakhir.
      const [[duplicate]] = await conn.query(
        `SELECT id FROM work_submissions
         WHERE user_id = ? AND customer_id = ? AND item_name = ?
           AND stitch_per_item = ? AND quantity_pcs = ?
           AND created_at >= NOW() - INTERVAL 2 MINUTE
         LIMIT 1`,
        [req.user.id, customerId, itemName, stitch, qty]
      );
      if (duplicate) {
        await conn.rollback();
        return res.status(409).json({
          error:
            'Pekerjaan yang sama baru saja tersimpan. Cek Riwayat Pekerjaan. ' +
            'Kalau memang ada 2 pekerjaan sama, tunggu 2 menit lalu kirim lagi.',
        });
      }

      const [result] = await conn.query(
        `INSERT INTO work_submissions (
          user_id, customer_id, item_name, stitch_per_item, quantity_pcs,
          price_per_item, total_work_value, employee_wage, photo_url, status, submitted_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Menunggu', COALESCE(?, NOW()))`,
        [
          req.user.id,
          customerId,
          itemName,
          stitch,
          qty,
          pricePerItem,
          totalWorkValue,
          employeeWage,
          photoUrl,
          `${workDate} 09:00:00`,
        ]
      );
      await conn.commit();

      res.status(201).json({
        id: result.insertId,
        message: 'Pekerjaan berhasil disimpan dan menunggu persetujuan',
        calculation: { pricePerItem, totalWorkValue, employeeWage },
        photo_url: photoUrl,
      });
    } catch (err) {
      if (conn) await conn.rollback().catch(() => {});
      res.status(400).json({ error: err.message });
    } finally {
      if (conn) conn.release();
    }
  }
);

// ==================== SHARED ROUTES (ISOLASI DATA) ====================

app.get('/api/submissions', requireAuth, async (req, res) => {
  const { status, start_date, end_date } = req.query;
  const conditions = [];
  const params = [];

  if (req.user.role === 'karyawan') {
    conditions.push('ws.user_id = ?');
    params.push(req.user.id);
  }
  if (start_date && end_date) {
    conditions.push('DATE(ws.submitted_at) BETWEEN ? AND ?');
    params.push(start_date, end_date);
  }

  const baseWhere = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const listConditions = [...conditions];
  const listParams = [...params];

  if (status && status !== 'Semua') {
    listConditions.push('ws.status = ?');
    listParams.push(status);
  }
  const listWhere = listConditions.length ? `WHERE ${listConditions.join(' AND ')}` : '';

  try {
    const [rows] = await pool.query(
      `SELECT
        ws.*,
        u.name AS employee_name,
        c.name AS customer_name,
        (ws.stitch_per_item * ws.quantity_pcs) AS total_stitching
      FROM work_submissions ws
      JOIN users u ON u.id = ws.user_id
      JOIN customers c ON c.id = ws.customer_id
      ${listWhere}
      ORDER BY ws.submitted_at DESC, ws.id DESC`,
      listParams
    );

    const [[counts]] = await pool.query(
      `SELECT
        COUNT(*) AS semua,
        COALESCE(SUM(CASE WHEN ws.status = 'Menunggu' THEN 1 ELSE 0 END), 0) AS menunggu,
        COALESCE(SUM(CASE WHEN ws.status = 'Disetujui' THEN 1 ELSE 0 END), 0) AS disetujui,
        COALESCE(SUM(CASE WHEN ws.status = 'Ditolak' THEN 1 ELSE 0 END), 0) AS ditolak
      FROM work_submissions ws
      ${baseWhere}`,
      params
    );

    res.json({ items: rows, counts });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/submissions/:id', requireAuth, async (req, res) => {
  try {
    const [[row]] = await pool.query(
      `SELECT
        ws.*,
        u.name AS employee_name,
        c.name AS customer_name,
        (ws.stitch_per_item * ws.quantity_pcs) AS total_stitching
      FROM work_submissions ws
      JOIN users u ON u.id = ws.user_id
      JOIN customers c ON c.id = ws.customer_id
      WHERE ws.id = ?`,
      [req.params.id]
    );
    if (!row) return res.status(404).json({ error: 'Data pekerjaan tidak ditemukan' });
    if (req.user.role === 'karyawan' && row.user_id !== req.user.id) {
      return res.status(403).json({ error: 'Anda tidak memiliki akses ke pekerjaan karyawan lain.' });
    }
    res.json(row);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/payroll/payments', requireAuth, async (req, res) => {
  const { status } = req.query;
  const conditions = [];
  const params = [];

  if (req.user.role === 'karyawan') {
    conditions.push('pp.user_id = ?');
    params.push(req.user.id);
  }
  if (status) {
    conditions.push('pp.payment_status = ?');
    params.push(status);
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

  try {
    const [rows] = await pool.query(
      `SELECT
        pp.id,
        pp.period_id,
        pp.user_id,
        u.name AS employee_name,
        pr.period_label,
        pr.start_date,
        pr.end_date,
        pp.total_jobs,
        pp.total_wage,
        pp.payment_status,
        pp.paid_at
      FROM payroll_payments pp
      JOIN users u ON u.id = pp.user_id
      JOIN payroll_periods pr ON pr.id = pp.period_id
      ${where}
      ORDER BY pr.start_date DESC, pp.user_id ASC`,
      params
    );

    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ==================== OWNER-ONLY ROUTES ====================

app.get('/api/owner/dashboard', requireAuth, requireRole('owner'), async (req, res) => {
  const { start, end } = getDateRange(req.query);

  try {
    const [[empRow]] = await pool.query(
      `SELECT COUNT(*) AS active_employees FROM users
       WHERE role = 'karyawan' AND is_active = 1 AND approval_status = 'approved'`
    );

    const [[kpi]] = await pool.query(
      `SELECT
        COUNT(*) AS total_jobs,
        COALESCE(SUM(quantity_pcs), 0) AS total_pcs,
        COALESCE(SUM(stitch_per_item * quantity_pcs), 0) AS total_stitching,
        COALESCE(SUM(CASE WHEN status = 'Disetujui' THEN total_work_value ELSE 0 END), 0) AS total_work_value,
        COALESCE(SUM(CASE WHEN status = 'Disetujui' THEN employee_wage ELSE 0 END), 0) AS total_wage_obligation,
        COALESCE(SUM(CASE WHEN status = 'Menunggu' THEN 1 ELSE 0 END), 0) AS pending_count
      FROM work_submissions
      WHERE DATE(submitted_at) BETWEEN ? AND ?`,
      [start, end]
    );

    const [productivity] = await pool.query(
      `SELECT
        u.id,
        u.name,
        COALESCE(SUM(CASE WHEN ws.status = 'Disetujui' THEN ws.employee_wage ELSE 0 END), 0) AS total_wage,
        COALESCE(SUM(CASE WHEN ws.status = 'Disetujui' THEN 1 ELSE 0 END), 0) AS approved_jobs
      FROM users u
      LEFT JOIN work_submissions ws
        ON ws.user_id = u.id
        AND DATE(ws.submitted_at) BETWEEN ? AND ?
      WHERE u.role = 'karyawan' AND u.is_active = 1 AND u.approval_status = 'approved'
      GROUP BY u.id, u.name
      HAVING total_wage > 0
      ORDER BY u.id ASC`,
      [start, end]
    );

    res.json({
      period: { start, end },
      summary: { active_employees: empRow.active_employees, ...kpi },
      productivity,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ---------- Persetujuan akun karyawan ----------

const ACCOUNT_STATUSES = ['pending', 'approved', 'rejected'];

app.get('/api/owner/accounts', requireAuth, requireRole('owner'), async (req, res) => {
  const status = ACCOUNT_STATUSES.includes(req.query.status) ? req.query.status : 'pending';
  try {
    const [rows] = await pool.query(
      `SELECT id, name, email, avatar_url, approval_status, created_at
       FROM users
       WHERE role = 'karyawan' AND approval_status = ?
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
    res.json({ items: rows, counts });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/owner/accounts/:id/status', requireAuth, requireRole('owner'), async (req, res) => {
  const { status } = req.body;
  if (!['approved', 'rejected'].includes(status)) {
    return res.status(400).json({ error: 'Status akun tidak valid' });
  }
  try {
    const [result] = await pool.query(
      `UPDATE users SET approval_status = ?
       WHERE id = ? AND role = 'karyawan'`,
      [status, Number(req.params.id)]
    );
    if (!result.affectedRows) {
      return res.status(404).json({ error: 'Akun karyawan tidak ditemukan' });
    }
    res.json({
      message: status === 'approved' ? 'Akun karyawan disetujui' : 'Akses akun karyawan ditolak',
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/submissions/verify', requireAuth, requireRole('owner'), async (req, res) => {
  const { status, admin_note } = req.body;
  const ids = parseIdList(req.body.ids);

  if (!ids) {
    return res.status(400).json({ error: 'Pilih minimal 1 pekerjaan' });
  }
  if (!['Disetujui', 'Ditolak'].includes(status)) {
    return res.status(400).json({ error: 'Status verifikasi tidak valid' });
  }

  const note =
    typeof admin_note === 'string' && admin_note.trim()
      ? admin_note.trim().slice(0, 1000)
      : status === 'Disetujui'
      ? 'Sesuai, diterima.'
      : 'Ditolak oleh Admin.';

  try {
    const placeholders = ids.map(() => '?').join(',');

    // Pekerjaan di periode yang sudah ditutup tidak boleh diubah lagi:
    // rekap & pembayaran gajinya sudah dibuat dari status lama.
    const [[locked]] = await pool.query(
      `SELECT COUNT(*) AS n FROM work_submissions ws
       WHERE ws.id IN (${placeholders})
         AND EXISTS (
           SELECT 1 FROM payroll_periods p
           WHERE p.status = 'Ditutup' AND DATE(ws.submitted_at) BETWEEN p.start_date AND p.end_date
         )`,
      ids
    );
    if (Number(locked.n) > 0) {
      return res.status(409).json({
        error: `${locked.n} pekerjaan ada di periode gaji yang sudah ditutup dan tidak bisa diubah.`,
      });
    }

    const [result] = await pool.query(
      `UPDATE work_submissions
       SET status = ?, admin_note = ?, approved_at = NOW()
       WHERE id IN (${placeholders})`,
      [status, note, ...ids]
    );
    res.json({ message: `${result.affectedRows} pekerjaan berhasil diubah menjadi ${status}` });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/payroll/recap', requireAuth, requireRole('owner'), async (req, res) => {
  const { start, end } = getDateRange(req.query);

  try {
    const [rows] = await pool.query(
      `SELECT
        u.id AS user_id,
        u.name AS employee_name,
        COUNT(ws.id) AS total_jobs,
        COALESCE(SUM(ws.employee_wage), 0) AS total_wage
      FROM work_submissions ws
      JOIN users u ON u.id = ws.user_id
      WHERE ws.status = 'Disetujui'
        AND DATE(ws.submitted_at) BETWEEN ? AND ?
      GROUP BY u.id, u.name
      ORDER BY u.id ASC`,
      [start, end]
    );

    const [[existingPeriod]] = await pool.query(
      'SELECT * FROM payroll_periods WHERE start_date = ? AND end_date = ?',
      [start, end]
    );

    const grandTotalJobs = rows.reduce((acc, r) => acc + Number(r.total_jobs), 0);
    const grandTotalWage = rows.reduce((acc, r) => acc + Number(r.total_wage), 0);

    res.json({
      period: { start, end },
      closed_period: existingPeriod || null,
      rows,
      totals: { total_jobs: grandTotalJobs, total_wage: grandTotalWage },
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/payroll/close-period', requireAuth, requireRole('owner'), async (req, res) => {
  const { period_label, start_date, end_date } = req.body;
  if (!isValidDate(start_date) || !isValidDate(end_date)) {
    return res.status(400).json({ error: 'Rentang tanggal periode wajib diisi' });
  }
  if (start_date > end_date) {
    return res.status(400).json({ error: 'Tanggal mulai periode harus sebelum tanggal akhir' });
  }

  const label =
    typeof period_label === 'string' && period_label.trim()
      ? period_label.trim().slice(0, 100)
      : `${start_date} s.d. ${end_date}`;
  const conn = await pool.getConnection();

  try {
    await conn.beginTransaction();

    // Periode yang tumpang-tindih dengan periode lain membuat pekerjaan dibayar dua kali.
    const [[overlap]] = await conn.query(
      `SELECT period_label FROM payroll_periods
       WHERE start_date <= ? AND end_date >= ?
         AND NOT (start_date = ? AND end_date = ?)
       LIMIT 1 FOR UPDATE`,
      [end_date, start_date, start_date, end_date]
    );
    if (overlap) {
      await conn.rollback();
      return res.status(409).json({
        error: `Periode ini bertabrakan dengan periode "${overlap.period_label}" yang sudah ditutup.`,
      });
    }

    const [[pending]] = await conn.query(
      `SELECT COUNT(*) AS n FROM work_submissions
       WHERE status = 'Menunggu' AND DATE(submitted_at) BETWEEN ? AND ?`,
      [start_date, end_date]
    );
    if (Number(pending.n) > 0) {
      await conn.rollback();
      return res.status(409).json({
        error: `Masih ada ${pending.n} pekerjaan menunggu verifikasi di periode ini. Setujui/tolak dulu sebelum menutup periode.`,
      });
    }

    await conn.query(
      `INSERT INTO payroll_periods (period_label, start_date, end_date, status)
       VALUES (?, ?, ?, 'Ditutup')
       ON DUPLICATE KEY UPDATE period_label = VALUES(period_label), status = 'Ditutup'`,
      [label, start_date, end_date]
    );

    const [[period]] = await conn.query(
      'SELECT id FROM payroll_periods WHERE start_date = ? AND end_date = ?',
      [start_date, end_date]
    );

    const [recapRows] = await conn.query(
      `SELECT
        user_id,
        COUNT(id) AS total_jobs,
        COALESCE(SUM(employee_wage), 0) AS total_wage
      FROM work_submissions
      WHERE status = 'Disetujui'
        AND DATE(submitted_at) BETWEEN ? AND ?
      GROUP BY user_id`,
      [start_date, end_date]
    );

    for (const r of recapRows) {
      await conn.query(
        `INSERT INTO payroll_payments (period_id, user_id, total_jobs, total_wage, payment_status)
         VALUES (?, ?, ?, ?, 'Belum Dibayar')
         ON DUPLICATE KEY UPDATE
           total_jobs = IF(payment_status = 'Sudah Dibayar', total_jobs, VALUES(total_jobs)),
           total_wage = IF(payment_status = 'Sudah Dibayar', total_wage, VALUES(total_wage))`,
        [period.id, r.user_id, r.total_jobs, r.total_wage]
      );
    }

    await conn.commit();
    res.status(201).json({
      period_id: period.id,
      generated_count: recapRows.length,
      message: 'Periode ditutup dan daftar pembayaran gaji berhasil dibuat',
    });
  } catch (err) {
    await conn.rollback();
    res.status(500).json({ error: err.message });
  } finally {
    conn.release();
  }
});

app.post('/api/payroll/pay', requireAuth, requireRole('owner'), async (req, res) => {
  const ids = parseIdList(req.body.ids);
  if (!ids) {
    return res.status(400).json({ error: 'Pilih minimal 1 karyawan untuk dicatat pembayarannya' });
  }

  try {
    const placeholders = ids.map(() => '?').join(',');
    // Hanya yang belum dibayar: klik dobel tidak menimpa tanggal bayar yang sudah tercatat.
    const [result] = await pool.query(
      `UPDATE payroll_payments
       SET payment_status = 'Sudah Dibayar', paid_at = NOW()
       WHERE id IN (${placeholders}) AND payment_status = 'Belum Dibayar'`,
      ids
    );
    if (result.affectedRows === 0) {
      return res.status(409).json({ error: 'Pembayaran yang dipilih sudah tercatat sebelumnya' });
    }
    res.json({ message: `Pembayaran untuk ${result.affectedRows} karyawan berhasil dicatat` });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Error dari multer (foto), CORS, atau JSON rusak: selalu jawab JSON, bukan halaman HTML.
// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  if (err instanceof multer.MulterError) {
    const message =
      err.code === 'LIMIT_FILE_SIZE' ? 'Ukuran foto maksimal 5 MB' : `Upload foto gagal: ${err.message}`;
    return res.status(400).json({ error: message });
  }
  if (err.message === 'File foto harus berupa gambar') {
    return res.status(400).json({ error: err.message });
  }
  if (err.message?.includes('tidak diizinkan oleh CORS')) {
    return res.status(403).json({ error: err.message });
  }
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Format data tidak valid' });
  }
  console.error('Unhandled error:', err);
  res.status(500).json({ error: 'Terjadi kesalahan di server' });
});

if (!process.env.VERCEL) {
const port = Number(process.env.PORT || 3000);
app.listen(port, '0.0.0.0', async () => {
  console.log(`APR NINE WORK SYSTEM API berjalan di port ${port} (Storage: ${HAS_CLOUDINARY ? 'Cloudinary' : 'Local'})`);
  try {
    const conn = await pool.getConnection();
    console.log(`Terkoneksi ke MySQL ${process.env.DB_HOST} -> database ${process.env.DB_NAME}`);
    conn.release();
  } catch (err) {
    console.error('Gagal koneksi ke MySQL:', err.code || err.message);
  }
});
}

export default app;
