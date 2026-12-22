import { pool } from './db.js';

export const PV_VIDEO_DAILY_LIMIT = 2;

export function indiaDateString(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const values = Object.fromEntries(parts.filter((part) => part.type !== 'literal').map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

async function lockUsage(connection, userId, indiaDate) {
  const [rows] = await connection.execute(
    'SELECT successful_count FROM pvideo_usage WHERE user_id = :userId AND india_date = :indiaDate FOR UPDATE',
    { userId, indiaDate },
  );
  return Number(rows[0]?.successful_count ?? 0);
}

export async function reservePVideoGeneration(userId, generationJobId) {
  const indiaDate = indiaDateString();
  await pool.execute(
    'INSERT INTO pvideo_usage (user_id, india_date, successful_count) VALUES (:userId, :indiaDate, 0) ON DUPLICATE KEY UPDATE user_id = VALUES(user_id)',
    { userId, indiaDate },
  );
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const successful = await lockUsage(connection, userId, indiaDate);
    await connection.execute(
      "UPDATE pvideo_reservations SET status = 'failed' WHERE user_id = :userId AND india_date = :indiaDate AND status = 'active' AND expires_at <= UTC_TIMESTAMP()",
      { userId, indiaDate },
    );
    const [activeRows] = await connection.execute(
      "SELECT COUNT(*) AS count FROM pvideo_reservations WHERE user_id = :userId AND india_date = :indiaDate AND status = 'active' AND expires_at > UTC_TIMESTAMP()",
      { userId, indiaDate },
    );
    const active = Number(activeRows[0].count);
    if (successful + active >= PV_VIDEO_DAILY_LIMIT) {
      await connection.rollback();
      const error = new Error('Daily P-Video limit reached.');
      error.status = 429;
      error.remaining = 0;
      throw error;
    }
    await connection.execute(
      "INSERT INTO pvideo_reservations (generation_job_id, user_id, india_date, status, expires_at) VALUES (:generationJobId, :userId, :indiaDate, 'active', DATE_ADD(UTC_TIMESTAMP(), INTERVAL 30 MINUTE))",
      { generationJobId, userId, indiaDate },
    );
    await connection.commit();
    return { indiaDate, remaining: PV_VIDEO_DAILY_LIMIT - (successful + active + 1) };
  } catch (error) {
    try { await connection.rollback(); } catch {}
    throw error;
  } finally {
    connection.release();
  }
}

export async function pvideoDailyStatus(userId) {
  const indiaDate = indiaDateString();
  const [rows] = await pool.execute(
    'SELECT successful_count FROM pvideo_usage WHERE user_id = :userId AND india_date = :indiaDate',
    { userId, indiaDate },
  );
  const successful = Number(rows[0]?.successful_count ?? 0);
  const [activeRows] = await pool.execute(
    "SELECT COUNT(*) AS count FROM pvideo_reservations WHERE user_id = :userId AND india_date = :indiaDate AND status = 'active' AND expires_at > UTC_TIMESTAMP()",
    { userId, indiaDate },
  );
  const active = Number(activeRows[0].count);
  return { used: successful + active, remaining: Math.max(0, PV_VIDEO_DAILY_LIMIT - successful - active), limit: PV_VIDEO_DAILY_LIMIT, indiaDate };
}

export async function completePVideoReservation(userId, generationJobId) {
  const indiaDate = indiaDateString();
  await pool.execute(
    'INSERT INTO pvideo_usage (user_id, india_date, successful_count) VALUES (:userId, :indiaDate, 0) ON DUPLICATE KEY UPDATE user_id = VALUES(user_id)',
    { userId, indiaDate },
  );
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    await lockUsage(connection, userId, indiaDate);
    await connection.execute(
      "UPDATE pvideo_usage SET successful_count = successful_count + 1 WHERE user_id = :userId AND india_date = :indiaDate",
      { userId, indiaDate },
    );
    await connection.execute(
      "UPDATE pvideo_reservations SET status = 'completed' WHERE generation_job_id = :generationJobId AND user_id = :userId",
      { generationJobId, userId },
    );
    await connection.commit();
  } finally {
    connection.release();
  }
}

export async function failPVideoReservation(userId, generationJobId) {
  await pool.execute(
    "UPDATE pvideo_reservations SET status = 'failed' WHERE generation_job_id = :generationJobId AND user_id = :userId",
    { generationJobId, userId },
  );
}
