# APR NINE Work System

Sistem input kerja bordir dan penggajian mingguan karyawan.

- Frontend: React + Vite, di Vercel (aprninebordirsistem.vercel.app); GitHub Pages sebagai cadangan
- Backend: Express di Vercel (`backend/`)
- Database: TiDB Cloud (MySQL)
- Foto: Cloudinary

Deploy frontend ke Vercel (dari folder proyek, bukan `backend/`):

```
npm run build:vercel
npx vercel deploy --prebuilt --prod
```

`build:vercel` membuat `.vercel/output` berisi file statis saja, jadi Vercel tidak ikut mendeteksi `backend/`.
Pertama kali, link dulu: `npx vercel link --yes --project aprninebordirsistem`.

## Alur kerja

1. **Karyawan menginput pekerjaan** yang sudah selesai: konsumen, barang, stitching, pcs, foto (kamera/galeri), dan catatan. Status: `menunggu_verifikasi`. Selama belum dicek, karyawan masih bisa mengedit atau membatalkan.
2. **Owner mengecek** foto dan barang fisiknya, lalu:
   - **Verifikasi** (bisa banyak sekaligus). Status jadi `selesai`, pekerjaan terkunci, dan gaji masuk rekap.
   - **Minta revisi** dengan alasan. Status jadi `dikerjakan` (tampil "Perlu revisi"), karyawan memperbaiki lalu mengirim ulang.
3. **Rekap mingguan** (Senin–Minggu, WIB): hanya pekerjaan `selesai` yang dihitung. Owner menekan **Tutup periode & buat penggajian**.
4. **Pembayaran**: owner mencentang karyawan yang sudah dibayar, lalu menekan **Catat pembayaran**.
5. **Arsip**: menu Spreadsheet bisa mengekspor Excel/CSV dan mengunduh semua foto sebagai ZIP, misalnya sebelum database dibersihkan.

Rumus gaji:

- Harga per barang = stitching × 15%
- Total nilai = harga × pcs
- Gaji karyawan = 25% dari total nilai

Aturan periode: pekerjaan masuk rekap pada tanggal diverifikasi. Kalau periode minggu itu sudah ditutup, pekerjaan otomatis masuk periode berikutnya, sehingga gaji tidak hilang dan tidak terhitung dua kali.

## Struktur kode

```
backend/
  api/index.js        entry Vercel
  server.js           server lokal
  src/app.js          rakit Express: CORS, route, error handler
  src/config.js       semua environment variable
  src/db.js           pool MySQL (UTC) + withTransaction
  src/auth.js         login Google, JWT, requireAuth/requireRole
  src/storage.js      upload foto (Cloudinary / lokal)
  src/jobs.js         query tabel jobs + aturan periode
  src/lib/            dates (WIB/minggu), wage, validate, http
  src/routes/         auth, employee (/api/me), owner (/api/owner), payroll
database/
  schema.sql          skema lengkap untuk database baru
  migrations/         perubahan untuk database lama (jalankan berurutan)
src/
  App.jsx             cek sesi, pilih halaman karyawan/owner
  lib/                api, router (hash), useApi, format, week, wage, jobs, export
  components/         AppShell (sidebar + menu HP), Modal, dialog/toast, UI kecil
  pages/employee/     Beranda, Input pekerjaan, Riwayat, Pembayaran
  pages/owner/        Dashboard, Verifikasi, Rekap, Pembayaran, Spreadsheet, Akun
```

## Menjalankan lokal

Isi `.env` dari `.env.example`. Jalankan MySQL/MariaDB, lalu `database/schema.sql`. Setelah itu:

```bash
cd backend && npm install && DB_HOST=127.0.0.1 PORT=3001 node --env-file=../.env server.js
npm install && npx vite --port 5174
```
