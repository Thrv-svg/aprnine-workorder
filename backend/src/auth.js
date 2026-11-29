import jwt from 'jsonwebtoken';
import { OAuth2Client } from 'google-auth-library';
import { pool } from './db.js';
import { GOOGLE_CLIENT_ID, IS_PROD, JWT_SECRET, OWNER_EMAIL } from './config.js';
import { HttpError } from './lib/http.js';

const COOKIE_NAME = 'aprnine_session';
const SESSION_DAYS = 7;
const googleClient = new OAuth2Client(GOOGLE_CLIENT_ID);

export const USER_COLUMNS =
  'id, google_sub, name, email, role, position, avatar_url, is_active, approval_status';

export function publicUser(user) {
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

export function assertGoogleConfigured() {
  if (!GOOGLE_CLIENT_ID || GOOGLE_CLIENT_ID.includes('GANTI_DENGAN')) {
    throw new HttpError(500, 'GOOGLE_CLIENT_ID belum dikonfigurasi');
  }
  if (!OWNER_EMAIL || OWNER_EMAIL.includes('ganti.dengan')) {
    throw new HttpError(500, 'OWNER_EMAIL belum dikonfigurasi');
  }
}

// Verifikasi ID token Google. Return null kalau tidak valid.
export async function verifyGoogleCredential(credential) {
  try {
    const ticket = await googleClient.verifyIdToken({ idToken: credential, audience: GOOGLE_CLIENT_ID });
    const payload = ticket.getPayload();
    if (!payload?.sub || !payload.email || !payload.email_verified) return null;
    const email = payload.email.trim().toLowerCase();
    return {
      googleSub: payload.sub,
      email,
      googleName: (payload.name || email.split('@')[0]).trim(),
      avatarUrl: payload.picture || null,
    };
  } catch (err) {
    console.error('Verifikasi Google gagal:', err.message);
    return null;
  }
}

// Nama karyawan: 3-100 karakter, huruf/spasi/titik/apostrof/strip saja.
export function normalizeEmployeeName(raw) {
  const name = String(raw || '').replace(/\s+/g, ' ').trim();
  if (name.length < 3 || name.length > 100) return null;
  if (!/^[\p{L} .'-]+$/u.test(name)) return null;
  return name;
}

const cookieOptions = () => ({
  httpOnly: true,
  secure: IS_PROD,
  sameSite: IS_PROD ? 'none' : 'lax',
  path: '/',
});

export function startSession(res, user) {
  const token = jwt.sign({ uid: user.id, sub: user.google_sub }, JWT_SECRET, {
    expiresIn: `${SESSION_DAYS}d`,
  });
  res.cookie(COOKIE_NAME, token, { ...cookieOptions(), maxAge: SESSION_DAYS * 24 * 60 * 60 * 1000 });
  return token;
}

export function endSession(res) {
  res.clearCookie(COOKIE_NAME, cookieOptions());
}

export async function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : req.cookies?.[COOKIE_NAME];
  if (!token) {
    return res.status(401).json({ error: 'Sesi tidak ditemukan. Silakan login dengan Google.' });
  }

  let decoded;
  try {
    decoded = jwt.verify(token, JWT_SECRET);
  } catch {
    endSession(res);
    return res.status(401).json({ error: 'Sesi kedaluwarsa. Silakan login kembali.' });
  }

  try {
    const [[user]] = await pool.query(`SELECT ${USER_COLUMNS} FROM users WHERE id = ?`, [decoded.uid]);
    const isOwner = user?.role === 'owner';
    if (
      !user ||
      !user.is_active ||
      user.google_sub !== decoded.sub ||
      (!isOwner && user.approval_status !== 'approved') ||
      (isOwner && (user.email || '').toLowerCase() !== OWNER_EMAIL)
    ) {
      endSession(res);
      return res.status(401).json({ error: 'Akun tidak valid, nonaktif, atau aksesnya dicabut.' });
    }
    req.user = user;
    next();
  } catch (err) {
    next(err);
  }
}

export function requireRole(role) {
  return (req, res, next) => {
    if (req.user?.role !== role) {
      return res.status(403).json({ error: 'Akses ditolak untuk peran akun Anda.' });
    }
    next();
  };
}
