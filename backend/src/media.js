import fs from 'fs/promises';
import path from 'path';
import sharp from 'sharp';
import { config } from './config.js';

export async function processImage(sourcePath, outputName) {
  const outputPath = path.join(path.dirname(sourcePath), outputName);
  await sharp(sourcePath)
    .rotate()
    .resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 88 })
    .toFile(outputPath);
  await fs.unlink(sourcePath).catch(() => {});
  return outputPath;
}

export function publicUploadUrl(filePath) {
  const relative = path.relative(path.resolve(config.uploadDir), path.resolve(filePath)).replaceAll('\\', '/');
  return `/uploads/${relative}`;
}
