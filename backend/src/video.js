import { spawn } from 'child_process';
import fs from 'fs/promises';
import path from 'path';
import { config } from './config.js';

export const exportPresets = {
  reels: { width: 1080, height: 1920, label: 'Instagram Reels' },
  youtube: { width: 1920, height: 1080, label: 'YouTube' },
  square: { width: 1080, height: 1080, label: 'Square' },
};

export function runFfmpeg(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(config.ffmpegPath, ['-y', ...args], { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    child.stderr.on('data', (chunk) => { stderr += chunk.toString(); });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`FFmpeg failed (${code}): ${stderr.slice(-800)}`));
    });
  });
}

export async function renderMockVideo({ imagePath, outputPath, duration, preset }) {
  const dimensions = exportPresets[preset] ?? exportPresets.reels;
  await fs.mkdir(path.dirname(outputPath), { recursive: true });
  await runFfmpeg([
    '-loop', '1',
    '-i', imagePath,
    '-t', String(Math.max(1, duration)),
    '-vf', `scale=${dimensions.width}:${dimensions.height}:force_original_aspect_ratio=increase,crop=${dimensions.width}:${dimensions.height},zoompan=z='min(zoom+0.0015,1.08)':d=${Math.max(1, duration * 25)}:s=${dimensions.width}x${dimensions.height}:fps=25`,
    '-c:v', 'libx264',
    '-pix_fmt', 'yuv420p',
    '-movflags', '+faststart',
    outputPath,
  ]);
}
