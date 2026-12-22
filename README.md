# AI Image Studio

A full-stack general-purpose AI image workspace with text-to-image, prompt editing, image transformation, multilingual prompts, image history, real AI virtual try-on, and Kling image-to-video generation. The frontend is React/Vite/Tailwind and the backend is Express/MySQL with Sharp, JWT authentication, secure uploads, and a server-only fal.ai provider adapter.

## Features

- JWT authentication and project ownership
- Dress and model image uploads with server-side validation and Sharp optimization
- Project dashboard, project history, and generated-video library
- AI scene configuration for prompts, camera angles, movements, backgrounds, lighting, styles, duration, text, and music
- DnD Kit timeline with video, audio, text tracks, scene ordering, clip deletion, and timeline zoom
- Reels 9:16, YouTube 16:9, and square 1:1 exports
- FASHN Virtual Try-On V1.5
- FLUX.1 dev AI fashion model generation
- FLUX.1 dev text-to-image generation
- FLUX.1 dev image editing/transformation
- Kling V2.6 Pro image-to-video generation through fal.ai
- Provider job polling, progress, errors, and retries
- English, Tamil, and Tanglish prompt support
- General image history, downloads, and deletion
- Downloaded provider MP4 files stored locally and linked to the timeline
- Normalized MySQL schema for users, projects, assets, models, scenes, timeline data, jobs, and videos

## Requirements

- Node.js 20+
- MySQL 8+
- A fal.ai API key with access to the configured model endpoints

## Setup

### 1. Database

Create the schema:

```powershell
mysql -u root -p < database/schema.sql
```

### 2. Backend

```powershell
cd backend
Copy-Item .env.example .env
npm install
```

Edit `.env` with MySQL credentials, a long JWT secret, and:

```dotenv
AI_PROVIDER=fal
FAL_KEY=your-fal-api-key
FAL_MODEL_ENDPOINT=fal-ai/flux/dev
FAL_IMAGE_EDIT_ENDPOINT=fal-ai/flux/dev/image-to-image
FAL_TRYON_ENDPOINT=fal-ai/fashn/tryon/v1.5
FAL_VIDEO_ENDPOINT=fal-ai/kling-video/v2.6/pro/image-to-video
```

The key is read only by the backend. Never place `FAL_KEY` in a Vite variable or frontend source.

Apply the additive migration to an existing database:

```powershell
Get-Content -Raw database/migration-real-ai.sql | mysql -u root -p
```

For a fresh database, use `database/schema.sql`.

Start the API:

```powershell
npm run dev
```

### 3. Frontend

```powershell
cd ../frontend
Copy-Item .env.example .env
npm install
npm run dev
```

Open `http://localhost:5173`.

## Production build

```powershell
cd frontend
npm run build
```

The backend serves uploaded/generated files from `/uploads`. Put the frontend behind a reverse proxy or configure `VITE_API_URL` for your API origin.

## API overview

- `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me`
- `GET|POST /api/projects`
- `GET|PATCH|DELETE /api/projects/:id`
- `POST /api/media/projects/:projectId`
- `GET /api/generation/config`
- `POST /api/generation/projects/:projectId/model`
- `POST /api/generation/projects/:projectId/tryon`
- `POST /api/generation/projects/:projectId/video`
- `POST /api/generation/projects/:projectId/text-to-image`
- `POST /api/generation/projects/:projectId/image-edit`
- `POST /api/generation/projects/:projectId/image-transform`
- `GET /api/generation/projects/:projectId/images`
- `DELETE /api/generation/images/:id`
- `GET /api/generation/jobs/:id`
- `POST /api/generation/jobs/:id/retry`
- `POST /api/scenes/projects/:projectId`, `PATCH|DELETE /api/scenes/:id`
- `GET /api/timeline/projects/:projectId`
- `POST /api/timeline/projects/:projectId/tracks`
- `POST /api/timeline/:trackId/clips`, `PATCH|DELETE /api/timeline/clips/:id`
- `GET /api/videos`, `DELETE /api/videos/:id`

## AI provider status

The application does not perform real AI generation until `FAL_KEY` is configured. Missing credentials return a clear `503` setup error. The old mock video job endpoint is disabled and cannot return a fake MP4 as successful AI generation.

## General image studio

Open `/image-studio` after signing in. The studio supports:

- Text-to-image generation in English, Tamil, or Tanglish
- Prompt-based image editing and style transformation
- Realistic, anime, 3D, cartoon, cinematic, sketch, painting, and product photography styles
- Square, portrait, landscape, widescreen, and vertical output sizes
- 1–4 generated images per job
- Project-linked image history, preview, download, delete, and retry

The backend sends prompts directly to fal.ai. It does not translate Tamil or Tanglish; the provider receives the original prompt and a language hint.

## Official provider documentation

- [fal.ai authentication](https://fal.ai/docs/documentation/setting-up/authentication)
- [fal.ai queue API](https://fal.ai/docs/documentation/model-apis/inference/queue)
- [FASHN Virtual Try-On V1.5](https://fal.ai/models/fal-ai/fashn/tryon/v1.5/api)
- [FLUX.1 dev](https://fal.ai/models/fal-ai/flux/dev/api)
- [FLUX.1 dev image-to-image](https://fal.ai/models/fal-ai/flux/dev/image-to-image/api)
- [Kling V2.6 Pro image-to-video](https://fal.ai/models/fal-ai/kling-video/v2.6/pro/image-to-video/api)

The provider adapters use documented queue submission, status, and result endpoints. Uploaded images are sent as base64 data URIs to avoid requiring a public localhost URL. Generated images and MP4s are downloaded to the backend upload directory. Kling uses the generated try-on image as `start_image_url`; the server prepares 9:16, 16:9, or 1:1 source images so the provider receives the selected aspect ratio.
