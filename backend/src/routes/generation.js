import { Router } from 'express';
import path from 'path';
import fs from 'fs/promises';
import { config } from '../config.js';
import { query } from '../db.js';
import { asyncHandler, authenticate } from '../middleware.js';
import { createProvider, providerConfiguration } from '../providers.js';
import { downloadMedia, fileToDataUri, saveBase64Image } from '../assetStore.js';
import { reservePVideoGeneration, pvideoDailyStatus, completePVideoReservation, failPVideoReservation } from '../pvideoLimits.js';

export const generationRouter = Router();

const allowedTypes = new Set(['model', 'tryon', 'video', 'text-to-image', 'image-edit', 'image-transform']);
const endpoints = {
  model: config.falModelEndpoint,
  tryon: config.falTryOnEndpoint,
  video: config.falVideoEndpoint,
  'text-to-image': config.falModelEndpoint,
  'image-edit': config.falImageEditEndpoint,
  'image-transform': config.falImageEditEndpoint,
};

function localPath(fileUrl) {
  if (!fileUrl?.startsWith('/uploads/')) throw new Error('Generated input file is not locally available');
  return path.resolve(config.uploadDir, fileUrl.replace(/^\/uploads\//, ''));
}

async function ownedProject(projectId, userId) {
  const rows = await query(
    'SELECT * FROM projects WHERE id = :projectId AND user_id = :userId',
    { projectId, userId },
  );
  return rows[0];
}

async function ownedAsset(assetId, projectId, userId, types) {
  if (!assetId) return null;
  const rows = await query(
    `SELECT * FROM media_assets WHERE id = :assetId AND project_id = :projectId
     AND user_id = :userId AND type = :type`,
    { assetId, projectId, userId, type: types[0] },
  );
  return rows[0];
}

async function createJob({ project, userId, type, prompt, input, retryOfJobId = null }) {
  const provider = type === 'text-to-image' || type === 'image-edit' || (type === 'video' && input.sourceAssetId)
    ? 'cloudflare'
    : 'fal';
  const endpoint = type === 'text-to-image'
    ? config.cloudflareImageModel
    : type === 'image-edit'
      ? config.cloudflareEditModel
      : type === 'video' && input.sourceAssetId
        ? config.cloudflarePVideoModel
      : endpoints[type];
  const result = await query(
    `INSERT INTO generation_jobs
      (project_id, user_id, type, provider, provider_endpoint, status, progress, prompt, input_json, retry_of_job_id)
     VALUES (:projectId, :userId, :type, :provider, :endpoint, 'queued', 0, :prompt, :input, :retryOfJobId)`,
    {
      projectId: project.id,
      userId,
      type,
      provider,
      endpoint,
      prompt,
      input: JSON.stringify(input),
      retryOfJobId,
    },
  );
  return result.insertId;
}

async function submitJob(job, provider) {
  let input;
  if (job.type === 'model') {
    input = await provider.generateModel({
      prompt: job.prompt,
      aspectRatio: job.aspect_ratio,
    });
  } else if (job.type === 'tryon') {
    const data = typeof job.input_json === 'string' ? JSON.parse(job.input_json) : job.input_json;
    const modelAsset = await ownedAsset(data.modelAssetId, job.project_id, job.user_id, ['model']);
    const dressAsset = await ownedAsset(data.dressAssetId, job.project_id, job.user_id, ['dress']);
    if (!modelAsset || !dressAsset) throw new Error('Select both a model image and a dress image before generating a try-on');
    input = await provider.generateTryOn({
      modelImage: await fileToDataUri(localPath(modelAsset.file_url)),
      garmentImage: await fileToDataUri(localPath(dressAsset.file_url)),
      mode: data.mode ?? 'quality',
    });
  } else if (job.type === 'video') {
    const data = typeof job.input_json === 'string' ? JSON.parse(job.input_json) : job.input_json;
    let sourceAsset = null;
    if (data.tryonAssetId) {
      sourceAsset = await ownedAsset(data.tryonAssetId, job.project_id, job.user_id, ['tryon']);
    } else if (data.sourceAssetId) {
      sourceAsset = await ownedAsset(data.sourceAssetId, job.project_id, job.user_id, ['reference']);
    }
    if (!sourceAsset) throw new Error('Select a valid source or approved try-on image before generating video');
    input = await provider.generateVideo({
      prompt: job.prompt,
      startImage: await fileToDataUri(localPath(sourceAsset.file_url), data.sourceAssetId ? 'square' : null),
      duration: data.duration ?? 5,
      generateAudio: Boolean(data.generateAudio),
    });
  } else if (job.type === 'text-to-image') {
    const data = typeof job.input_json === 'string' ? JSON.parse(job.input_json) : job.input_json;
    input = await provider.generateTextImage({
      prompt: job.prompt,
      imageSize: data.imageSize,
      numImages: data.numImages,
    });
  } else {
    const data = typeof job.input_json === 'string' ? JSON.parse(job.input_json) : job.input_json;
    const sourceAsset = await ownedAsset(data.sourceAssetId, job.project_id, job.user_id, ['reference']);
    if (!sourceAsset) throw new Error('Select a valid source image');
    input = await provider.generateEditedImage({
      imageUrl: await fileToDataUri(localPath(sourceAsset.file_url), data.aspectRatio),
      prompt: job.prompt,
      strength: data.strength ?? 0.8,
      numImages: data.numImages,
    });
  }

  await query(
    `UPDATE generation_jobs SET provider_job_id = :providerJobId, status_url = :statusUrl,
     response_url = :responseUrl, status = 'queued', progress = 20, queue_position = :queuePosition
     WHERE id = :id`,
    {
      id: job.id,
      providerJobId: input.providerJobId,
      statusUrl: input.statusUrl,
      responseUrl: input.responseUrl,
      queuePosition: input.queuePosition,
    },
  );
  return input;
}

async function saveCompletedOutput(job, output) {
  if (['text-to-image', 'image-edit', 'image-transform'].includes(job.type)) {
    if (!Array.isArray(output.images) || !output.images.length) {
      throw new Error('Image generation completed without images');
    }
    const data = typeof job.input_json === 'string' ? JSON.parse(job.input_json) : job.input_json;
    const savedImages = [];
    for (let index = 0; index < output.images.length; index += 1) {
      const image = output.images[index];
      const saved = image.base64
        ? await saveBase64Image(image.base64, { aspectRatio: data.aspectRatio ?? job.aspect_ratio })
        : await downloadMedia(image.url, {
          kind: 'image',
          aspectRatio: data.aspectRatio ?? job.aspect_ratio,
        });
      const asset = await query(
        `INSERT INTO media_assets (project_id, user_id, type, name, file_url, mime_type, size_bytes, width, height)
         VALUES (:projectId, :userId, 'generated', :name, :fileUrl, 'image/jpeg', :sizeBytes, :width, :height)`,
        {
          projectId: job.project_id,
          userId: job.user_id,
          name: `AI generated image ${index + 1}`,
          fileUrl: saved.fileUrl,
          sizeBytes: (await fs.stat(saved.filePath)).size,
          width: image.width ?? saved.width ?? null,
          height: image.height ?? saved.height ?? null,
        },
      );
      await query(
        `INSERT INTO generated_images
          (project_id, user_id, generation_job_id, media_asset_id, name, file_url, mime_type, width, height, prompt, style)
         VALUES (:projectId, :userId, :jobId, :assetId, :name, :fileUrl, 'image/jpeg', :width, :height, :prompt, :style)`,
        {
          projectId: job.project_id,
          userId: job.user_id,
          jobId: job.id,
          assetId: asset.insertId,
          name: `AI generated image ${index + 1}`,
          fileUrl: saved.fileUrl,
          width: image.width ?? saved.width ?? null,
          height: image.height ?? saved.height ?? null,
          prompt: job.prompt,
          style: data.style ?? null,
        },
      );
      savedImages.push(saved.fileUrl);
    }
    return savedImages[0];
  }

  if (job.type === 'model') {
    const url = output.images?.[0]?.url;
    if (!url) throw new Error('fal.ai model generation completed without an image');
    const saved = await downloadMedia(url, { kind: 'image', aspectRatio: job.aspect_ratio });
    const asset = await query(
      `INSERT INTO media_assets (project_id, user_id, type, name, file_url, mime_type, size_bytes)
       VALUES (:projectId, :userId, 'model', :name, :fileUrl, 'image/jpeg', :sizeBytes)`,
      {
        projectId: job.project_id,
        userId: job.user_id,
        name: 'AI fashion model',
        fileUrl: saved.fileUrl,
        sizeBytes: (await fs.stat(saved.filePath)).size,
      },
    );
    await query(
      `INSERT INTO models (user_id, project_id, name, source_type, media_asset_id, prompt, provider_job_id, output_url, status)
       VALUES (:userId, :projectId, 'AI fashion model', 'generated', :assetId, :prompt, :providerJobId, :outputUrl, 'ready')`,
      {
        userId: job.user_id,
        projectId: job.project_id,
        assetId: asset.insertId,
        prompt: job.prompt,
        providerJobId: job.provider_job_id,
        outputUrl: saved.fileUrl,
      },
    );
    await query(
      'UPDATE projects SET selected_model_asset_id = :assetId WHERE id = :projectId',
      { assetId: asset.insertId, projectId: job.project_id },
    );
    return saved.fileUrl;
  }

  if (job.type === 'tryon') {
    const url = output.images?.[0]?.url;
    if (!url) throw new Error('fal.ai try-on completed without an image');
    const saved = await downloadMedia(url, { kind: 'image', aspectRatio: job.aspect_ratio });
    const asset = await query(
      `INSERT INTO media_assets (project_id, user_id, type, name, file_url, mime_type, size_bytes)
       VALUES (:projectId, :userId, 'tryon', :name, :fileUrl, 'image/jpeg', :sizeBytes)`,
      {
        projectId: job.project_id,
        userId: job.user_id,
        name: 'AI try-on preview',
        fileUrl: saved.fileUrl,
        sizeBytes: (await fs.stat(saved.filePath)).size,
      },
    );
    await query(
      'UPDATE projects SET tryon_asset_id = :assetId WHERE id = :projectId',
      { assetId: asset.insertId, projectId: job.project_id },
    );
    return saved.fileUrl;
  }

  const url = output.video?.url;
  if (!url) throw new Error('fal.ai video generation completed without a video');
  const saved = await downloadMedia(url, { kind: 'video' });
  const videoAsset = await query(
    `INSERT INTO media_assets (project_id, user_id, type, name, file_url, mime_type, size_bytes)
     VALUES (:projectId, :userId, 'video', :name, :fileUrl, 'video/mp4', :sizeBytes)`,
    {
      projectId: job.project_id,
      userId: job.user_id,
      name: 'AI fashion video',
      fileUrl: saved.fileUrl,
      sizeBytes: (await fs.stat(saved.filePath)).size,
    },
  );
  const data = typeof job.input_json === 'string' ? JSON.parse(job.input_json) : job.input_json;
  const videoJob = await query(
    `INSERT INTO video_jobs
      (project_id, user_id, generation_job_id, provider_job_id, provider_mode, preset, status, output_url, started_at, completed_at)
     VALUES (:projectId, :userId, :generationJobId, :providerJobId, 'http',
       :preset, 'completed', :outputUrl, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
    {
      projectId: job.project_id,
      userId: job.user_id,
      generationJobId: job.id,
      providerJobId: job.provider_job_id,
      outputUrl: saved.fileUrl,
      preset: job.aspect_ratio === '16:9' ? 'youtube' : job.aspect_ratio === '1:1' ? 'square' : 'reels',
    },
  );
  await query(
    `INSERT INTO generated_videos
      (project_id, user_id, video_job_id, name, file_url, format, aspect_ratio, duration_seconds, status)
     VALUES (:projectId, :userId, :videoJobId, :name, :fileUrl, 'mp4', :aspectRatio, :duration, 'ready')`,
    {
      projectId: job.project_id,
      userId: job.user_id,
      videoJobId: videoJob.insertId,
      name: 'AI fashion video',
      fileUrl: saved.fileUrl,
      aspectRatio: job.aspect_ratio,
      duration: data.duration ?? 5,
    },
  );
  await query(
    'UPDATE projects SET status = :status WHERE id = :projectId',
    { status: 'completed', projectId: job.project_id },
  );
  job.outputAssetId = videoAsset.insertId;
  return saved.fileUrl;
}

async function refreshJob(job) {
  if (job.type === 'text-to-image') {
    const provider = createProvider('text-to-image');
    const data = typeof job.input_json === 'string' ? JSON.parse(job.input_json) : job.input_json;
    const result = await provider.generateTextImage({
      prompt: job.prompt,
      imageSize: data.imageSize,
      numImages: 1,
    });
    const outputUrl = await saveCompletedOutput(job, result.output);
    await query(
      `UPDATE generation_jobs SET provider = 'cloudflare', provider_endpoint = :endpoint,
       status = 'completed', progress = 100, output_url = :outputUrl,
       completed_at = CURRENT_TIMESTAMP WHERE id = :id`,
      { endpoint: config.cloudflareImageModel, outputUrl, id: job.id },
    );
    job.status = 'completed';
    job.progress = 100;
    job.output_url = outputUrl;
    return job;
  }

  if (job.type === 'image-edit') {
    const provider = createProvider('image-edit');
    const data = typeof job.input_json === 'string' ? JSON.parse(job.input_json) : job.input_json;
    const sourceAsset = await ownedAsset(data.sourceAssetId, job.project_id, job.user_id, ['reference']);
    if (!sourceAsset) throw new Error('Select a valid source image');
    const imageBuffer = await fs.readFile(localPath(sourceAsset.file_url));
    const result = await provider.generateEditedImage({
      imageBuffer,
      prompt: job.prompt,
    });
    const outputUrl = await saveCompletedOutput(job, result.output);
    await query(
      `UPDATE generation_jobs SET provider = 'cloudflare', provider_endpoint = :endpoint,
       status = 'completed', progress = 100, output_url = :outputUrl,
       completed_at = CURRENT_TIMESTAMP WHERE id = :id`,
      { endpoint: config.cloudflareEditModel, outputUrl, id: job.id },
    );
    job.status = 'completed';
    job.progress = 100;
    job.output_url = outputUrl;
    return job;
  }

  if (job.type === 'video') {
    const data = typeof job.input_json === 'string' ? JSON.parse(job.input_json) : job.input_json;
    if (data.sourceAssetId && !data.tryonAssetId) {
      const sourceAsset = await ownedAsset(data.sourceAssetId, job.project_id, job.user_id, ['reference']);
      if (!sourceAsset) throw new Error('Select a valid source image');
      const sourcePath = localPath(sourceAsset.file_url);
      const stat = await fs.stat(sourcePath);
      if (stat.size > 10 * 1024 * 1024) throw new Error('Source image must be 10 MB or smaller');
      const provider = createProvider('pvideo');
      const response = await provider.generate({
        prompt: job.prompt,
        image: await fileToDataUri(sourcePath),
      });
      const state = response.state ?? (response.result?.video ? 'Completed' : null);
      const videoUrl = response.result?.video ?? response.video;
      if (state === 'Completed' && typeof videoUrl === 'string' && /^https?:\/\//i.test(videoUrl)) {
        const outputUrl = await saveCompletedOutput(job, { video: { url: videoUrl } });
        await query(
          `UPDATE generation_jobs SET provider = 'cloudflare', provider_endpoint = :endpoint,
           status = 'completed', progress = 100, output_url = :outputUrl,
           completed_at = CURRENT_TIMESTAMP WHERE id = :id`,
          { endpoint: config.cloudflarePVideoModel, outputUrl, id: job.id },
        );
        await completePVideoReservation(job.user_id, job.id);
        job.status = 'completed';
        job.progress = 100;
        job.output_url = outputUrl;
        return job;
      }
      if (state && !['Completed', 'Failed', 'Error'].includes(state)) {
        await query(
          `UPDATE generation_jobs SET status = 'processing', progress = 65 WHERE id = :id`,
          { id: job.id },
        );
        job.status = 'processing';
        job.progress = 65;
        return job;
      }
      throw new Error(response.error || 'Cloudflare P-Video did not return a completed video');
    }
  }

  const provider = createProvider();
  let result;
  if (!job.provider_job_id) {
    await submitJob(job, provider);
    const [updated] = await query('SELECT * FROM generation_jobs WHERE id = :id', { id: job.id });
    job = updated;
  }
  result = await provider.getStatus(job);
  if (result.status === 'completed') {
    const outputUrl = await saveCompletedOutput(job, result.output);
    await query(
      `UPDATE generation_jobs SET status = 'completed', progress = 100, output_url = :outputUrl,
       completed_at = CURRENT_TIMESTAMP WHERE id = :id`,
      { outputUrl, id: job.id },
    );
    job.status = 'completed';
    job.progress = 100;
    job.output_url = outputUrl;
  } else {
    await query(
      `UPDATE generation_jobs SET status = :status, progress = :progress, queue_position = :queuePosition
       WHERE id = :id`,
      {
        status: result.status,
        progress: result.progress,
        queuePosition: result.queuePosition,
        id: job.id,
      },
    );
    job.status = result.status;
    job.progress = result.progress;
    job.queue_position = result.queuePosition;
  }
  return job;
}

generationRouter.get('/config', (req, res) => {
  res.json({ configuration: providerConfiguration() });
});

generationRouter.use(authenticate);

generationRouter.get('/pvideo/daily-limit', asyncHandler(async (req, res) => {
  res.json({ pvideoDailyLimit: await pvideoDailyStatus(req.user.sub) });
}));

generationRouter.post('/projects/:projectId/:type', asyncHandler(async (req, res) => {
  const type = req.params.type;
  if (!allowedTypes.has(type)) return res.status(400).json({ error: 'Unsupported generation type' });
  const project = await ownedProject(req.params.projectId, req.user.sub);
  if (!project) return res.status(404).json({ error: 'Project not found' });
  if (type === 'model' && !req.body.prompt?.trim()) {
    return res.status(400).json({ error: 'A model appearance prompt is required' });
  }
  if (type === 'tryon' && (!req.body.dressAssetId || !req.body.modelAssetId)) {
    return res.status(400).json({ error: 'Dress and model assets are required for try-on' });
  }
  if (type === 'video' && ((!req.body.tryonAssetId && !req.body.sourceAssetId) || !req.body.prompt?.trim())) {
    return res.status(400).json({ error: 'A source image and prompt are required' });
  }
  if (['text-to-image', 'image-edit', 'image-transform'].includes(type) && !req.body.prompt?.trim()) {
    return res.status(400).json({ error: 'A prompt is required' });
  }
  if (['image-edit', 'image-transform'].includes(type) && !req.body.sourceAssetId) {
    return res.status(400).json({ error: 'A source image is required' });
  }
  const duration = Number(req.body.duration);
  if (type === 'video' && ![5, 10].includes(duration)) {
    return res.status(400).json({ error: 'Duration must be 5 or 10 seconds' });
  }

  const numImages = Number(req.body.numImages ?? 1);
  if (
    ['text-to-image', 'image-edit', 'image-transform'].includes(type)
    && (!Number.isInteger(numImages) || numImages < 1 || numImages > 4)
  ) {
    return res.status(400).json({ error: 'Number of images must be between 1 and 4' });
  }
  const imageSizes = {
    square: { width: 1024, height: 1024 },
    portrait: { width: 768, height: 1024 },
    landscape: { width: 1024, height: 768 },
    widescreen: { width: 1920, height: 1080 },
    vertical: { width: 1080, height: 1920 },
  };
  const imageSize = imageSizes[req.body.imageSize] ?? imageSizes.square;
  const styleInstructions = {
    realistic: 'Photorealistic, natural details, accurate lighting.',
    anime: 'Anime illustration style, expressive characters, clean cel shading.',
    '3d': 'High-quality 3D render, polished materials, studio lighting.',
    cartoon: 'Friendly cartoon style, bold shapes, clean colors.',
    cinematic: 'Cinematic composition, dramatic lighting, film-grade color.',
    sketch: 'Hand-drawn sketch, visible pencil lines, monochrome art.',
    painting: 'Painterly artwork, rich brushwork, artistic texture.',
    product: 'Professional product photography, clean composition, accurate materials.',
  };
  const style = req.body.style ?? 'realistic';
  const styleInstruction = styleInstructions[style] ?? styleInstructions.realistic;
  const finalPrompt = ['text-to-image', 'image-edit', 'image-transform'].includes(type)
    ? `${req.body.prompt.trim()} ${styleInstruction}${type === 'image-edit' ? ' Preserve the main subject and composition while applying the requested edits.' : ''}${type === 'image-transform' ? ' Transform the source image while preserving recognizable subject structure.' : ''}`
    : req.body.prompt?.trim() ?? null;
  const input = type === 'model'
    ? {}
    : type === 'tryon'
      ? { dressAssetId: req.body.dressAssetId, modelAssetId: req.body.modelAssetId, mode: req.body.mode ?? 'quality' }
      : type === 'video' ? {
        tryonAssetId: req.body.tryonAssetId,
        sourceAssetId: req.body.sourceAssetId,
        duration,
        generateAudio: Boolean(req.body.generateAudio),
      }       : type === 'text-to-image' ? {
        imageSize,
            numImages: 1,
        aspectRatio: req.body.imageSize,
        style: req.body.style ?? 'realistic',
      } : {
        sourceAssetId: req.body.sourceAssetId,
        numImages: type === 'image-edit' ? 1 : numImages,
        strength: Math.min(1, Math.max(0.1, Number(req.body.strength) || 0.8)),
        aspectRatio: req.body.imageSize,
        style: req.body.style ?? 'realistic',
      };
  const jobId = await createJob({
    project,
    userId: req.user.sub,
    type,
    prompt: finalPrompt,
    input,
  });
  const [job] = await query(
    `SELECT g.*, p.aspect_ratio FROM generation_jobs g JOIN projects p ON p.id = g.project_id WHERE g.id = :id`,
    { id: jobId },
  );
  if (type === 'video' && req.body.sourceAssetId) {
    try {
      await reservePVideoGeneration(req.user.sub, jobId);
    } catch (error) {
      await query('DELETE FROM generation_jobs WHERE id = :id AND user_id = :userId', { id: jobId, userId: req.user.sub });
      return res.status(error.status ?? 500).json({ error: error.message, pvideoDailyLimit: await pvideoDailyStatus(req.user.sub) });
    }
  }
  try {
    await refreshJob(job);
  } catch (error) {
    if (type === 'video' && req.body.sourceAssetId) {
      await failPVideoReservation(req.user.sub, jobId);
    }
    await query(
      `UPDATE generation_jobs SET status = 'failed', progress = 0, error_message = :message WHERE id = :id`,
      { message: error.message, id: jobId },
    );
    return res.status(error.status ?? 500).json({ error: error.message });
  }
  const [updated] = await query('SELECT * FROM generation_jobs WHERE id = :id', { id: jobId });
  res.status(updated.status === 'completed' ? 201 : 202).json({ job: updated });
}));

generationRouter.get('/jobs/:id', asyncHandler(async (req, res) => {
  const rows = await query(
    `SELECT g.*, p.aspect_ratio FROM generation_jobs g JOIN projects p ON p.id = g.project_id
     WHERE g.id = :id AND g.user_id = :userId`,
    { id: req.params.id, userId: req.user.sub },
  );
  if (!rows.length) return res.status(404).json({ error: 'Generation job not found' });
  let job = rows[0];
  if (!['completed', 'failed'].includes(job.status)) {
    try {
      job = await refreshJob(job);
    } catch (error) {
      const data = typeof job.input_json === 'string' ? JSON.parse(job.input_json) : job.input_json;
      if (job.type === 'video' && data?.sourceAssetId) await failPVideoReservation(job.user_id, job.id);
      await query(
        `UPDATE generation_jobs SET status = 'failed', error_message = :message WHERE id = :id`,
        { message: error.message, id: job.id },
      );
      job.status = 'failed';
      job.error_message = error.message;
      return res.status(error.status ?? 500).json({ error: error.message, job });
    }
  }
  res.json({ job });
}));

generationRouter.get('/projects/:projectId/images', asyncHandler(async (req, res) => {
  const project = await ownedProject(req.params.projectId, req.user.sub);
  if (!project) return res.status(404).json({ error: 'Project not found' });
  const images = await query(
    `SELECT gi.*, gj.type AS generation_type, gj.status AS generation_status
     FROM generated_images gi LEFT JOIN generation_jobs gj ON gj.id = gi.generation_job_id
     WHERE gi.project_id = :projectId AND gi.user_id = :userId ORDER BY gi.created_at DESC`,
    { projectId: req.params.projectId, userId: req.user.sub },
  );
  res.json({ images });
}));

generationRouter.delete('/images/:id', asyncHandler(async (req, res) => {
  const images = await query(
    'SELECT * FROM generated_images WHERE id = :id AND user_id = :userId',
    { id: req.params.id, userId: req.user.sub },
  );
  if (!images.length) return res.status(404).json({ error: 'Generated image not found' });
  const filePath = localPath(images[0].file_url);
  await fs.unlink(filePath).catch(() => {});
  if (images[0].media_asset_id) {
    await query('DELETE FROM media_assets WHERE id = :id AND user_id = :userId', {
      id: images[0].media_asset_id,
      userId: req.user.sub,
    });
  }
  await query('DELETE FROM generated_images WHERE id = :id', { id: req.params.id });
  res.status(204).end();
}));

generationRouter.post('/jobs/:id/retry', asyncHandler(async (req, res) => {
  const rows = await query(
    `SELECT g.*, p.aspect_ratio FROM generation_jobs g JOIN projects p ON p.id = g.project_id
     WHERE g.id = :id AND g.user_id = :userId`,
    { id: req.params.id, userId: req.user.sub },
  );
  if (!rows.length) return res.status(404).json({ error: 'Generation job not found' });
  const original = rows[0];
  const project = await ownedProject(original.project_id, req.user.sub);
  const input = typeof original.input_json === 'string' ? JSON.parse(original.input_json) : original.input_json;
  const jobId = await createJob({
    project,
    userId: req.user.sub,
    type: original.type,
    prompt: original.prompt,
    input,
    retryOfJobId: original.id,
  });
  const [job] = await query(
    `SELECT g.*, p.aspect_ratio FROM generation_jobs g JOIN projects p ON p.id = g.project_id WHERE g.id = :id`,
    { id: jobId },
  );
  if (original.type === 'video' && input.sourceAssetId) {
    try {
      await reservePVideoGeneration(req.user.sub, jobId);
    } catch (error) {
      await query('DELETE FROM generation_jobs WHERE id = :id', { id: jobId });
      return res.status(error.status ?? 500).json({ error: error.message, pvideoDailyLimit: await pvideoDailyStatus(req.user.sub) });
    }
  }
  try {
    await refreshJob(job);
  } catch (error) {
    if (original.type === 'video' && input.sourceAssetId) await failPVideoReservation(req.user.sub, jobId);
    throw error;
  }
  const [updated] = await query('SELECT * FROM generation_jobs WHERE id = :id', { id: jobId });
  res.status(202).json({ job: updated });
}));
