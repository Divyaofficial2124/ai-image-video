import { useEffect, useMemo, useState } from 'react';
import { Check, Download, LoaderCircle, RefreshCw, Sparkles, WandSparkles, X } from 'lucide-react';
import { assetUrl } from '../services/api';
import { useStudioStore } from '../store/studioStore';

const defaultPrompt = 'Create a realistic professional fashion catalogue video using the exact dress from the reference image. A beautiful adult fashion model is wearing the dress. She starts with a natural standing pose, gently walks towards the camera, gracefully shows the sleeves and neckline using natural hand movements, lightly displays the fabric and dress details, turns slowly to show the side and back of the outfit, then finishes with an elegant fashion pose. Maintain the original dress design, color, texture, pattern and fit. Natural human movement, realistic hands, smooth walking, professional fashion photography, cinematic studio lighting, full-body framing, high-quality commercial fashion video.';

const movementOptions = [
  ['walk-forward', 'Walk towards camera'],
  ['walk-away', 'Walk away from camera'],
  ['show-sleeves', 'Show sleeves'],
  ['show-neckline', 'Show neckline'],
  ['show-fabric', 'Show fabric'],
  ['front-back', 'Show front and back'],
  ['slow-turn', 'Slow turn'],
  ['side-pose', 'Side pose'],
  ['final-pose', 'Elegant final pose'],
];

const movementText = {
  'walk-forward': 'gently walk towards the camera',
  'walk-away': 'walk away from the camera',
  'show-sleeves': 'naturally raise and display the sleeves',
  'show-neckline': 'use graceful hand movement to show the neckline',
  'show-fabric': 'lightly display the fabric texture and details',
  'front-back': 'show the front, side, and back of the outfit',
  'slow-turn': 'turn slowly',
  'side-pose': 'hold a refined side pose',
  'final-pose': 'finish with an elegant fashion pose',
};

