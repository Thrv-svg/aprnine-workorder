-- Waktu asli pekerjaan dikirim (submitted_at bisa diisi karyawan, jadi tidak bisa dipakai).
-- Dipakai backend untuk menolak kiriman kembar akibat klik dobel / koneksi lambat.
-- Aman dijalankan ulang.
USE db_workorder_aprnine;

ALTER TABLE work_submissions
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP;
