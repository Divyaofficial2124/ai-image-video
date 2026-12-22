USE ai_fashion_studio;

ALTER TABLE media_assets
  MODIFY type ENUM('dress','model','reference','tryon','video','generated','background','audio') NOT NULL DEFAULT 'dress';

ALTER TABLE generation_jobs
  MODIFY type ENUM('model','tryon','video','text-to-image','image-edit','image-transform') NOT NULL;

CREATE TABLE IF NOT EXISTS generated_images (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  project_id BIGINT UNSIGNED NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  generation_job_id BIGINT UNSIGNED NULL,
  media_asset_id BIGINT UNSIGNED NULL,
  name VARCHAR(255) NOT NULL,
  file_url VARCHAR(2048) NOT NULL,
  mime_type VARCHAR(100) NOT NULL DEFAULT 'image/jpeg',
  width INT UNSIGNED NULL,
  height INT UNSIGNED NULL,
  prompt TEXT NULL,
  style VARCHAR(80) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_generated_images_project FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
  CONSTRAINT fk_generated_images_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_generated_images_job FOREIGN KEY (generation_job_id) REFERENCES generation_jobs(id) ON DELETE SET NULL,
  CONSTRAINT fk_generated_images_asset FOREIGN KEY (media_asset_id) REFERENCES media_assets(id) ON DELETE SET NULL,
  INDEX idx_generated_images_user_created (user_id, created_at)
) ENGINE=InnoDB;
