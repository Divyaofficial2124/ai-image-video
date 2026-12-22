import { config } from './config.js';
import sharp from 'sharp';

function providerError(response, body) {
  const detail = body?.detail ?? body?.error ?? body?.message;
  const error = new Error(detail || `fal.ai returned HTTP ${response.status}`);
  error.status = response.status === 401 || response.status === 403
    ? 502
    : response.status === 402
      ? 402
      : response.status === 429
        ? 429
        : response.status >= 500
          ? 502
          : response.status;
  return error;
}

async function parseResponse(response) {
  const text = await response.text();
  let data = {};
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { message: text };
    }
  }
  if (!response.ok) throw providerError(response, data);
  return data;
}

export class FalProvider {
  ensureConfigured() {
    if (!config.falKey || !/^[\x20-\x7E]+$/.test(config.falKey)) {
      const error = new Error('FAL_KEY is not configured. Add it to backend/.env to enable real AI generation.');
      error.status = 503;
      throw error;
    }
  }

  async submit(endpoint, input) {
    this.ensureConfigured();
    let response;
    try {
      response = await fetch(`https://queue.fal.run/${endpoint}`, {
        method: 'POST',
        headers: {
          Authorization: `Key ${config.falKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(input),
        signal: AbortSignal.timeout(config.aiApiTimeoutMs),
      });
    } catch (error) {
      const wrapped = new Error(`Unable to contact fal.ai: ${error.message}`);
      wrapped.status = 502;
      throw wrapped;
    }
    const data = await parseResponse(response);
    if (!data.request_id || !data.response_url) {
      throw new Error('fal.ai submission did not include request_id and response_url');
    }
    return {
      providerJobId: data.request_id,
      statusUrl: `${data.response_url}/status`,
      responseUrl: data.response_url,
      queuePosition: data.queue_position ?? null,
    };
  }

  async getStatus(job) {
    this.ensureConfigured();
    let response;
    try {
      response = await fetch(job.statusUrl, {
        headers: { Authorization: `Key ${config.falKey}` },
        signal: AbortSignal.timeout(config.aiApiTimeoutMs),
      });
    } catch (error) {
      const wrapped = new Error(`Unable to contact fal.ai: ${error.message}`);
      wrapped.status = 502;
      throw wrapped;
    }
    const data = await parseResponse(response);
    if (data.status === 'COMPLETED') {
      let resultResponse;
      try {
        resultResponse = await fetch(job.responseUrl, {
          headers: { Authorization: `Key ${config.falKey}` },
          signal: AbortSignal.timeout(config.aiApiTimeoutMs),
        });
      } catch (error) {
        const wrapped = new Error(`Unable to contact fal.ai: ${error.message}`);
        wrapped.status = 502;
        throw wrapped;
      }
      const result = await parseResponse(resultResponse);
      return {
        status: 'completed',
        output: result,
        progress: 100,
        queuePosition: null,
      };
    }
    if (data.status === 'IN_PROGRESS') {
      return { status: 'processing', progress: 65, queuePosition: null };
    }
    if (data.status === 'IN_QUEUE') {
      return { status: 'queued', progress: 20, queuePosition: data.queue_position ?? null };
    }
    if (data.status === 'FAILED' || data.error) {
      throw new Error(data.error || 'fal.ai generation failed');
    }
    return { status: 'processing', progress: 45, queuePosition: null };
  }

  async generateModel({ prompt, aspectRatio }) {
    const imageSize = {
      '9:16': { width: 1080, height: 1920 },
      '16:9': { width: 1920, height: 1080 },
      '1:1': { width: 1080, height: 1080 },
    }[aspectRatio] ?? { width: 1080, height: 1920 };
    return this.submit(config.falModelEndpoint, {
      prompt,
      image_size: imageSize,
      num_images: 1,
      output_format: 'jpeg',
      enable_safety_checker: true,
    });
  }

  async generateTextImage({ prompt, imageSize, numImages }) {
    return this.submit(config.falModelEndpoint, {
      prompt,
      image_size: imageSize,
      num_images: numImages,
      output_format: 'jpeg',
      enable_safety_checker: true,
    });
  }

  async generateEditedImage({ imageUrl, prompt, strength, numImages }) {
    return this.submit(config.falImageEditEndpoint, {
      image_url: imageUrl,
      prompt,
      strength,
      num_images: numImages,
      output_format: 'jpeg',
      enable_safety_checker: true,
    });
  }

  async generateTryOn({ modelImage, garmentImage, mode = 'quality' }) {
    return this.submit(config.falTryOnEndpoint, {
      model_image: modelImage,
      garment_image: garmentImage,
      category: 'auto',
      mode,
      garment_photo_type: 'auto',
      moderation_level: 'permissive',
      num_samples: 1,
      segmentation_free: true,
      output_format: 'png',
      enable_safety_checker: true,
    });
  }

  async generateVideo({ prompt, startImage, duration, generateAudio = false }) {
    return this.submit(config.falVideoEndpoint, {
      prompt,
      start_image_url: startImage,
      duration: String(duration),
      negative_prompt: 'blur, distort, low quality, deformed hands, extra fingers, warped fabric, inconsistent garment design',
      generate_audio: generateAudio,
      enable_safety_checker: true,
    });
  }
}

export class CloudflareFluxProvider {
  ensureConfigured() {
    if (!config.cloudflareAccountId || !config.cloudflareApiToken || !config.cloudflareImageModel) {
      const error = new Error('Cloudflare Workers AI credentials are not configured.');
      error.status = 503;
      throw error;
    }
  }

  async generateTextImage({ prompt }) {
    this.ensureConfigured();

    const accountId = encodeURIComponent(config.cloudflareAccountId);
    if (!/^[A-Za-z0-9@._/-]+$/.test(config.cloudflareImageModel)) {
      const error = new Error('Cloudflare image model configuration is invalid.');
      error.status = 500;
      throw error;
    }

    let response;
    try {
      response = await fetch(
        `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${config.cloudflareImageModel}`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${config.cloudflareApiToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ prompt, steps: 4 }),
          signal: AbortSignal.timeout(config.aiApiTimeoutMs),
        },
      );
    } catch (error) {
      const wrapped = new Error(`Unable to contact Cloudflare Workers AI: ${error.message}`);
      wrapped.status = 502;
      throw wrapped;
    }

    const text = await response.text();
    let data = {};
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        throw new Error(`Cloudflare Workers AI returned an invalid response (HTTP ${response.status}).`);
      }
    }

    if (!response.ok || data.success === false) {
      const error = new Error(
        response.status === 401 || response.status === 403
          ? 'Cloudflare Workers AI authentication failed.'
          : `Cloudflare Workers AI request failed (HTTP ${response.status}).`,
      );
      error.status = response.status === 429 ? 429 : response.status >= 500 ? 502 : response.status;
      throw error;
    }

    const image = data.result?.image ?? data.image;
    if (typeof image !== 'string' || !image) {
      throw new Error('Cloudflare Workers AI completed without image data.');
    }

    return {
      providerJobId: null,
      statusUrl: null,
      responseUrl: null,
      output: { images: [{ base64: image }] },
    };
  }

  async generateEditedImage({ imageBuffer, prompt }) {
    if (!config.cloudflareAccountId || !config.cloudflareApiToken || !config.cloudflareEditModel) {
      const error = new Error('Cloudflare Workers AI credentials are not configured.');
      error.status = 503;
      throw error;
    }
    if (!/^[A-Za-z0-9@._/-]+$/.test(config.cloudflareEditModel)) {
      const error = new Error('Cloudflare edit model configuration is invalid.');
      error.status = 500;
      throw error;
    }

    let resized;
    try {
      resized = await sharp(imageBuffer)
        .rotate()
        .resize(511, 511, { fit: 'contain', withoutEnlargement: false, background: '#ffffff' })
        .png()
        .toBuffer();
    } catch {
      throw new Error('The source image could not be processed.');
    }

    const form = new FormData();
    form.append('prompt', prompt);
    form.append('width', '1024');
    form.append('height', '1024');
    form.append('input_image_0', new Blob([resized], { type: 'image/png' }), 'source.png');

    let response;
    try {
      response = await fetch(
        `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(config.cloudflareAccountId)}/ai/run/${config.cloudflareEditModel}`,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${config.cloudflareApiToken}` },
          body: form,
          signal: AbortSignal.timeout(config.aiApiTimeoutMs),
        },
      );
    } catch (error) {
      const wrapped = new Error(`Unable to contact Cloudflare Workers AI: ${error.message}`);
      wrapped.status = 502;
      throw wrapped;
    }

