USE ai_fashion_studio;

CREATE TABLE IF NOT EXISTS pvideo_usage (
  user_id BIGINT UNSIGNED NOT NULL,
  india_date DATE NOT NULL,
  successful_count INT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, india_date),
  CONSTRAINT fk_pvideo_usage_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS pvideo_reservations (
  generation_job_id BIGINT UNSIGNED NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  india_date DATE NOT NULL,
  status ENUM('active','completed','failed') NOT NULL DEFAULT 'active',
  expires_at TIMESTAMP NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (generation_job_id),
  INDEX idx_pvideo_reservations_user_date_status (user_id, india_date, status),
  CONSTRAINT fk_pvideo_reservation_job FOREIGN KEY (generation_job_id) REFERENCES generation_jobs(id) ON DELETE CASCADE,
  CONSTRAINT fk_pvideo_reservation_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;
