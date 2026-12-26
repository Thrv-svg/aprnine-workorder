-- Skema lengkap untuk database baru. Database lama: jalankan file di folder migrations.
-- Semua kolom DATETIME/TIMESTAMP berisi waktu UTC (backend memakai time_zone '+00:00').
CREATE DATABASE IF NOT EXISTS db_workorder_aprnine;
USE db_workorder_aprnine;

CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  google_sub VARCHAR(64) NULL UNIQUE,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(191) NULL UNIQUE,
  role ENUM('owner', 'karyawan') NOT NULL DEFAULT 'karyawan',
  position VARCHAR(100) NOT NULL DEFAULT 'Karyawan Produksi',
  avatar_url VARCHAR(255) NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  approval_status ENUM('pending', 'approved', 'rejected') NOT NULL DEFAULT 'pending',
  -- Tidak dipakai lagi: shift siang/malam sekarang dibaca otomatis dari jam upload (backend/src/allowances.js).
  shift ENUM('siang', 'malam') NOT NULL DEFAULT 'siang',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS customers (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL UNIQUE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Satu baris = satu pekerjaan. Alur 1 tahap: karyawan kirim pekerjaan + foto sekaligus.
-- Alur status: menunggu_verifikasi -> selesai (diverifikasi owner)
--              menunggu_verifikasi -> dikerjakan (owner minta revisi) -> menunggu_verifikasi
-- Status 'diajukan' & 'ditolak' sisa alur 2 tahap lama, tidak dipakai lagi.
-- target_* dan actual_* berisi angka yang sama pada alur 1 tahap.
CREATE TABLE IF NOT EXISTS jobs (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  customer_id INT NOT NULL,
  item_name VARCHAR(150) NOT NULL,
  target_stitch INT NOT NULL,
  target_qty INT NOT NULL,
  request_note VARCHAR(500) NULL,
  actual_stitch INT NULL,
  actual_qty INT NULL,
  photo_url VARCHAR(500) NULL,
  result_note VARCHAR(500) NULL,
  -- Perkiraan (dari target) saat diajukan, final (dari hasil aktual) setelah hasil dikirim.
  price_per_item DECIMAL(12,2) NOT NULL,
  total_work_value DECIMAL(14,2) NOT NULL,
  employee_wage DECIMAL(14,2) NOT NULL,
  status ENUM('diajukan', 'dikerjakan', 'menunggu_verifikasi', 'selesai', 'ditolak') NOT NULL DEFAULT 'diajukan',
  owner_note VARCHAR(500) NULL,
  reject_reason VARCHAR(500) NULL,
  revision_note VARCHAR(500) NULL,
  submitted_at DATETIME NOT NULL,
  approved_at DATETIME NULL,
  rejected_at DATETIME NULL,
  result_at DATETIME NULL,
  revision_at DATETIME NULL,
  verified_at DATETIME NULL,
  -- Tanggal masuk rekap gaji (WIB), diisi saat diverifikasi.
  work_date DATE NULL,
  -- Tidak dipakai lagi: hari kerja sekarang dihitung dari submitted_at (backend/src/allowances.js).
  attendance_date DATE NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_jobs_user_status (user_id, status),
  KEY idx_jobs_status (status),
  KEY idx_jobs_work_date (work_date),
  KEY idx_jobs_attendance (user_id, attendance_date),
  CONSTRAINT fk_jobs_user FOREIGN KEY (user_id) REFERENCES users(id),
  CONSTRAINT fk_jobs_customer FOREIGN KEY (customer_id) REFERENCES customers(id)
);

CREATE TABLE IF NOT EXISTS payroll_periods (
  id INT AUTO_INCREMENT PRIMARY KEY,
  period_label VARCHAR(100) NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  status ENUM('Terbuka', 'Ditutup') NOT NULL DEFAULT 'Ditutup',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_period_range (start_date, end_date)
);

CREATE TABLE IF NOT EXISTS payroll_payments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  period_id INT NOT NULL,
  user_id INT NOT NULL,
  total_jobs INT NOT NULL DEFAULT 0,
  total_wage DECIMAL(14,2) NOT NULL DEFAULT 0,
  -- Uang makan (hari masuk x nominal, maks. 6 hari per minggu) dan bonus kehadiran, dihitung saat periode ditutup.
  meal_days INT NOT NULL DEFAULT 0,
  meal_amount DECIMAL(14,2) NOT NULL DEFAULT 0,
  bonus_amount DECIMAL(14,2) NOT NULL DEFAULT 0,
  payment_status ENUM('Belum Dibayar', 'Sudah Dibayar') NOT NULL DEFAULT 'Belum Dibayar',
  paid_at DATETIME NULL DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_period_user (period_id, user_id),
  FOREIGN KEY (period_id) REFERENCES payroll_periods(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id)
);

-- Hari yang uang makannya sudah dibayar lewat suatu periode (supaya tidak dihitung dua kali).
CREATE TABLE IF NOT EXISTS attendance_days (
  user_id INT NOT NULL,
  work_day DATE NOT NULL,
  period_id INT NOT NULL,
  PRIMARY KEY (user_id, work_day),
  KEY idx_attendance_period (period_id),
  FOREIGN KEY (user_id) REFERENCES users(id),
  FOREIGN KEY (period_id) REFERENCES payroll_periods(id) ON DELETE CASCADE
);

-- Pengaturan yang bisa diubah owner dari aplikasi.
CREATE TABLE IF NOT EXISTS app_settings (
  setting_key VARCHAR(50) PRIMARY KEY,
  setting_value VARCHAR(100) NOT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

INSERT IGNORE INTO app_settings (setting_key, setting_value) VALUES
  ('min_stitch', '4700'),
  ('meal_allowance', '15000'),
  ('attendance_bonus', '10000'),
  ('allowance_start', '2026-12-14');
