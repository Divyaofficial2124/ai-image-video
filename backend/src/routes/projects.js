import { Router } from 'express';
import { query } from '../db.js';
import { asyncHandler, authenticate } from '../middleware.js';
import { requireFields } from '../validation.js';

export const projectsRouter = Router();
projectsRouter.use(authenticate);

projectsRouter.get('/', asyncHandler(async (req, res) => {
  const projects = await query(
    `SELECT p.*, COUNT(DISTINCT s.id) AS scene_count,
      (SELECT COUNT(*) FROM generated_videos gv WHERE gv.project_id = p.id) AS video_count
     FROM projects p LEFT JOIN scenes s ON s.project_id = p.id
     WHERE p.user_id = :userId GROUP BY p.id ORDER BY p.updated_at DESC`,
    { userId: req.user.sub },
  );
  res.json({ projects });
}));

projectsRouter.post('/', asyncHandler(async (req, res) => {
  requireFields(req.body, ['name']);
  const result = await query(
    `INSERT INTO projects (user_id, name, description, aspect_ratio, status)
     VALUES (:userId, :name, :description, :aspectRatio, 'draft')`,
    {
      userId: req.user.sub,
      name: req.body.name.trim(),
      description: (req.body.description ?? '').trim(),
      aspectRatio: ['9:16', '16:9', '1:1'].includes(req.body.aspectRatio) ? req.body.aspectRatio : '9:16',
    },
  );
  const projects = await query('SELECT * FROM projects WHERE id = :id', { id: result.insertId });
  res.status(201).json({ project: projects[0] });
}));

projectsRouter.get('/:id', asyncHandler(async (req, res) => {
  const projects = await query('SELECT * FROM projects WHERE id = :id AND user_id = :userId', {
    id: req.params.id,
    userId: req.user.sub,
  });
  if (!projects.length) return res.status(404).json({ error: 'Project not found' });
  const [scenes, assets, tracks, videos, generationJobs] = await Promise.all([
    query('SELECT * FROM scenes WHERE project_id = :id ORDER BY scene_order', { id: req.params.id }),
    query('SELECT * FROM media_assets WHERE project_id = :id ORDER BY created_at DESC', { id: req.params.id }),
    query('SELECT * FROM timeline_tracks WHERE project_id = :id ORDER BY sort_order', { id: req.params.id }),
    query('SELECT * FROM generated_videos WHERE project_id = :id ORDER BY created_at DESC', { id: req.params.id }),
    query('SELECT * FROM generation_jobs WHERE project_id = :id ORDER BY created_at DESC', { id: req.params.id }),
  ]);
  res.json({ project: projects[0], scenes, assets, tracks, videos, generationJobs });
}));

projectsRouter.patch('/:id', asyncHandler(async (req, res) => {
  const allowed = ['name', 'description', 'aspect_ratio', 'status', 'selected_dress_asset_id', 'selected_model_asset_id', 'tryon_asset_id'];
  const updates = allowed.filter((key) => req.body[key] !== undefined);
  if (!updates.length) return res.status(400).json({ error: 'No supported fields provided' });
  const setClause = updates.map((key) => `${key} = :${key}`).join(', ');
  const params = Object.fromEntries(updates.map((key) => [key, req.body[key]]));
  const result = await query(
    `UPDATE projects SET ${setClause}, updated_at = CURRENT_TIMESTAMP WHERE id = :id AND user_id = :userId`,
    { ...params, id: req.params.id, userId: req.user.sub },
  );
  if (!result.affectedRows) return res.status(404).json({ error: 'Project not found' });
  res.json({ success: true });
}));

projectsRouter.delete('/:id', asyncHandler(async (req, res) => {
  const result = await query('DELETE FROM projects WHERE id = :id AND user_id = :userId', {
    id: req.params.id,
    userId: req.user.sub,
  });
  if (!result.affectedRows) return res.status(404).json({ error: 'Project not found' });
  res.status(204).end();
}));
