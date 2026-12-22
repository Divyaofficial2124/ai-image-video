import { Router } from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs/promises';
import { v4 as uuid } from 'uuid';
import { config } from '../config.js';
import { query } from '../db.js';
import { asyncHandler, authenticate } from '../middleware.js';
import { processImage, publicUploadUrl } from '../media.js';

export const mediaRouter = Router();
mediaRouter.use(authenticate);

await fs.mkdir(config.uploadDir, { recursive: true });
const upload = multer({
  dest: config.uploadDir,
  limits: { fileSize: 25 * 1024 * 1024, files: 12 },
  fileFilter(req, file, callback) {
    if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'].includes(file.mimetype)) {
      const error = new Error('Only JPEG, PNG, WebP, GIF, and AVIF images are allowed');
      error.status = 400;
      return callback(error);
    }
    callback(null, true);
  },
});

mediaRouter.post('/projects/:projectId', upload.array('files', 12), asyncHandler(async (req, res) => {
  const projects = await query('SELECT id FROM projects WHERE id = :projectId AND user_id = :userId', {
    projectId: req.params.projectId,
    userId: req.user.sub,
  });
  if (!projects.length) return res.status(404).json({ error: 'Project not found' });
  if (!req.files?.length) return res.status(400).json({ error: 'At least one file is required' });
  if (!['dress', 'model', 'reference'].includes(req.body.type)) {
    return res.status(400).json({ error: 'Asset type must be dress, model, or reference' });
  }

  const assets = [];
  for (const file of req.files) {
    const outputName = `${uuid()}.jpg`;
    const outputPath = await processImage(file.path, outputName);
    const metadata = await import('sharp').then(({ default: sharp }) => sharp(outputPath).metadata());
    const result = await query(
      `INSERT INTO media_assets (project_id, user_id, type, name, file_url, mime_type, size_bytes, width, height)
       VALUES (:projectId, :userId, :type, :name, :fileUrl, 'image/jpeg', :sizeBytes, :width, :height)`,
      {
        projectId: req.params.projectId,
        userId: req.user.sub,
        type: req.body.type,
        name: file.originalname,
        fileUrl: publicUploadUrl(outputPath),
        sizeBytes: (await fs.stat(outputPath)).size,
        width: metadata.width,
        height: metadata.height,
      },
    );
    assets.push({ id: result.insertId, name: file.originalname, file_url: publicUploadUrl(outputPath), type: req.body.type });
  }
  res.status(201).json({ assets });
}));

mediaRouter.delete('/:id', asyncHandler(async (req, res) => {
  const assets = await query('SELECT file_url FROM media_assets WHERE id = :id AND user_id = :userId', {
    id: req.params.id,
    userId: req.user.sub,
  });
  if (!assets.length) return res.status(404).json({ error: 'Asset not found' });
  const filePath = path.resolve(config.uploadDir, assets[0].file_url.replace(/^\/uploads\//, ''));
  await fs.unlink(filePath).catch(() => {});
  await query('DELETE FROM media_assets WHERE id = :id', { id: req.params.id });
  res.status(204).end();
}));
