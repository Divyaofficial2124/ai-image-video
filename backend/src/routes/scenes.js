import { Router } from 'express';
import { query } from '../db.js';
import { asyncHandler, authenticate } from '../middleware.js';

export const scenesRouter = Router();
scenesRouter.use(authenticate);

async function ownedProject(projectId, userId) {
  const rows = await query('SELECT id FROM projects WHERE id = :projectId AND user_id = :userId', { projectId, userId });
  return rows.length > 0;
}

scenesRouter.post('/projects/:projectId', asyncHandler(async (req, res) => {
  if (!(await ownedProject(req.params.projectId, req.user.sub))) return res.status(404).json({ error: 'Project not found' });
  const result = await query(
    `INSERT INTO scenes (project_id, title, prompt, camera_angle, movement, background, duration_seconds,
      lighting, visual_style, text_overlay, music_url, scene_order)
     VALUES (:projectId, :title, :prompt, :cameraAngle, :movement, :background, :duration, :lighting,
      :visualStyle, :textOverlay, :musicUrl, :sceneOrder)`,
    {
      projectId: req.params.projectId,
      title: (req.body.title ?? 'Untitled scene').trim(),
      prompt: (req.body.prompt ?? '').trim(),
      cameraAngle: req.body.cameraAngle ?? 'eye-level',
      movement: req.body.movement ?? 'walk-forward',
      background: req.body.background ?? 'studio',
      duration: Math.min(20, Math.max(1, Number(req.body.duration) || 5)),
      lighting: req.body.lighting ?? 'soft-studio',
      visualStyle: req.body.visualStyle ?? 'editorial',
      textOverlay: (req.body.textOverlay ?? '').trim(),
      musicUrl: req.body.musicUrl ?? null,
      sceneOrder: Number(req.body.sceneOrder) || 0,
    },
  );
  const scenes = await query('SELECT * FROM scenes WHERE id = :id', { id: result.insertId });
  res.status(201).json({ scene: scenes[0] });
}));

scenesRouter.patch('/:id', asyncHandler(async (req, res) => {
  const allowed = ['title', 'prompt', 'camera_angle', 'movement', 'background', 'duration_seconds', 'lighting', 'visual_style', 'text_overlay', 'music_url', 'scene_order'];
  const keys = allowed.filter((key) => req.body[key] !== undefined);
  if (!keys.length) return res.status(400).json({ error: 'No supported fields provided' });
  const result = await query(
    `UPDATE scenes s JOIN projects p ON p.id = s.project_id SET ${keys.map((key) => `s.${key} = :${key}`).join(', ')}
     WHERE s.id = :id AND p.user_id = :userId`,
    { ...Object.fromEntries(keys.map((key) => [key, req.body[key]])), id: req.params.id, userId: req.user.sub },
  );
  if (!result.affectedRows) return res.status(404).json({ error: 'Scene not found' });
  res.json({ success: true });
}));

scenesRouter.delete('/:id', asyncHandler(async (req, res) => {
  const result = await query(
    `DELETE s FROM scenes s JOIN projects p ON p.id = s.project_id WHERE s.id = :id AND p.user_id = :userId`,
    { id: req.params.id, userId: req.user.sub },
  );
  if (!result.affectedRows) return res.status(404).json({ error: 'Scene not found' });
  res.status(204).end();
}));
