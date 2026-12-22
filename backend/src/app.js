import express from 'express';
import cors from 'cors';
import path from 'path';
import { config } from './config.js';
import { checkDatabase } from './db.js';
import { asyncHandler, errorHandler } from './middleware.js';
import { authRouter } from './routes/auth.js';
import { projectsRouter } from './routes/projects.js';
import { mediaRouter } from './routes/media.js';
import { scenesRouter } from './routes/scenes.js';
import { timelineRouter } from './routes/timeline.js';
import { jobsRouter } from './routes/jobs.js';
import { videosRouter } from './routes/videos.js';
import { generationRouter } from './routes/generation.js';

export const app = express();

app.use(cors({
  origin(origin, callback) {
    if (!origin || config.allowedClientOrigins.includes(origin)) {
      return callback(null, true);
    }
    return callback(null, false);
  },
  credentials: true,
}));
app.use(express.json({ limit: '1mb' }));
app.use('/uploads', express.static(path.resolve(config.uploadDir)));

app.get('/api/health', asyncHandler(async (req, res) => {
  await checkDatabase();
  res.json({ status: 'ok', aiProvider: config.aiProvider });
}));
app.use('/api/auth', authRouter);
app.use('/api/projects', projectsRouter);
app.use('/api/media', mediaRouter);
app.use('/api/scenes', scenesRouter);
app.use('/api/timeline', timelineRouter);
app.use('/api/jobs', jobsRouter);
app.use('/api/videos', videosRouter);
app.use('/api/generation', generationRouter);

app.use((req, res) => res.status(404).json({ error: 'Route not found' }));
app.use(errorHandler);