const stepLabels = ['Dress', 'Model', 'Prompt', 'Try-on', 'Approve', 'Video', 'Result'];

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export default function AIWorkflowModal({ onClose }) {
  const {
    activeProject,
    assets,
    generationConfiguration,
    loadGenerationConfiguration,
    startGeneration,
    getGenerationJob,
    retryGeneration,
    updateProjectSelection,
    loadProject,
    createTrack,
    createClip,
  } = useStudioStore();
  const [step, setStep] = useState(1);
  const [dressId, setDressId] = useState(activeProject?.selected_dress_asset_id ?? '');
  const [modelId, setModelId] = useState(activeProject?.selected_model_asset_id ?? '');
  const [modelPrompt, setModelPrompt] = useState('Adult professional fashion model, natural realistic face, full-body editorial pose, neutral studio background, polished commercial fashion photography.');
  const [prompt, setPrompt] = useState(defaultPrompt);
  const [movements, setMovements] = useState(['walk-forward', 'show-sleeves', 'show-neckline', 'show-fabric', 'front-back', 'slow-turn', 'final-pose']);
  const [duration, setDuration] = useState(5);
  const [tryonAsset, setTryonAsset] = useState(null);
  const [videoJob, setVideoJob] = useState(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [progress, setProgress] = useState(0);

  const dresses = useMemo(() => assets.filter((asset) => asset.type === 'dress'), [assets]);
  const models = useMemo(() => assets.filter((asset) => asset.type === 'model'), [assets]);
  const configured = generationConfiguration?.falConfigured ?? generationConfiguration?.configured;

  useEffect(() => {
    loadGenerationConfiguration().catch((requestError) => setError(requestError.message));
  }, [loadGenerationConfiguration]);

  useEffect(() => {
    if (!dressId && dresses.length) setDressId(dresses[0].id);
    if (!modelId && models.length) setModelId(models[0].id);
  }, [dresses, models, dressId, modelId]);

  function updateMovements(value) {
    const next = movements.includes(value) ? movements.filter((item) => item !== value) : [...movements, value];
    setMovements(next);
    const instructions = next.map((item) => movementText[item]).filter(Boolean);
    setPrompt(`${defaultPrompt}${instructions.length ? ` Movement instructions: ${instructions.join('; ')}. Do not claim exact motion beyond the provider's capabilities.` : ''}`);
  }

  async function pollJob(initialJob) {
    let current = initialJob;
    setProgress(current.progress ?? 0);
    for (let attempt = 0; attempt < 240; attempt += 1) {
      if (current.status === 'completed') return current;
      if (current.status === 'failed') throw new Error(current.error_message || 'Generation failed');
      await wait(2500);
      current = await getGenerationJob(current.id);
      setProgress(current.progress ?? 0);
    }
    throw new Error('Generation timed out. You can retry from the job status.');
  }

  async function generateModel() {
    setBusy('model');
    setError('');
    try {
      const job = await startGeneration(activeProject.id, 'model', { prompt: modelPrompt });
      const completed = await pollJob(job);
      await loadProject(activeProject.id);
      const latest = useStudioStore.getState().assets.find((asset) => asset.type === 'model');
      if (latest) {
        setModelId(latest.id);
        await updateProjectSelection(activeProject.id, { selected_model_asset_id: latest.id });
      }
      setStep(3);
      setProgress(completed.progress);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy('');
    }
  }

  async function generateTryOn() {
    setBusy('tryon');
    setError('');
    try {
      await updateProjectSelection(activeProject.id, {
        selected_dress_asset_id: dressId,
        selected_model_asset_id: modelId,
      });
      const job = await startGeneration(activeProject.id, 'tryon', {
        dressAssetId: dressId,
        modelAssetId: modelId,
        mode: 'quality',
      });
      await pollJob(job);
      await loadProject(activeProject.id);
      const latest = useStudioStore.getState().assets
        .filter((asset) => asset.type === 'tryon')
        .sort((a, b) => b.id - a.id)[0];
      if (!latest) throw new Error('Try-on completed without a preview image');
      setTryonAsset(latest);
      setStep(5);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy('');
    }
  }

  async function generateVideo() {
    setBusy('video');
    setError('');
    let job;
    try {
      job = await startGeneration(activeProject.id, 'video', {
        tryonAssetId: tryonAsset.id,
        prompt,
        duration,
        generateAudio: false,
      });
      const completed = await pollJob(job);
      setVideoJob(completed);
      await loadProject(activeProject.id);
      const current = useStudioStore.getState();
      const videoAsset = current.assets
        .filter((asset) => asset.type === 'video')
        .sort((a, b) => b.id - a.id)[0];
      if (videoAsset) {
        let videoTrack = current.tracks.find((track) => track.type === 'video');
        if (!videoTrack) {
          await createTrack(activeProject.id, { name: 'AI Video', type: 'video' });
          videoTrack = useStudioStore.getState().tracks.at(-1);
        }
        await createClip(videoTrack.id, {
          assetId: videoAsset.id,
          name: 'AI fashion video',
          startSeconds: 0,
          durationSeconds: duration,
          trimStart: 0,
          trimEnd: 0,
          transition: 'fade',
        });
      }
      setStep(7);
    } catch (requestError) {
      setError(requestError.message);
      if (job) {
        try {
          setVideoJob(await getGenerationJob(job.id));
        } catch {
          setVideoJob({ ...job, status: 'failed', error_message: requestError.message });
        }
        setStep(7);
      }
    } finally {
      setBusy('');
    }
  }

  async function retry(job) {
    setBusy('retry');
    setError('');
    try {
      const retried = await retryGeneration(job.id);
      const completed = await pollJob(retried);
      setVideoJob(completed);
      setStep(7);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy('');
    }
  }

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="ai-workflow-modal" onMouseDown={(event) => event.stopPropagation()}>
        <div className="modal-heading">
          <div><span className="eyebrow">Real AI production</span><h2>Generate a fashion video</h2><p>Each stage uses a provider job. No mock output is returned as a successful AI generation.</p></div>
          <button onClick={onClose}><X size={18} /></button>
        </div>
        <div className="workflow-steps">
          {stepLabels.map((label, index) => (
            <button key={label} className={step === index + 1 ? 'active' : step > index + 1 ? 'done' : ''} onClick={() => index + 1 < step && setStep(index + 1)}>
              <span>{step > index + 1 ? <Check /> : index + 1}</span>{label}
            </button>
          ))}
        </div>

        {!configured && (
          <div className="error-banner setup-banner">
              fal.ai features are not configured. Add <code>FAL_KEY</code> to <code>backend/.env</code>, set <code>AI_PROVIDER=fal</code>, and restart the API.
          </div>
        )}
        {error && <div className="error-banner">{error}</div>}

        <div className="workflow-body">
          {step === 1 && (
            <section>
              <h3>Choose the dress or product image</h3>
              <p>Use the original garment image so the provider can preserve design details.</p>
              <div className="workflow-assets">{dresses.map((asset) => <button className={dressId === asset.id ? 'selected' : ''} onClick={() => setDressId(asset.id)} key={asset.id}><img src={assetUrl(asset.file_url)} alt={asset.name} /><span>{asset.name}</span></button>)}</div>
              {!dresses.length && <div className="workflow-empty">Upload a dress image in the Media tab first.</div>}
              <button className="primary-btn wide" disabled={!dressId} onClick={() => setStep(2)}>Continue to model</button>
            </section>
          )}

          {step === 2 && (
            <section>
              <h3>Use a person or generate a model</h3>
              <p>You can select an uploaded model or create an adult fashion model from text.</p>
              <div className="workflow-assets">{models.map((asset) => <button className={modelId === asset.id ? 'selected' : ''} onClick={() => setModelId(asset.id)} key={asset.id}><img src={assetUrl(asset.file_url)} alt={asset.name} /><span>{asset.name}</span></button>)}</div>
              <label className="workflow-label">Model appearance prompt<textarea rows="4" value={modelPrompt} onChange={(event) => setModelPrompt(event.target.value)} /></label>
              <button className="secondary-btn wide" disabled={!configured || busy || !modelPrompt.trim()} onClick={generateModel}>{busy === 'model' ? <LoaderCircle className="spin" /> : <Sparkles />} Generate adult AI model</button>
              <button className="primary-btn wide" disabled={!modelId} onClick={() => setStep(3)}>Use selected model</button>
            </section>
          )}

          {step === 3 && (
            <section>
              <h3>Direct the fashion movement</h3>
              <p>Presets add editable guidance. They do not guarantee exact motion from any provider.</p>
              <div className="movement-grid">{movementOptions.map(([value, label]) => <button className={movements.includes(value) ? 'selected' : ''} onClick={() => updateMovements(value)} key={value}>{movements.includes(value) && <Check />}{label}</button>)}</div>
              <label className="workflow-label">Video prompt<textarea rows="8" value={prompt} onChange={(event) => setPrompt(event.target.value)} /></label>
              <div className="field-row"><label className="workflow-label">Duration<select value={duration} onChange={(event) => setDuration(Number(event.target.value))}><option value="5">5 seconds</option><option value="10">10 seconds</option></select></label><label className="workflow-label">Output ratio<input value={activeProject.aspect_ratio} readOnly /></label></div>
              <button className="primary-btn wide" disabled={!prompt.trim()} onClick={() => setStep(4)}>Continue to try-on</button>
            </section>
          )}

          {step === 4 && (
            <section className="workflow-centered">
              <WandSparkles />
              <h3>Generate the virtual try-on</h3>
              <p>The selected dress and model are sent securely to the backend. The provider result will be saved as an image preview.</p>
              {busy === 'tryon' && <div className="generation-progress"><span style={{ width: `${progress}%` }} /><small>{progress}% · Provider processing</small></div>}
              <button className="primary-btn wide" disabled={!configured || busy} onClick={generateTryOn}>{busy === 'tryon' ? <LoaderCircle className="spin" /> : <Sparkles />} Generate try-on image</button>
            </section>
          )}

          {step === 5 && tryonAsset && (
            <section>
              <h3>Preview and approve the try-on</h3>
              <p>Check dress color, pattern, neckline, sleeves, embroidery, fit, and model consistency before video generation.</p>
              <div className="tryon-preview"><img src={assetUrl(tryonAsset.file_url)} alt="Generated try-on preview" /></div>
              <div className="workflow-actions"><button className="secondary-btn" disabled={busy} onClick={() => setStep(4)}><RefreshCw /> Regenerate</button><button className="primary-btn" onClick={() => setStep(6)}>Approve & generate video</button></div>
            </section>
          )}

          {step === 6 && (
            <section className="workflow-centered">
              <Sparkles />
              <h3>Generate the real AI video</h3>
              <p>The approved try-on image becomes the starting frame for Kling V2.6 Pro. The MP4 is downloaded to your server and saved to project history.</p>
              {busy === 'video' && <div className="generation-progress"><span style={{ width: `${progress}%` }} /><small>{progress}% · {progress < 25 ? 'Queued' : 'Processing'}</small></div>}
              <button className="primary-btn wide" disabled={!configured || busy} onClick={generateVideo}>{busy === 'video' ? <LoaderCircle className="spin" /> : <WandSparkles />} Generate AI video</button>
            </section>
          )}

          {step === 7 && videoJob && (
            <section>
              <h3>Your AI fashion video is ready</h3>
              <p>The provider MP4 was downloaded and attached to the timeline.</p>
              <video className="workflow-video" src={assetUrl(videoJob.output_url)} controls preload="metadata" />
              <div className="workflow-actions"><a className="secondary-btn" href={assetUrl(videoJob.output_url)} download><Download /> Download MP4</a><button className="primary-btn" onClick={onClose}>Finish</button></div>
              {videoJob.status === 'failed' && <button className="secondary-btn wide" disabled={busy} onClick={() => retry(videoJob)}><RefreshCw /> Retry generation</button>}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
