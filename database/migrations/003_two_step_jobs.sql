-- Alur 2 tahap: tabel baru `jobs` menggantikan `work_submissions`.
-- Di TiDB SQL Editor: jalankan LANGKAH 1, lalu LANGKAH 2 (klik di dalam statement, lalu Run).

-- LANGKAH 1: buat tabel jobs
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
  work_date DATE NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_jobs_user_status (user_id, status),
  KEY idx_jobs_status (status),
  KEY idx_jobs_work_date (work_date),
  CONSTRAINT fk_jobs_user FOREIGN KEY (user_id) REFERENCES users(id),
  CONSTRAINT fk_jobs_customer FOREIGN KEY (customer_id) REFERENCES customers(id)
);

-- LANGKAH 2: salin data lama (kalau work_submissions kosong, tidak ada yang disalin).
-- Disetujui -> selesai, Ditolak -> ditolak, Menunggu -> menunggu_verifikasi.
INSERT INTO jobs (
  id, user_id, customer_id, item_name, target_stitch, target_qty, actual_stitch, actual_qty, photo_url,
  price_per_item, total_work_value, employee_wage, status, owner_note, reject_reason,
  submitted_at, approved_at, rejected_at, result_at, verified_at, work_date, created_at
)
SELECT
  id, user_id, customer_id, item_name, stitch_per_item, quantity_pcs, stitch_per_item, quantity_pcs, photo_url,
  price_per_item, total_work_value, employee_wage,
  CASE status WHEN 'Disetujui' THEN 'selesai' WHEN 'Ditolak' THEN 'ditolak' ELSE 'menunggu_verifikasi' END,
  CASE WHEN status = 'Disetujui' THEN admin_note END,
  CASE WHEN status = 'Ditolak' THEN COALESCE(admin_note, 'Ditolak oleh Admin.') END,
  submitted_at,
  CASE WHEN status = 'Disetujui' THEN approved_at END,
  CASE WHEN status = 'Ditolak' THEN approved_at END,
  submitted_at,
  CASE WHEN status = 'Disetujui' THEN approved_at END,
  CASE WHEN status = 'Disetujui' THEN DATE(submitted_at) END,
  created_at
FROM work_submissions;

-- OPSIONAL (setelah aplikasi baru jalan normal): hapus tabel lama.
-- DROP TABLE work_submissions;
