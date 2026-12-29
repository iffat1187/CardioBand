CREATE TABLE users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  username VARCHAR(50) NOT NULL UNIQUE,
  email VARCHAR(100) NOT NULL UNIQUE,
  phone VARCHAR(20) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  -- Raised on a password reset, which makes every earlier login token invalid.
  token_version INT NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE password_resets (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  token_hash CHAR(64) NOT NULL UNIQUE,
  expires_at DATETIME NOT NULL,
  used_at DATETIME NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE devices (
  id INT AUTO_INCREMENT PRIMARY KEY,
  device_id VARCHAR(50) NOT NULL UNIQUE,
  key_hash CHAR(64) NOT NULL,
  pairing_code_hash CHAR(64) NULL,
  pairing_expires_at DATETIME NULL,
  -- UNIQUE allows one belt for each account. Several belts can have no owner.
  owner_id INT NULL UNIQUE,
  activated_at DATETIME NULL,
  FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE reports (
  id INT AUTO_INCREMENT PRIMARY KEY,
  -- UNIQUE makes a repeated save return the first report.
  session_id CHAR(36) NOT NULL UNIQUE,
  user_id INT NOT NULL,
  device_id VARCHAR(50) NOT NULL,
  source ENUM('simulated', 'belt') NOT NULL,
  started_at DATETIME(3) NOT NULL,
  duration_ms INT NOT NULL,
  is_partial BOOLEAN NOT NULL,
  end_reason VARCHAR(40) NULL,
  coverage_percent DOUBLE NULL,
  avg_bpm DOUBLE NULL,
  min_bpm DOUBLE NULL,
  max_bpm DOUBLE NULL,
  sample_rate_hz INT NOT NULL,
  algorithm_version VARCHAR(20) NOT NULL,
  gaps JSON NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX (user_id, started_at)
);

CREATE TABLE report_chunks (
  report_id INT NOT NULL,
  chunk_index INT NOT NULL,
  start_ms INT NOT NULL,
  samples JSON NOT NULL,
  PRIMARY KEY (report_id, chunk_index),
  FOREIGN KEY (report_id) REFERENCES reports(id) ON DELETE CASCADE
);

CREATE TABLE comparison_reports (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  title VARCHAR(150) NOT NULL,
  -- A copy of the compared values, so that deleting a report changes nothing here.
  snapshot JSON NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
