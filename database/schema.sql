CREATE DATABASE IF NOT EXISTS ai_fashion_studio CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE ai_fashion_studio;

CREATE TABLE users (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(255) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE projects (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  name VARCHAR(180) NOT NULL,
  description TEXT NULL,
  aspect_ratio ENUM('9:16','16:9','1:1') NOT NULL DEFAULT '9:16',
  selected_dress_asset_id BIGINT UNSIGNED NULL,
  selected_model_asset_id BIGINT UNSIGNED NULL,
  tryon_asset_id BIGINT UNSIGNED NULL,
  status ENUM('draft','rendering','completed','failed') NOT NULL DEFAULT 'draft',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_projects_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_projects_user_updated (user_id, updated_at)
) ENGINE=InnoDB;

CREATE TABLE media_assets (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  project_id BIGINT UNSIGNED NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  type ENUM('dress','model','reference','tryon','video','generated','background','audio') NOT NULL DEFAULT 'dress',
  name VARCHAR(255) NOT NULL,
  file_url VARCHAR(2048) NOT NULL,
  mime_type VARCHAR(100) NOT NULL,
  size_bytes BIGINT UNSIGNED NOT NULL,
  width INT UNSIGNED NULL,
  height INT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_assets_project FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
  CONSTRAINT fk_assets_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_assets_project (project_id)
) ENGINE=InnoDB;

ALTER TABLE projects
  ADD CONSTRAINT fk_projects_dress FOREIGN KEY (selected_dress_asset_id) REFERENCES media_assets(id) ON DELETE SET NULL,
  ADD CONSTRAINT fk_projects_model FOREIGN KEY (selected_model_asset_id) REFERENCES media_assets(id) ON DELETE SET NULL,
  ADD CONSTRAINT fk_projects_tryon FOREIGN KEY (tryon_asset_id) REFERENCES media_assets(id) ON DELETE SET NULL;

CREATE TABLE models (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  project_id BIGINT UNSIGNED NULL,
  name VARCHAR(180) NOT NULL,
  source_type ENUM('uploaded','generated') NOT NULL,
  media_asset_id BIGINT UNSIGNED NULL,
  prompt TEXT NULL,
  provider_job_id VARCHAR(255) NULL,
  output_url VARCHAR(2048) NULL,
  status ENUM('queued','processing','ready','failed') NOT NULL DEFAULT 'queued',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_models_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_models_project FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE SET NULL,
  CONSTRAINT fk_models_asset FOREIGN KEY (media_asset_id) REFERENCES media_assets(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE scenes (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  project_id BIGINT UNSIGNED NOT NULL,
  model_id BIGINT UNSIGNED NULL,
  dress_asset_id BIGINT UNSIGNED NULL,
  title VARCHAR(180) NOT NULL,
  prompt TEXT NOT NULL,
  camera_angle VARCHAR(80) NOT NULL DEFAULT 'eye-level',
  movement VARCHAR(80) NOT NULL DEFAULT 'walk-forward',
  background VARCHAR(80) NOT NULL DEFAULT 'studio',
  duration_seconds DECIMAL(5,2) NOT NULL DEFAULT 5,
  lighting VARCHAR(80) NOT NULL DEFAULT 'soft-studio',
  visual_style VARCHAR(80) NOT NULL DEFAULT 'editorial',
  text_overlay VARCHAR(500) NULL,
  music_url VARCHAR(2048) NULL,
  scene_order INT UNSIGNED NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_scenes_project FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
  CONSTRAINT fk_scenes_model FOREIGN KEY (model_id) REFERENCES models(id) ON DELETE SET NULL,
  CONSTRAINT fk_scenes_dress FOREIGN KEY (dress_asset_id) REFERENCES media_assets(id) ON DELETE SET NULL,
  INDEX idx_scenes_project_order (project_id, scene_order)
) ENGINE=InnoDB;

CREATE TABLE timeline_tracks (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  project_id BIGINT UNSIGNED NOT NULL,
  name VARCHAR(120) NOT NULL,
  type ENUM('video','audio','text') NOT NULL,
  sort_order INT UNSIGNED NOT NULL DEFAULT 0,
  is_muted BOOLEAN NOT NULL DEFAULT FALSE,
  is_hidden BOOLEAN NOT NULL DEFAULT FALSE,
  CONSTRAINT fk_tracks_project FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
  INDEX idx_tracks_project_order (project_id, sort_order)
) ENGINE=InnoDB;

CREATE TABLE timeline_clips (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  track_id BIGINT UNSIGNED NOT NULL,
  scene_id BIGINT UNSIGNED NULL,
  asset_id BIGINT UNSIGNED NULL,
  name VARCHAR(180) NOT NULL,
  start_seconds DECIMAL(10,2) NOT NULL DEFAULT 0,
  duration_seconds DECIMAL(10,2) NOT NULL DEFAULT 5,
  trim_start DECIMAL(10,2) NOT NULL DEFAULT 0,
  trim_end DECIMAL(10,2) NOT NULL DEFAULT 0,
  transition VARCHAR(80) NOT NULL DEFAULT 'none',
  sort_order INT UNSIGNED NOT NULL DEFAULT 0,
  CONSTRAINT fk_clips_track FOREIGN KEY (track_id) REFERENCES timeline_tracks(id) ON DELETE CASCADE,
  CONSTRAINT fk_clips_scene FOREIGN KEY (scene_id) REFERENCES scenes(id) ON DELETE SET NULL,
  CONSTRAINT fk_clips_asset FOREIGN KEY (asset_id) REFERENCES media_assets(id) ON DELETE SET NULL,
  INDEX idx_clips_track_order (track_id, sort_order)
) ENGINE=InnoDB;

CREATE TABLE video_jobs (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  project_id BIGINT UNSIGNED NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  provider_job_id VARCHAR(255) NULL,
  provider_mode ENUM('mock','http') NOT NULL DEFAULT 'mock',
  preset ENUM('reels','youtube','square') NOT NULL DEFAULT 'reels',
  status ENUM('queued','processing','completed','failed') NOT NULL DEFAULT 'queued',
  output_url VARCHAR(2048) NULL,
  error_message TEXT NULL,
  generated_video_id BIGINT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  started_at TIMESTAMP NULL,
  completed_at TIMESTAMP NULL,
  CONSTRAINT fk_jobs_project FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
  CONSTRAINT fk_jobs_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_jobs_user_created (user_id, created_at)
) ENGINE=InnoDB;

CREATE TABLE generation_jobs (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  project_id BIGINT UNSIGNED NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  type ENUM('model','tryon','video','text-to-image','image-edit','image-transform') NOT NULL,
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

CREATE TABLE generated_images (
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

ALTER TABLE video_jobs
  ADD COLUMN generation_job_id BIGINT UNSIGNED NULL AFTER user_id,
  ADD CONSTRAINT fk_video_generation_job FOREIGN KEY (generation_job_id) REFERENCES generation_jobs(id) ON DELETE SET NULL;

CREATE TABLE generated_videos (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  project_id BIGINT UNSIGNED NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  video_job_id BIGINT UNSIGNED NULL,
  name VARCHAR(255) NOT NULL,
  file_url VARCHAR(2048) NOT NULL,
  format VARCHAR(20) NOT NULL DEFAULT 'mp4',
  aspect_ratio ENUM('9:16','16:9','1:1') NOT NULL,
  duration_seconds DECIMAL(10,2) NOT NULL,
  status ENUM('processing','ready','failed') NOT NULL DEFAULT 'processing',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_videos_project FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
  CONSTRAINT fk_videos_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_videos_job FOREIGN KEY (video_job_id) REFERENCES video_jobs(id) ON DELETE SET NULL,
  INDEX idx_videos_user_created (user_id, created_at)
) ENGINE=InnoDB;