    const text = await response.text();
    let data = {};
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        throw new Error(`Cloudflare Workers AI returned an invalid response (HTTP ${response.status}).`);
      }
    }
    if (!response.ok || data.success === false) {
      const detail = data.errors?.map((item) => item.message).filter(Boolean).join('; ');
      const error = new Error(detail
        ? `Cloudflare Workers AI edit failed: ${detail}`
        : 'Cloudflare Workers AI edit request failed.');
      error.status = response.status === 401 || response.status === 403
        ? 502
        : response.status === 429
          ? 429
          : response.status >= 500
            ? 502
            : response.status;
      throw error;
    }

    const image = data.result?.image ?? data.image;
    if (typeof image !== 'string' || !image) {
      throw new Error('Cloudflare Workers AI completed without image data.');
    }
    return {
      providerJobId: null,
      statusUrl: null,
      responseUrl: null,
      output: { images: [{ base64: image }] },
    };
  }
}

export class CloudflarePVideoProvider {
  ensureConfigured() {
    if (config.pvideoProviderMock) return;
    if (!config.cloudflareAccountId || !config.cloudflareApiToken || !config.cloudflarePVideoModel) {
      const error = new Error('Cloudflare P-Video credentials or model configuration is unavailable.');
      error.status = 503;
      throw error;
    }
    if (!config.cloudflarePVideoLiveEnabled) {
      const error = new Error('Cloudflare P-Video live generation is disabled.');
      error.status = 503;
      throw error;
    }
  }

