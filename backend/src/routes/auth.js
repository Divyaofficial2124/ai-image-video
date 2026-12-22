import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { query } from '../db.js';
import { asyncHandler, authenticate } from '../middleware.js';
import { requireFields } from '../validation.js';

export const authRouter = Router();

authRouter.post('/register', asyncHandler(async (req, res) => {
  requireFields(req.body, ['name', 'email', 'password']);
  const email = req.body.email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: 'Enter a valid email address' });
  }
  if (req.body.password.length < 8) {
    return res.status(400).json({ error: 'Password must be at least 8 characters' });
  }
  const existing = await query('SELECT id FROM users WHERE email = :email LIMIT 1', { email });
  if (existing.length) return res.status(409).json({ error: 'Email is already registered' });
  const passwordHash = await bcrypt.hash(req.body.password, 12);
  const result = await query(
    'INSERT INTO users (name, email, password_hash) VALUES (:name, :email, :passwordHash)',
    { name: req.body.name.trim(), email, passwordHash },
  );
  const token = jwt.sign({ sub: result.insertId, email, name: req.body.name.trim() }, config.jwtSecret, { expiresIn: '7d' });
  return res.status(201).json({ token, user: { id: result.insertId, name: req.body.name.trim(), email } });
}));

authRouter.post('/login', asyncHandler(async (req, res) => {
  requireFields(req.body, ['email', 'password']);
  const email = req.body.email.trim().toLowerCase();
  const users = await query('SELECT id, name, email, password_hash FROM users WHERE email = :email LIMIT 1', { email });
  if (!users.length || !(await bcrypt.compare(req.body.password, users[0].password_hash))) {
    return res.status(401).json({ error: 'Invalid email or password' });
  }
  const user = users[0];
  const token = jwt.sign({ sub: user.id, email: user.email, name: user.name }, config.jwtSecret, { expiresIn: '7d' });
  return res.json({ token, user: { id: user.id, name: user.name, email: user.email } });
}));

authRouter.get('/me', authenticate, asyncHandler(async (req, res) => {
  const users = await query('SELECT id, name, email FROM users WHERE id = :id LIMIT 1', { id: req.user.sub });
  if (!users.length) return res.status(404).json({ error: 'User not found' });
  return res.json({ user: users[0] });
}));
