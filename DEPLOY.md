# Deploy Online — APR NINE Work System

Susunan online (semua gratis):

```
HP/laptop karyawan & Admin
        │
        ▼
Frontend  : GitHub Pages  → https://thrv-svg.github.io/aprnine-workorder/
        │  fetch /api/...
        ▼
Backend   : Render (Node/Express, folder backend/)
        ├──► Database : TiDB Cloud Serverless (MySQL)
        └──► Foto     : Cloudinary
```

Docker **tidak dipakai** untuk online. Docker hanya opsi menjalankan di laptop.

---

## 1. Database — TiDB Cloud Serverless

1. Daftar di https://tidbcloud.com → buat cluster **Serverless** (region Singapore paling dekat).
2. Buka cluster → **Connect** → pilih *General* / *Node.js*. Catat:
   - Host (mis. `gateway01.ap-southeast-1.prod.aws.tidbcloud.com`)
   - Port `4000`
   - User (mis. `xxxxxxxx.root`)
   - Password (klik *Generate password*, simpan, **jangan ditempel di chat**)
3. Buka **SQL Editor** → tempel seluruh isi `database/schema.sql` → **Run**.
   - Kalau database sudah pernah dibuat dengan schema lama, jalankan juga
     `database/migrations/001_account_approval.sql`.

## 2. Foto — Cloudinary

1. Daftar di https://cloudinary.com (paket Free).
2. Dashboard → catat **Cloud name**, **API Key**, **API Secret**.

## 3. Backend — Render

1. Daftar di https://render.com pakai akun GitHub yang punya akses ke repo `thrv-svg/aprnine-workorder`.
2. **New → Blueprint** → pilih repo `aprnine-workorder` → Render membaca `render.yaml`.
3. Isi nilai yang diminta:

   | Key | Isi |
   |---|---|
   | `DB_HOST` | host TiDB |
   | `DB_USER` | user TiDB |
   | `DB_PASSWORD` | password TiDB |
   | `GOOGLE_CLIENT_ID` | client ID Google (sama dengan di `.env`) |
   | `OWNER_EMAIL` | email Google Admin/Owner |
   | `CLOUDINARY_CLOUD_NAME` / `_API_KEY` / `_API_SECRET` | dari Cloudinary |

   `JWT_SECRET` dibuat otomatis. `DB_SSL`, `DB_PORT`, `NODE_ENV`, `FRONTEND_ORIGINS` sudah diisi `render.yaml`.
4. **Apply** → tunggu build selesai → buka
   `https://<nama-service>.onrender.com/api/health`
   Harus muncul: `{"status":"ok","database":"connected","storage":"cloudinary"}`

> Render gratis tidur setelah 15 menit tanpa pemakaian. Buka pertama berikutnya ±30–60 detik.

## 4. Sambungkan frontend ke backend

GitHub repo → **Settings → Secrets and variables → Actions → Variables**:

- `VITE_API_BASE_URL` = `https://<nama-service>.onrender.com/api`
- `VITE_GOOGLE_CLIENT_ID` = client ID Google (sudah ada)

Lalu **Actions → Deploy Frontend to GitHub Pages → Run workflow**.
Workflow sengaja gagal kalau `VITE_API_BASE_URL` masih `localhost`.

## 5. Google Cloud Console

APIs & Services → Credentials → OAuth client ID kamu → **Authorized JavaScript origins**, tambahkan:

- `https://thrv-svg.github.io`
- `http://localhost:5174` (untuk tes lokal)

## 6. Tes

1. Buka https://thrv-svg.github.io/aprnine-workorder/
2. Login dengan email Owner → masuk panel Admin.
3. Dari HP lain, login dengan Google karyawan → isi nama → "menunggu persetujuan".
4. Admin → tab **Akun Karyawan** → **Setujui**.
5. Karyawan login lagi → input pekerjaan → Admin verifikasi di **Verifikasi Pekerjaan**.
