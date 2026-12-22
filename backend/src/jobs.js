import path from 'path';
import { randomUUID } from 'crypto';
import { query } from './db.js';
import { createProvider } from './providers.js';
import { config } from './config.js';
import { renderMockVideo } from './video.js';

const provider = createProvider();

export async function processVideoJob(jobId) {
  try {
    const jobs = await query(
      `SELECT j.*, p.user_id, p.aspect_ratio FROM video_jobs j JOIN projects p ON p.id = j.project_id WHERE j.id = :jobId`,
      { jobId },
    );
    if (!jobs.length) return;
    const job = jobs[0];
    await query('UPDATE video_jobs SET status = :status, started_at = CURRENT_TIMESTAMP WHERE id = :jobId', {
      jobId,
      status: 'processing',
    });

    const scenes = await query(
      `SELECT s.* FROM scenes s WHERE s.project_id = :projectId ORDER BY s.scene_order LIMIT 1`,
      { projectId: job.project_id },
    );
    const scene = scenes[0] ?? { prompt: 'Fashion editorial sequence', duration_seconds: 5 };
    const providerResult = await provider.generateScene(scene);
    await query(
      'UPDATE video_jobs SET provider_job_id = :providerJobId, provider_mode = :mode WHERE id = :jobId',
      { jobId, providerJobId: providerResult.providerJobId, mode: providerResult.mode },
    );

    let outputUrl = providerResult.outputUrl ?? null;
    if (providerResult.mode === 'mock') {
      const assets = await query(
        `SELECT file_url FROM media_assets WHERE project_id = :projectId AND type IN ('dress', 'model')
         ORDER BY created_at LIMIT 1`,
        { projectId: job.project_id },
      );
      if (!assets.length) throw new Error('Add a dress or model image before generating a video');
      const sourcePath = path.resolve(config.uploadDir, assets[0].file_url.replace(/^\/uploads\//, ''));
      const fileName = `${randomUUID()}.mp4`;
      const outputPath = path.resolve(config.uploadDir, 'generated', fileName);
      await renderMockVideo({
        imagePath: sourcePath,
        outputPath,
        duration: Number(scene.duration_seconds) || 5,
        preset: job.preset,
      });
      outputUrl = `/uploads/generated/${fileName}`;
    } else {
      const status = await provider.getStatus(providerResult.providerJobId);
      if (status.status !== 'completed' || !status.outputUrl) {
        throw new Error(`Provider job is ${status.status}; configure provider polling or webhook handling`);
      }
      outputUrl = status.outputUrl;
    }

    const videoResult = await query(
      `INSERT INTO generated_videos (project_id, user_id, video_job_id, name, file_url, format, aspect_ratio, duration_seconds, status)
       VALUES (:projectId, :userId, :jobId, :name, :fileUrl, 'mp4', :aspectRatio, :duration, 'ready')`,
      {
        projectId: job.project_id,
        userId: job.user_id,
        jobId,
        name: `Fashion export ${new Date().toISOString().slice(0, 10)}`,
        fileUrl: outputUrl,
        aspectRatio: job.aspect_ratio,
        duration: Number(scene.duration_seconds) || 5,
      },
    );
    await query(
      `UPDATE video_jobs SET status = 'completed', output_url = :outputUrl, generated_video_id = :videoId,
       completed_at = CURRENT_TIMESTAMP WHERE id = :jobId`,
      { outputUrl, videoId: videoResult.insertId, jobId },
    );
  } catch (error) {
    await query(
      `UPDATE video_jobs SET status = 'failed', error_message = :message, completed_at = CURRENT_TIMESTAMP WHERE id = :jobId`,
      { message: error.message, jobId },
    );
  }
}
