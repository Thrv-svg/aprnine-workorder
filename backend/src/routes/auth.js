import express from 'express';
import { pool, withTransaction } from '../db.js';
import { OWNER_EMAIL } from '../config.js';
import {
  USER_COLUMNS,
  assertGoogleConfigured,
  endSession,
  normalizeEmployeeName,
  publicUser,
  requireAuth,
  startSession,
  verifyGoogleCredential,
} from '../auth.js';
import { HttpError, badRequest, conflict, route } from '../lib/http.js';

const router = express.Router();

async function requireGoogle(credential, expiredMessage) {
  if (!credential) throw badRequest('Token Google tidak ditemukan. Login ulang dengan Google.');
  assertGoogleConfigured();
  const google = await verifyGoogleCredential(credential);
  if (!google) throw new HttpError(401, expiredMessage);
  return google;
}

// Cari akun dari Google; buat akun owner kalau email-nya OWNER_EMAIL. Null = belum terdaftar.
async function findOrLinkUser({ googleSub, email, googleName, avatarUrl }) {
  return withTransaction(async (conn) => {
    const [[bySub]] = await conn.query(
      `SELECT ${USER_COLUMNS} FROM users WHERE google_sub = ? FOR UPDATE`,
      [googleSub]
    );
    if (bySub) {
      // Nama & peran tidak pernah diambil dari Google: nama ditentukan saat daftar.
      await conn.query('UPDATE users SET email = ?, avatar_url = ? WHERE id = ?', [email, avatarUrl, bySub.id]);
      return { ...bySub, email, avatar_url: avatarUrl };
    }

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
      return { ...byEmail, google_sub: googleSub, avatar_url: avatarUrl };
    }

    if (email !== OWNER_EMAIL) return null;

    const owner = {
      google_sub: googleSub,
      name: googleName,
      email,
      role: 'owner',
      position: 'Owner / Admin',
      avatar_url: avatarUrl,
      is_active: 1,
      approval_status: 'approved',
    };
    const [ins] = await conn.query(
      `INSERT INTO users (google_sub, name, email, role, position, avatar_url, is_active, approval_status)
       VALUES (?, ?, ?, 'owner', 'Owner / Admin', ?, 1, 'approved')`,
      [googleSub, googleName, email, avatarUrl]
    );
    return { id: ins.insertId, ...owner };
  });
}

router.post(
  '/google',
  route(async (req, res) => {
    const google = await requireGoogle(req.body.credential, 'Verifikasi login Google gagal.');
    const user = await findOrLinkUser(google);

    if (!user) {
      return res.json({ needs_registration: true, email: google.email, suggested_name: google.googleName });
    }
    if (user.role === 'owner' && user.email !== OWNER_EMAIL) {
      throw new HttpError(403, 'Akun Google ini tidak terdaftar sebagai Owner resmi.');
    }
    if (user.role !== 'owner' && user.approval_status === 'pending') {
      throw new HttpError(403, `Akun atas nama "${user.name}" masih menunggu persetujuan Owner.`, {
        account_status: 'pending',
      });
    }
    if (user.role !== 'owner' && user.approval_status === 'rejected') {
      throw new HttpError(403, 'Akses akun ini ditolak Owner. Hubungi Owner jika ini keliru.', {
        account_status: 'rejected',
      });
    }
    if (!user.is_active) {
      throw new HttpError(403, 'Akun Anda telah dinonaktifkan oleh Owner.');
    }

    const token = startSession(res, user);
    res.json({ token, user: publicUser(user) });
  })
);

router.post(
  '/register',
  route(async (req, res) => {
    const name = normalizeEmployeeName(req.body.name);
    if (!name) {
      throw badRequest('Nama karyawan wajib diisi (3-100 huruf, tanpa angka atau simbol).');
    }
    const { googleSub, email, avatarUrl } = await requireGoogle(
      req.body.credential,
      'Sesi Google kedaluwarsa. Login ulang dengan Google.'
    );
    if (email === OWNER_EMAIL) throw badRequest('Akun Owner tidak perlu mendaftar. Silakan login.');

    const [[existing]] = await pool.query('SELECT id FROM users WHERE google_sub = ? OR email = ?', [
      googleSub,
      email,
    ]);
    if (existing) throw conflict('Akun Google ini sudah terdaftar. Silakan login.');

    // 1 nama = 1 orang: tolak nama yang sudah dipakai akun lain (kecuali yang ditolak).
    const [[sameName]] = await pool.query(
      `SELECT id FROM users WHERE LOWER(name) = LOWER(?) AND approval_status <> 'rejected'`,
      [name]
    );
    if (sameName) {
      throw conflict(`Nama "${name}" sudah terdaftar. Tambahkan nama belakang atau hubungi Owner.`);
    }

    try {
      await pool.query(
        `INSERT INTO users (google_sub, name, email, role, position, avatar_url, is_active, approval_status)
         VALUES (?, ?, ?, 'karyawan', 'Karyawan Produksi', ?, 1, 'pending')`,
        [googleSub, name, email, avatarUrl]
      );
    } catch (err) {
      if (err.code === 'ER_DUP_ENTRY') throw conflict('Akun Google ini sudah terdaftar. Silakan login.');
      throw err;
    }

    res.status(201).json({
      account_status: 'pending',
      message: `Pendaftaran atas nama "${name}" terkirim. Tunggu persetujuan Owner, lalu login lagi.`,
    });
  })
);

router.get('/me', requireAuth, (req, res) => {
  res.json({ user: publicUser(req.user) });
});

router.post('/logout', (_req, res) => {
  endSession(res);
  res.json({ message: 'Berhasil keluar' });
});

export default router;
