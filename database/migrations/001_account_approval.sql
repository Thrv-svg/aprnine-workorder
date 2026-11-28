-- Akun karyawan baru wajib disetujui Owner sebelum bisa dipakai.
-- Jalankan sekali di database yang dibuat sebelum kolom ini ada.
-- Aman dijalankan ulang.
USE db_workorder_aprnine;

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS approval_status ENUM('pending', 'approved', 'rejected')
  NOT NULL DEFAULT 'pending' AFTER is_active;

-- Owner selalu disetujui. Akun karyawan lama masuk daftar "Menunggu"
-- dan harus disetujui Owner dari menu Akun Karyawan.
UPDATE users SET approval_status = 'approved' WHERE role = 'owner';
