-- Revisi Kang Wawan (Des 2026):
--   1. Minimal stitching per barang (bisa diubah owner).
--   2. Uang makan per hari masuk kerja (dihitung dari hari upload) + bonus kehadiran mingguan.
--   3. Shift karyawan: siang (Senin-Sabtu) / malam (Minggu malam - Sabtu subuh).
-- Jalankan SEKALI di database yang sudah berjalan (TiDB / MySQL). Aman dijalankan di DB kosong.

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
  -- Uang makan & bonus mulai dihitung dari tanggal ini (periode 14-20 Des 2026).
  ('allowance_start', '2026-12-14');

-- Shift karyawan. Malam: upload jam 12:00 siang s.d. 11:59 besoknya dihitung hari "besok",
-- jadi shift Minggu malam -> Senin subuh tercatat hari Senin.
ALTER TABLE users ADD COLUMN shift ENUM('siang', 'malam') NOT NULL DEFAULT 'siang';

-- Hari kerja (WIB) tiap pekerjaan, diisi saat pertama kali diupload. Dasar uang makan.
ALTER TABLE jobs ADD COLUMN attendance_date DATE NULL;
UPDATE jobs SET attendance_date = DATE(DATE_ADD(submitted_at, INTERVAL 7 HOUR)) WHERE attendance_date IS NULL;
ALTER TABLE jobs ADD INDEX idx_jobs_attendance (user_id, attendance_date);

-- Hari yang uang makannya sudah dibayarkan lewat periode tertentu (tidak dihitung dua kali).
-- Upload yang masuk setelah periodenya ditutup ikut periode berikutnya.
CREATE TABLE IF NOT EXISTS attendance_days (
  user_id INT NOT NULL,
  work_day DATE NOT NULL,
  period_id INT NOT NULL,
  PRIMARY KEY (user_id, work_day),
  KEY idx_attendance_period (period_id),
  FOREIGN KEY (user_id) REFERENCES users(id),
  FOREIGN KEY (period_id) REFERENCES payroll_periods(id) ON DELETE CASCADE
);

-- Rincian gaji per periode. total_wage tetap = gaji dari pekerjaan (25%).
ALTER TABLE payroll_payments ADD COLUMN meal_days INT NOT NULL DEFAULT 0;
ALTER TABLE payroll_payments ADD COLUMN meal_amount DECIMAL(14,2) NOT NULL DEFAULT 0;
ALTER TABLE payroll_payments ADD COLUMN bonus_amount DECIMAL(14,2) NOT NULL DEFAULT 0;
