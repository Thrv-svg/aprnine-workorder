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
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS customers (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL UNIQUE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS work_submissions (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  customer_id INT NOT NULL,
  item_name VARCHAR(150) NOT NULL,
  stitch_per_item INT NOT NULL,
  quantity_pcs INT NOT NULL,
  price_per_item DECIMAL(12,2) NOT NULL,
  total_work_value DECIMAL(14,2) NOT NULL,
  employee_wage DECIMAL(14,2) NOT NULL,
  photo_url VARCHAR(500) DEFAULT NULL,
  status ENUM('Menunggu', 'Disetujui', 'Ditolak') NOT NULL DEFAULT 'Menunggu',
  admin_note TEXT DEFAULT NULL,
  submitted_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  approved_at DATETIME NULL DEFAULT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id),
  FOREIGN KEY (customer_id) REFERENCES customers(id)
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
  payment_status ENUM('Belum Dibayar', 'Sudah Dibayar') NOT NULL DEFAULT 'Belum Dibayar',
  paid_at DATETIME NULL DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_period_user (period_id, user_id),
  FOREIGN KEY (period_id) REFERENCES payroll_periods(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id)
);

INSERT IGNORE INTO customers (name) VALUES
  ('CV Maju Jaya'),
  ('PT Sinar Abadi'),
  ('CV Karya Mandiri');