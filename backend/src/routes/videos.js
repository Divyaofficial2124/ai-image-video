import { Router } from 'express';
import fs from 'fs/promises';
import path from 'path';
import { config } from '../config.js';
import { query } from '../db.js';
import { asyncHandler, authenticate } from '../middleware.js';

export const videosRouter = Router();
videosRouter.use(authenticate);

videosRouter.get('/', asyncHandler(async (req, res) => {
  const videos = await query(
    `SELECT v.*, p.name AS project_name FROM generated_videos v
     JOIN projects p ON p.id = v.project_id
     WHERE v.user_id = :userId AND v.status = 'ready' ORDER BY v.created_at DESC`,
    { userId: req.user.sub },
  );
  res.json({ videos });
}));

videosRouter.delete('/:id', asyncHandler(async (req, res) => {
  const rows = await query(
    'SELECT * FROM generated_videos WHERE id = :id AND user_id = :userId',
    { id: req.params.id, userId: req.user.sub },
  );
  if (!rows.length) return res.status(404).json({ error: 'Video not found' });
  const video = rows[0];
  const result = await query('DELETE FROM generated_videos WHERE id = :id AND user_id = :userId', {
    id: req.params.id,
    userId: req.user.sub,
  });
  if (!result.affectedRows) return res.status(404).json({ error: 'Video not found' });
  if (video.file_url?.startsWith('/uploads/')) {
    const filePath = path.resolve(config.uploadDir, video.file_url.replace(/^\/uploads\//, ''));
    await fs.unlink(filePath).catch(() => {});
  }
  await query(
    'DELETE FROM media_assets WHERE user_id = :userId AND project_id = :projectId AND type = :type AND file_url = :fileUrl',
    { userId: req.user.sub, projectId: video.project_id, type: 'video', fileUrl: video.file_url },
  );
  res.status(204).end();
}));
