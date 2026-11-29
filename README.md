# APR NINE Work System

Sistem input kerja bordir dan penggajian mingguan karyawan.

- Frontend: React + Vite, di GitHub Pages
- Backend: Express di Vercel (`backend/`)
- Database: TiDB Cloud (MySQL)
- Foto: Cloudinary

## Alur kerja (2 tahap)

1. **Karyawan mengajukan** pekerjaan: konsumen, barang, target stitching, dan target pcs. Status: `diajukan`.
2. **Owner memutuskan**:
   - Setujui (bisa banyak sekaligus). Status jadi `dikerjakan`.
   - Tolak dengan alasan wajib. Status jadi `ditolak`, lalu karyawan bisa **Ajukan ulang** dengan data lama terisi otomatis.
3. **Karyawan mengirim hasil**: jumlah selesai, stitching aktual, foto, dan catatan. Status: `menunggu_verifikasi`.
4. **Owner memverifikasi**:
   - Verifikasi hasil. Status jadi `selesai` dan pekerjaan terkunci.
   - Minta revisi dengan alasan. Status kembali `dikerjakan` dan karyawan mengirim ulang (foto lama boleh dipakai lagi).
5. **Rekap mingguan** (Senin–Minggu, WIB): hanya pekerjaan `selesai` yang dihitung. Owner menekan **Tutup periode & buat penggajian**.
6. **Pembayaran**: owner mencentang karyawan yang sudah dibayar, lalu menekan **Catat pembayaran**.

Rumus gaji:

- Harga per barang = stitching × 15%
- Total nilai = harga × pcs
- Gaji karyawan = 25% dari total nilai

Saat diajukan, gaji masih berupa perkiraan dari target. Setelah hasil dikirim, gaji final dihitung dari angka aktual.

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
  pages/employee/     Beranda, Ajukan, Input hasil, Riwayat, Pembayaran
  pages/owner/        Dashboard, Verifikasi, Rekap, Pembayaran, Spreadsheet, Akun
```

## Menjalankan lokal

Isi `.env` dari `.env.example`. Jalankan MySQL/MariaDB, lalu `database/schema.sql`. Setelah itu:

```bash
cd backend && npm install && DB_HOST=127.0.0.1 PORT=3001 node --env-file=../.env server.js
npm install && npx vite --port 5174
```