  async generate({ prompt, image }) {
    this.ensureConfigured();
    if (config.pvideoProviderMock) {
      if (!config.pvideoMockVideoUrl) {
        const error = new Error('P-Video mock response is not configured.');
        error.status = 503;
        throw error;
      }
      return { state: 'Completed', result: { video: config.pvideoMockVideoUrl } };
    }

    let response;
    try {
      response = await fetch(
        `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(config.cloudflareAccountId)}/ai/run`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${config.cloudflareApiToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            model: config.cloudflarePVideoModel,
            input: {
              prompt,
              image,
              duration: 5,
              resolution: '720p',
              fps: 24,
              aspect_ratio: '16:9',
              draft: true,
              save_audio: false,
              prompt_upsampling: true,
              disable_safety_filter: false,
            },
          }),
          signal: AbortSignal.timeout(config.aiApiTimeoutMs),
        },
      );
    } catch (error) {
      const wrapped = new Error(`Unable to contact Cloudflare P-Video: ${error.message}`);
      wrapped.status = 502;
      throw wrapped;
    }

    const text = await response.text();
    let data = {};
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        throw new Error(`Cloudflare P-Video returned an invalid response (HTTP ${response.status}).`);
      }
    }
    if (!response.ok || data.success === false) {
      const detail = data.errors?.map((item) => item.message).filter(Boolean).join('; ');
      const error = new Error(detail ? `Cloudflare P-Video request failed: ${detail}` : 'Cloudflare P-Video request failed.');
      error.status = response.status === 401 || response.status === 403
        ? 502
        : response.status === 429
          ? 429
          : response.status >= 500
            ? 502
            : response.status;
      throw error;
    }
    return data.result ? data : data.result?.video ? data : data;
  }
}

