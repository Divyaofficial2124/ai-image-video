import { Router } from 'express';
import { query } from '../db.js';
import { asyncHandler, authenticate } from '../middleware.js';

export const jobsRouter = Router();
jobsRouter.use(authenticate);

jobsRouter.post('/projects/:projectId', asyncHandler(async (req, res) => {
  res.status(410).json({
    error: 'Legacy mock video jobs are disabled. Use POST /api/generation/projects/:projectId/video.',
  });
}));

jobsRouter.get('/:id', asyncHandler(async (req, res) => {
  const jobs = await query('SELECT * FROM video_jobs WHERE id = :id AND user_id = :userId', {
    id: req.params.id,
    userId: req.user.sub,
  });
  if (!jobs.length) return res.status(404).json({ error: 'Job not found' });
  res.json({ job: jobs[0] });
}));

jobsRouter.get('/projects/:projectId', asyncHandler(async (req, res) => {
  const jobs = await query(
    'SELECT * FROM video_jobs WHERE project_id = :projectId AND user_id = :userId ORDER BY created_at DESC',
    { projectId: req.params.projectId, userId: req.user.sub },
  );
  res.json({ jobs });
}));
