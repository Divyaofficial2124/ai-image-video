import { Router } from 'express';
import { query } from '../db.js';
import { asyncHandler, authenticate } from '../middleware.js';

export const timelineRouter = Router();
timelineRouter.use(authenticate);

timelineRouter.get('/projects/:projectId', asyncHandler(async (req, res) => {
  const tracks = await query(
    `SELECT t.* FROM timeline_tracks t JOIN projects p ON p.id = t.project_id
     WHERE t.project_id = :projectId AND p.user_id = :userId ORDER BY t.sort_order`,
    { projectId: req.params.projectId, userId: req.user.sub },
  );
  const clips = tracks.length
    ? await query(
      `SELECT c.* FROM timeline_clips c JOIN timeline_tracks t ON t.id = c.track_id
       WHERE t.project_id = :projectId ORDER BY c.track_id, c.sort_order`,
      { projectId: req.params.projectId },
    )
    : [];
  for (const track of tracks) {
    track.clips = clips.filter((clip) => clip.track_id === track.id);
  }
  res.json({ tracks });
}));

timelineRouter.post('/projects/:projectId/tracks', asyncHandler(async (req, res) => {
  const result = await query(
    `INSERT INTO timeline_tracks (project_id, name, type, sort_order)
     SELECT p.id, :name, :type, COALESCE(MAX(t.sort_order), -1) + 1
     FROM projects p LEFT JOIN timeline_tracks t ON t.project_id = p.id
     WHERE p.id = :projectId AND p.user_id = :userId
     GROUP BY p.id`,
    {
      projectId: req.params.projectId,
      userId: req.user.sub,
      name: req.body.name ?? 'Track',
      type: req.body.type ?? 'video',
    },
  );
  if (!result.insertId) return res.status(404).json({ error: 'Project not found' });
  res.status(201).json({ id: result.insertId });
}));

timelineRouter.post('/:trackId/clips', asyncHandler(async (req, res) => {
  const result = await query(
    `INSERT INTO timeline_clips (track_id, scene_id, asset_id, name, start_seconds, duration_seconds,
      trim_start, trim_end, transition, sort_order)
     SELECT :trackId, :sceneId, :assetId, :name, :start, :duration, :trimStart, :trimEnd, :transition,
        COALESCE(MAX(c.sort_order), -1) + 1
      FROM timeline_tracks t
      JOIN projects p ON p.id = t.project_id
      LEFT JOIN timeline_clips c ON c.track_id = t.id
      WHERE t.id = :trackId AND p.user_id = :userId
      GROUP BY t.id`,
    {
      trackId: req.params.trackId,
       userId: req.user.sub,
      sceneId: req.body.sceneId ?? null,
      assetId: req.body.assetId ?? null,
      name: req.body.name ?? 'Clip',
      start: Number(req.body.startSeconds) || 0,
      duration: Math.max(0.1, Number(req.body.durationSeconds) || 5),
      trimStart: Number(req.body.trimStart) || 0,
      trimEnd: Number(req.body.trimEnd) || 0,
      transition: req.body.transition ?? 'none',
    },
  );
  if (!result.insertId) return res.status(404).json({ error: 'Track not found' });
  res.status(201).json({ id: result.insertId });
}));

timelineRouter.patch('/clips/:id', asyncHandler(async (req, res) => {
  const fields = ['start_seconds', 'duration_seconds', 'trim_start', 'trim_end', 'transition', 'sort_order', 'track_id'];
  const keys = fields.filter((key) => req.body[key] !== undefined);
  if (!keys.length) return res.status(400).json({ error: 'No supported fields provided' });
  const result = await query(
    `UPDATE timeline_clips c JOIN timeline_tracks t ON t.id = c.track_id JOIN projects p ON p.id = t.project_id
     SET ${keys.map((key) => `c.${key} = :${key}`).join(', ')}
     WHERE c.id = :id AND p.user_id = :userId
       AND NOT EXISTS (
         SELECT 1 FROM timeline_tracks target
         JOIN projects target_project ON target_project.id = target.project_id
         WHERE target.id = COALESCE(:track_id, c.track_id) AND target_project.user_id != :userId
       )`,
    {
      ...Object.fromEntries(keys.map((key) => [key, req.body[key]])),
      track_id: req.body.track_id ?? null,
      id: req.params.id,
      userId: req.user.sub,
    },
  );
  if (!result.affectedRows) return res.status(404).json({ error: 'Clip not found' });
  res.json({ success: true });
}));

timelineRouter.delete('/clips/:id', asyncHandler(async (req, res) => {
  const result = await query(
    `DELETE c FROM timeline_clips c JOIN timeline_tracks t ON t.id = c.track_id JOIN projects p ON p.id = t.project_id
     WHERE c.id = :id AND p.user_id = :userId`,
    { id: req.params.id, userId: req.user.sub },
  );
  if (!result.affectedRows) return res.status(404).json({ error: 'Clip not found' });
  res.status(204).end();
}));