export class MockProvider {
  async generateModel() {
    const error = new Error('Mock generation is disabled for real AI workflows. Configure AI_PROVIDER=fal and FAL_KEY.');
    error.status = 501;
    throw error;
  }

  async generateTryOn() {
    const error = new Error('Mock generation is disabled for real AI workflows. Configure AI_PROVIDER=fal and FAL_KEY.');
    error.status = 501;
    throw error;
  }

  async generateVideo() {
    const error = new Error('Mock generation is disabled for real AI workflows. Configure AI_PROVIDER=fal and FAL_KEY.');
    error.status = 501;
    throw error;
  }

  async generateTextImage() {
    const error = new Error('Mock generation is disabled for real AI workflows. Configure AI_PROVIDER=fal and FAL_KEY.');
    error.status = 501;
    throw error;
  }

  async generateEditedImage() {
    const error = new Error('Mock generation is disabled for real AI workflows. Configure AI_PROVIDER=fal and FAL_KEY.');
    error.status = 501;
    throw error;
  }

  async getStatus() {
    return { status: 'failed', progress: 0 };
  }
}

export function createProvider(type) {
  if (type === 'text-to-image') return new CloudflareFluxProvider();
  if (type === 'image-edit') return new CloudflareFluxProvider();
  if (type === 'pvideo') return new CloudflarePVideoProvider();
  if (config.aiProvider === 'fal') return new FalProvider();
  if (config.aiProvider === 'mock') return new MockProvider();
  throw new Error(`Unsupported AI_PROVIDER "${config.aiProvider}". Use "fal" or "mock".`);
}

export function providerConfiguration() {
  const falConfigured = config.aiProvider === 'fal' && Boolean(config.falKey);
  const cloudflareConfigured = Boolean(
    config.cloudflareAccountId
    && config.cloudflareApiToken
    && config.cloudflareImageModel
  );
  const cloudflareEditConfigured = Boolean(
    config.cloudflareAccountId
    && config.cloudflareApiToken
    && config.cloudflareEditModel
  );
  const cloudflarePVideoConfigured = Boolean(
    config.cloudflareAccountId
    && config.cloudflareApiToken
    && config.cloudflarePVideoModel
    && (config.pvideoProviderMock || config.cloudflarePVideoLiveEnabled)
  );
  const capabilities = {
    textToImage: cloudflareConfigured,
    imageEditing: cloudflareEditConfigured,
    imageTransformation: falConfigured,
    virtualTryOn: falConfigured,
    videoGeneration: falConfigured,
    pvideo: cloudflarePVideoConfigured,
  };
  return {
    provider: config.aiProvider,
    configured: falConfigured || cloudflareConfigured,
    falConfigured,
    textConfigured: cloudflareConfigured,
    capabilities,
    textToImageConfigured: cloudflareConfigured,
    imageEditingConfigured: cloudflareEditConfigured,
    imageTransformationConfigured: falConfigured,
    virtualTryOnConfigured: falConfigured,
    videoGenerationConfigured: falConfigured,
    pvideoConfigured: cloudflarePVideoConfigured,
    modelEndpoint: config.falModelEndpoint,
    imageEditEndpoint: config.falImageEditEndpoint,
    tryOnEndpoint: config.falTryOnEndpoint,
    videoEndpoint: config.falVideoEndpoint,
    textProvider: 'cloudflare',
    cloudflareImageModel: config.cloudflareImageModel,
    cloudflareEditModel: config.cloudflareEditModel,
    cloudflarePVideoModel: config.cloudflarePVideoModel,
    pvideoProviderMock: config.pvideoProviderMock,
  };
}
