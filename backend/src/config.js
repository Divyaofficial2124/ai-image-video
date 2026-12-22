import dotenv from 'dotenv';
import ffmpegPath from 'ffmpeg-static';

dotenv.config();

const required = (name, fallback = '') => process.env[name] ?? fallback;

export const config = {
  port: Number(required('PORT', '4000')),
  clientOrigin: required('CLIENT_ORIGIN', 'http://localhost:5173'),
  allowedClientOrigins: [
    'http://localhost:5173',
    'http://localhost:5174',
  ],
  jwtSecret: required('JWT_SECRET', 'development-only-change-me'),
  database: {
    host: required('DB_HOST', 'localhost'),
    port: Number(required('DB_PORT', '3306')),
    user: required('DB_USER', 'root'),
    password: required('DB_PASSWORD'),
    database: required('DB_NAME', 'ai_fashion_studio'),
  },
  aiProvider: required('AI_PROVIDER', 'mock').toLowerCase(),
  falKey: required('FAL_KEY').trim(),
  falModelEndpoint: required('FAL_MODEL_ENDPOINT', 'fal-ai/flux/dev'),
  falImageEditEndpoint: required('FAL_IMAGE_EDIT_ENDPOINT', 'fal-ai/flux/dev/image-to-image'),
  falTryOnEndpoint: required('FAL_TRYON_ENDPOINT', 'fal-ai/fashn/tryon/v1.5'),
  falVideoEndpoint: required('FAL_VIDEO_ENDPOINT', 'fal-ai/kling-video/v2.6/pro/image-to-video'),
  cloudflareAccountId: required('CLOUDFLARE_ACCOUNT_ID').trim(),
  cloudflareApiToken: required('CLOUDFLARE_API_TOKEN').trim(),
  cloudflareImageModel: required('CLOUDFLARE_IMAGE_MODEL', '@cf/black-forest-labs/flux-1-schnell').trim(),
  cloudflareEditModel: required('CLOUDFLARE_EDIT_MODEL', '@cf/black-forest-labs/flux-2-klein-4b').trim(),
  cloudflarePVideoModel: required('CLOUDFLARE_PVIDEO_MODEL', 'pruna/p-video').trim(),
  cloudflarePVideoLiveEnabled: required('CLOUDFLARE_PVIDEO_LIVE_ENABLED', 'false').toLowerCase() === 'true',
  pvideoProviderMock: required('PVIDEO_PROVIDER_MOCK', 'true').toLowerCase() === 'true',
  pvideoMockVideoUrl: required('PVIDEO_MOCK_VIDEO_URL'),
  aiApiUrl: required('AI_API_URL'),
  aiApiKey: required('AI_API_KEY'),
  aiApiTimeoutMs: Number(required('AI_API_TIMEOUT_MS', '120000')),
  ffmpegPath: required('FFMPEG_PATH', ffmpegPath),
  uploadDir: required('UPLOAD_DIR', 'uploads'),
};
