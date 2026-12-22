USE ai_fashion_studio;

ALTER TABLE media_assets
  MODIFY type ENUM('dress','model','tryon','video','background','audio') NOT NULL DEFAULT 'dress';

ALTER TABLE projects
  ADD COLUMN selected_dress_asset_id BIGINT UNSIGNED NULL AFTER aspect_ratio,
  ADD COLUMN selected_model_asset_id BIGINT UNSIGNED NULL AFTER selected_dress_asset_id,
  ADD COLUMN tryon_asset_id BIGINT UNSIGNED NULL AFTER selected_model_asset_id,
  ADD CONSTRAINT fk_projects_dress FOREIGN KEY (selected_dress_asset_id) REFERENCES media_assets(id) ON DELETE SET NULL,
  ADD CONSTRAINT fk_projects_model FOREIGN KEY (selected_model_asset_id) REFERENCES media_assets(id) ON DELETE SET NULL,
  ADD CONSTRAINT fk_projects_tryon FOREIGN KEY (tryon_asset_id) REFERENCES media_assets(id) ON DELETE SET NULL;

CREATE TABLE generation_jobs (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  project_id BIGINT UNSIGNED NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  type ENUM('model','tryon','video') NOT NULL,
  provider VARCHAR(80) NOT NULL DEFAULT 'fal',
  provider_endpoint VARCHAR(255) NOT NULL,
  provider_job_id VARCHAR(255) NULL,
  status_url VARCHAR(2048) NULL,
  response_url VARCHAR(2048) NULL,
  status ENUM('queued','processing','completed','failed') NOT NULL DEFAULT 'queued',
  progress TINYINT UNSIGNED NOT NULL DEFAULT 0,
  queue_position INT UNSIGNED NULL,
  prompt TEXT NULL,
  input_json JSON NULL,
  output_url VARCHAR(2048) NULL,
  error_message TEXT NULL,
  retry_of_job_id BIGINT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  completed_at TIMESTAMP NULL,
  CONSTRAINT fk_generation_project FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
  CONSTRAINT fk_generation_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_generation_retry FOREIGN KEY (retry_of_job_id) REFERENCES generation_jobs(id) ON DELETE SET NULL,
  INDEX idx_generation_project_created (project_id, created_at),
  INDEX idx_generation_user_status (user_id, status)
) ENGINE=InnoDB;

ALTER TABLE video_jobs
  ADD COLUMN generation_job_id BIGINT UNSIGNED NULL AFTER user_id,
  ADD CONSTRAINT fk_video_generation_job FOREIGN KEY (generation_job_id) REFERENCES generation_jobs(id) ON DELETE SET NULL;
