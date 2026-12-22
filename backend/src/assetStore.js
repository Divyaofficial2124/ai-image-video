import fs, { createWriteStream } from 'fs';
import fsPromises from 'fs/promises';
import path from 'path';
import { pipeline } from 'stream/promises';
import { Readable } from 'stream';
import { randomUUID } from 'crypto';
import sharp from 'sharp';
import { config } from './config.js';

export async function fileToDataUri(filePath, imageSize = null) {
  const [buffer, metadata] = await Promise.all([
    fsPromises.readFile(filePath),
    sharp(filePath).metadata(),
  ]);
  let output = buffer;
  if (imageSize) {
    const dimensions = {
      square: [1024, 1024],
      portrait: [768, 1024],
      landscape: [1024, 768],
      widescreen: [1920, 1080],
      vertical: [1080, 1920],
    }[imageSize];
    if (dimensions) {
      output = await sharp(buffer)
        .rotate()
        .resize(dimensions[0], dimensions[1], { fit: 'contain', background: '#ffffff' })
        .jpeg({ quality: 92 })
        .toBuffer();
    }
  }
  const mime = metadata.format === 'png' ? 'image/png' : metadata.format === 'webp' ? 'image/webp' : 'image/jpeg';
  return `data:${imageSize ? 'image/jpeg' : mime};base64,${output.toString('base64')}`;
}

export async function downloadMedia(url, { kind, aspectRatio }) {
  const response = await fetch(url, { signal: AbortSignal.timeout(config.aiApiTimeoutMs) });
  if (!response.ok) throw new Error(`Provider media download failed with HTTP ${response.status}`);
  if (!response.body) throw new Error('Provider media download returned no body');

  const directory = kind === 'video' ? path.resolve(config.uploadDir, 'generated') : path.resolve(config.uploadDir, 'generated');
  await fsPromises.mkdir(directory, { recursive: true });
  const extension = kind === 'video' ? 'mp4' : 'jpg';
  const filePath = path.join(directory, `${randomUUID()}.${extension}`);

  if (kind === 'video') {
    await pipeline(Readable.fromWeb(response.body), createWriteStream(filePath));
    return { filePath, fileUrl: `/uploads/generated/${path.basename(filePath)}` };
  }

  const dimensions = {
    '9:16': [1080, 1920],
    '16:9': [1920, 1080],
    '1:1': [1080, 1080],
    square: [1024, 1024],
    portrait: [768, 1024],
    landscape: [1024, 768],
    widescreen: [1920, 1080],
    vertical: [1080, 1920],
  }[aspectRatio] ?? [1080, 1920];
  const buffer = Buffer.from(await response.arrayBuffer());
  await sharp(buffer)
    .rotate()
    .resize(dimensions[0], dimensions[1], { fit: 'cover', position: 'attention' })
    .jpeg({ quality: 92 })
    .toFile(filePath);
  return { filePath, fileUrl: `/uploads/generated/${path.basename(filePath)}` };
}

export async function saveBase64Image(base64, { aspectRatio }) {
  let encoded = base64;
  if (encoded.startsWith('data:image/')) {
    const comma = encoded.indexOf(',');
    if (comma >= 0) encoded = encoded.slice(comma + 1);
  }
  encoded = encoded.replace(/\s/g, '');
  if (!encoded || !/^[A-Za-z0-9+/]*={0,2}$/.test(encoded)) {
    throw new Error('Cloudflare returned invalid image data.');
  }

  const buffer = Buffer.from(encoded, 'base64');
  if (!buffer.length) throw new Error('Cloudflare returned empty image data.');
  const canonical = buffer.toString('base64').replace(/=+$/, '');
  if (encoded.replace(/=+$/, '') !== canonical) {
    throw new Error('Cloudflare returned invalid image data.');
  }

  let metadata;
  try {
    metadata = await sharp(buffer).metadata();
  } catch {
    throw new Error('Cloudflare returned invalid image data.');
  }
  if (!['jpeg', 'png', 'webp'].includes(metadata.format)) {
    throw new Error('Cloudflare returned an unsupported image format.');
  }

  const dimensions = {
    '9:16': [1080, 1920],
    '16:9': [1920, 1080],
    '1:1': [1080, 1080],
    square: [1024, 1024],
    portrait: [768, 1024],
    landscape: [1024, 768],
    widescreen: [1920, 1080],
    vertical: [1080, 1920],
  }[aspectRatio] ?? [1080, 1080];

  const directory = path.resolve(config.uploadDir, 'generated');
  await fsPromises.mkdir(directory, { recursive: true });
  const filePath = path.join(directory, `${randomUUID()}.jpg`);
  await sharp(buffer)
    .rotate()
    .resize(dimensions[0], dimensions[1], { fit: 'cover', position: 'attention' })
    .jpeg({ quality: 92 })
    .toFile(filePath);

  return {
    filePath,
    fileUrl: `/uploads/generated/${path.basename(filePath)}`,
    width: dimensions[0],
    height: dimensions[1],
  };
}
