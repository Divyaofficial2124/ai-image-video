import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  ImagePlus,
  LoaderCircle,
  RefreshCw,
  Sparkles,
  Trash2,
  WandSparkles,
} from 'lucide-react';
import { assetUrl } from '../services/api';
import { useStudioStore } from '../store/studioStore';
import Loading from '../components/Loading';

const styles = [
  ['realistic', 'Realistic'],
  ['anime', 'Anime'],
  ['3d', '3D'],
  ['cartoon', 'Cartoon'],
  ['cinematic', 'Cinematic'],
  ['sketch', 'Sketch'],
  ['painting', 'Painting'],
  ['product', 'Product photography'],
];

const sizeOptions = [
  ['square', 'Square', '1:1'],
  ['portrait', 'Portrait', '3:4'],
  ['landscape', 'Landscape', '4:3'],
  ['widescreen', 'Widescreen', '16:9'],
  ['vertical', 'Vertical', '9:16'],
];

const wait = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

export default function ImageStudio() {
  const fileInput = useRef(null);
  const {
    projects,
    activeProject,
    assets,
    generatedImages,
    generationConfiguration,
    pvideoDailyLimit,
    loading,
    error,
    loadProjects,
    createProject,
    loadProject,
    uploadAssets,
    loadGenerationConfiguration,
    loadPVideoDailyLimit,
    startGeneration,
    getGenerationJob,
    retryGeneration,
    loadGeneratedImages,
    deleteGeneratedImage,
    deleteAsset,
    loadVideos,
  } = useStudioStore();
  const [projectId, setProjectId] = useState('');
  const [mode, setMode] = useState('text-to-image');
  const [language, setLanguage] = useState('English');
  const [prompt, setPrompt] = useState('');
  const [style, setStyle] = useState('realistic');
  const [imageSize, setImageSize] = useState('square');
  const [numImages, setNumImages] = useState(1);
  const [strength, setStrength] = useState(0.8);
  const [sourceId, setSourceId] = useState('');
  const [busy, setBusy] = useState(false);
  const [job, setJob] = useState(null);
  const [progress, setProgress] = useState(0);
  const [localError, setLocalError] = useState('');
  const [uploading, setUploading] = useState(false);

  const sourceAssets = useMemo(() => assets.filter((asset) => asset.type === 'reference'), [assets]);
  const configured = mode === 'text-to-image'
    ? (generationConfiguration?.textToImageConfigured ?? generationConfiguration?.textConfigured)
    : mode === 'image-edit'
      ? (generationConfiguration?.imageEditingConfigured ?? generationConfiguration?.falConfigured)
      : mode === 'video'
        ? (generationConfiguration?.pvideoConfigured ?? false)
        : (generationConfiguration?.imageTransformationConfigured ?? generationConfiguration?.falConfigured);

  useEffect(() => {
    loadProjects();
    loadGenerationConfiguration().catch((requestError) => setLocalError(requestError.message));
    loadPVideoDailyLimit().catch(() => {});
  }, [loadProjects, loadGenerationConfiguration, loadPVideoDailyLimit]);

  useEffect(() => {
    if (!projectId && projects.length) setProjectId(String(projects[0].id));
  }, [projects, projectId]);

  useEffect(() => {
    if (!projectId) return undefined;
    setSourceId('');
    loadProject(projectId).then(() => loadGeneratedImages(projectId)).catch(() => {});
    return undefined;
  }, [projectId, loadProject, loadGeneratedImages]);

  async function ensureProject() {
    if (projectId) return projectId;
    const project = await createProject({
      name: 'General Image Studio',
      description: 'AI image generation workspace',
      aspectRatio: '1:1',
    });
    setProjectId(String(project.id));
    return project.id;
  }

  async function uploadSource(event) {
    const files = Array.from(event.target.files ?? []);
    if (!files.length) return;
    setUploading(true);
    setLocalError('');
    try {
      const id = await ensureProject();
      const uploaded = await uploadAssets(id, files, 'reference');
      setSourceId(String(uploaded[0].id));
    } catch (requestError) {
      setLocalError(requestError.message);
    } finally {
      setUploading(false);
      event.target.value = '';
    }
  }

  async function deleteSource(assetId) {
    setLocalError('');
    try {
      await deleteAsset(assetId);
      if (sourceId === String(assetId)) setSourceId('');
    } catch (requestError) {
      setLocalError(requestError.message);
    }
  }

  async function pollGeneration(initialJob) {
    let current = initialJob;
    setProgress(current.progress ?? 0);
    for (let attempt = 0; attempt < 240; attempt += 1) {
      if (current.status === 'completed') return current;
      if (current.status === 'failed') throw new Error(current.error_message || 'Image generation failed');
      await wait(2500);
      current = await getGenerationJob(current.id);
      setProgress(current.progress ?? 0);
    }
    throw new Error('Generation timed out. Retry the job from the status panel.');
  }

  async function generate() {
    if (!prompt.trim()) {
      setLocalError('Enter a prompt in English, Tamil, or Tanglish.');
      return;
    }
    if (mode !== 'text-to-image' && !sourceId) {
      setLocalError('Upload a source image first.');
      return;
    }
    setBusy(true);
    setLocalError('');
    setJob(null);
    try {
      const id = await ensureProject();
      const initialJob = await startGeneration(id, mode, {
        prompt: `${prompt.trim()} [Prompt language: ${language}]`,
        style,
        imageSize,
        numImages: mode === 'text-to-image' ? 1 : numImages,
        sourceAssetId: sourceId || undefined,
        strength,
        duration: 5,
      });
      const completed = await pollGeneration(initialJob);
      setJob(completed);
      if (mode === 'video') {
        await loadVideos();
        await loadPVideoDailyLimit();
      }
      else await loadGeneratedImages(id);
      await loadProject(id);
    } catch (requestError) {
      setLocalError(requestError.message);
      setJob({ status: 'failed', error_message: requestError.message });
    } finally {
      setBusy(false);
    }
  }

  async function retry() {
    if (!job?.id) return;
    setBusy(true);
    setLocalError('');
    try {
      const retried = await retryGeneration(job.id);
      const completed = await pollGeneration(retried);
      setJob(completed);
      await loadGeneratedImages(projectId);
    } catch (requestError) {
      setLocalError(requestError.message);
      setJob({ ...job, status: 'failed', error_message: requestError.message });
    } finally {
      setBusy(false);
    }
  }

  async function removeImage(id) {
    if (!window.confirm('Delete this generated image?')) return;
    await deleteGeneratedImage(id);
  }

  if (loading && !activeProject && projects.length === 0) return <Loading label="Opening image studio..." />;

  return (
    <div className="page image-studio-page">
      <header className="page-header">
        <div><span className="eyebrow">General-purpose creative suite</span><h1>AI Image Studio</h1><p>Create, edit, and transform any image with prompts in English, Tamil, or Tanglish.</p></div>
        {projects.length > 0 && <label className="project-picker">Project<select value={projectId} onChange={(event) => setProjectId(event.target.value)}>{projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select></label>}
      </header>

      {!configured && (
        <div className="error-banner setup-banner">
          {mode === 'text-to-image'
            ? <>Cloudflare text-to-image is not configured. Add <code>CLOUDFLARE_ACCOUNT_ID</code> and <code>CLOUDFLARE_API_TOKEN</code> to <code>backend/.env</code>, and restart the API.</>
            : mode === 'image-edit'
              ? <>Cloudflare image editing is not configured. Add <code>CLOUDFLARE_ACCOUNT_ID</code>, <code>CLOUDFLARE_API_TOKEN</code>, and <code>CLOUDFLARE_EDIT_MODEL</code> to <code>backend/.env</code>, and restart the API.</>
              : <>fal.ai is not configured. Add <code>FAL_KEY</code> to <code>backend/.env</code>, set <code>AI_PROVIDER=fal</code>, and restart the API.</>}
        </div>
      )}
      {(localError || error) && <div className="error-banner">{localError || error}</div>}
      {mode === 'video' && pvideoDailyLimit && (
        <div className="control-heading">
          <div><strong>P-Video daily remaining</strong><span>{pvideoDailyLimit.remaining}/{pvideoDailyLimit.limit} · 5 seconds · 720p Draft</span></div>
        </div>
      )}

      <div className="image-studio-grid">
        <section className="image-controls">
          <div className="mode-tabs">
            <button className={mode === 'text-to-image' ? 'active' : ''} onClick={() => setMode('text-to-image')}><Sparkles /> Text to image</button>
            <button className={mode === 'image-edit' ? 'active' : ''} onClick={() => setMode('image-edit')}><ImagePlus /> Edit image</button>
            <button className={mode === 'image-transform' ? 'active' : ''} onClick={() => setMode('image-transform')}><WandSparkles /> Transform</button>
            <button className={mode === 'video' ? 'active' : ''} onClick={() => setMode('video')}><WandSparkles /> Image to video</button>
          </div>

          {mode !== 'text-to-image' && (
            <div className="source-section">
              <div className="control-heading"><div><strong>Source image</strong><span>JPEG, PNG, WebP, GIF, or AVIF · 25 MB max</span></div><button onClick={() => fileInput.current?.click()}>{uploading ? 'Uploading...' : 'Upload'}</button></div>
              <input ref={fileInput} hidden type="file" accept={mode === 'video' ? 'image/jpeg,image/png,image/webp' : 'image/jpeg,image/png,image/webp,image/gif,image/avif'} onChange={uploadSource} />
              <div className="source-grid">
                {sourceAssets.map((asset) => (
                  <div className={`source-item ${sourceId === String(asset.id) ? 'selected' : ''}`} key={asset.id}>
                    <button className="source-select" type="button" onClick={() => setSourceId(String(asset.id))} aria-label={`Select ${asset.name}`}>
                      <img src={assetUrl(asset.file_url)} alt={asset.name} />
                    </button>
                    <button className="source-delete" type="button" onClick={() => deleteSource(asset.id)} aria-label={`Delete ${asset.name}`} title="Delete source image">
                      <Trash2 />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          <label className="studio-label">Prompt
            <textarea rows="7" value={prompt} onChange={(event) => setPrompt(event.target.value)} placeholder={language === 'Tamil' ? 'உங்கள் உருவப்படத்தை விவரிக்கவும்...' : language === 'Tanglish' ? 'Unnaiyaana image prompt...' : 'Describe the image you want to create...'} />
          </label>
          <div className="language-row">{['English', 'Tamil', 'Tanglish'].map((item) => <button className={language === item ? 'selected' : ''} onClick={() => setLanguage(item)} key={item}>{item}</button>)}</div>

          <div className="control-heading"><div><strong>Style</strong><span>Choose a visual direction</span></div></div>
          <div className="style-grid">{styles.map(([value, label]) => <button className={style === value ? 'selected' : ''} onClick={() => setStyle(value)} key={value}>{label}</button>)}</div>

          <div className="control-heading"><div><strong>Output settings</strong><span>Dimensions and image count</span></div></div>
          <div className="size-grid">{sizeOptions.map(([value, label, ratio]) => <button className={imageSize === value ? 'selected' : ''} onClick={() => setImageSize(value)} key={value}><span className={`size-preview size-${value}`} /><strong>{label}</strong><small>{ratio}</small></button>)}</div>
          <div className="settings-row">
            <label>Images<select value={mode === 'text-to-image' ? 1 : numImages} disabled={mode === 'text-to-image'} onChange={(event) => setNumImages(Number(event.target.value))}>{(mode === 'text-to-image' ? [1] : [1, 2, 3, 4]).map((value) => <option key={value} value={value}>{value}</option>)}</select></label>
            {mode !== 'text-to-image' && <label>Editing strength<input type="range" min="0.1" max="1" step="0.1" value={strength} onChange={(event) => setStrength(Number(event.target.value))} /><span>{Math.round(strength * 100)}%</span></label>}
          </div>
          <button className="primary-btn wide generate-button" disabled={!configured || busy || (mode === 'video' && pvideoDailyLimit?.remaining === 0)} onClick={generate}>{busy ? <LoaderCircle className="spin" /> : <WandSparkles />}{busy ? 'Generating...' : mode === 'text-to-image' ? 'Generate images' : mode === 'image-edit' ? 'Edit image' : mode === 'video' ? 'Generate video' : 'Transform image'}</button>
          {busy && <div className="generation-progress"><span style={{ width: `${progress}%` }} /><small>{progress}% · {progress < 25 ? 'Queued' : 'Processing with fal.ai'}</small></div>}
          {job?.status === 'failed' && <button className="secondary-btn wide" disabled={busy} onClick={retry}><RefreshCw /> Retry generation</button>}
        </section>

        <section className="image-results">
          <div className="results-heading"><div><h2>Generated images</h2><p>{generatedImages.length} saved in this project</p></div></div>
          {generatedImages.length === 0 ? (
            <div className="image-empty"><Sparkles /><h3>Your creations appear here</h3><p>Write a prompt, select a style and generate your first image.</p></div>
          ) : (
            <div className="generated-grid">{generatedImages.map((image) => (
              <article className="generated-card" key={image.id}>
                <img src={assetUrl(image.file_url)} alt={image.prompt || 'Generated image'} />
                <div className="generated-overlay"><span>{image.style || 'generated'}</span><div><a href={assetUrl(image.file_url)} download title="Download"><Download /></a><button onClick={() => removeImage(image.id)} title="Delete"><Trash2 /></button></div></div>
                <p>{image.prompt}</p>
              </article>
            ))}</div>
          )}
        </section>
      </div>
    </div>
  );
}
