import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft, CircleUserRound, ImagePlus, Layers3, Maximize2,
  Music2, Pause, Play, Plus, Redo2, RotateCcw, Save, Settings2, Sparkles, Trash2,
  Undo2, Upload, WandSparkles, ZoomIn,
} from 'lucide-react';
import { DndContext, PointerSensor, closestCenter, useSensor, useSensors } from '@dnd-kit/core';
import { SortableContext, horizontalListSortingStrategy, useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { assetUrl } from '../services/api';
import { useStudioStore } from '../store/studioStore';
import Loading from '../components/Loading';
import AIWorkflowModal from '../components/AIWorkflowModal';

const defaultScene = {
  title: 'Opening look',
  prompt: 'A fashion model walks toward the camera in a premium studio, showcasing the dress with natural movement.',
  cameraAngle: 'eye-level',
  movement: 'walk-forward',
  background: 'studio',
  duration: 5,
  lighting: 'soft-studio',
  visualStyle: 'editorial',
  textOverlay: '',
};

function SortableClip({ clip, selected, onSelect, onDelete }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: clip.id });
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition, width: `${Math.max(88, Number(clip.duration_seconds || 5) * 42)}px` }}
      className={`timeline-clip ${selected ? 'selected' : ''} ${isDragging ? 'dragging' : ''}`}
      onClick={() => onSelect(clip)}
      {...attributes}
      {...listeners}
    >
      <span>{clip.name || 'Scene clip'}</span>
      <button onClick={(event) => { event.stopPropagation(); onDelete(clip.id); }} aria-label="Delete clip"><Trash2 size={12} /></button>
    </div>
  );
}

export default function VideoEditor() {
  const { id } = useParams();
  const navigate = useNavigate();
  const fileInput = useRef(null);
  const [selectedScene, setSelectedScene] = useState(null);
  const [selectedClip, setSelectedClip] = useState(null);
  const [activeTab, setActiveTab] = useState('media');
  const [sceneDraft, setSceneDraft] = useState(defaultScene);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playhead, setPlayhead] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [workflowOpen, setWorkflowOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));
  const {
    activeProject, assets, scenes, tracks, loading, error, loadProject, uploadAssets,
    createScene, updateScene, deleteScene, createTrack, createClip, updateClip, deleteClip,
  } = useStudioStore();

  useEffect(() => { loadProject(id).catch(() => {}); }, [id, loadProject]);

  useEffect(() => {
    if (!isPlaying) return undefined;
    const timer = setInterval(() => setPlayhead((value) => (value >= 30 ? 0 : value + 0.1)), 100);
    return () => clearInterval(timer);
  }, [isPlaying]);

  useEffect(() => {
    if (!selectedScene) return;
    setSceneDraft({
      title: selectedScene.title,
      prompt: selectedScene.prompt,
      cameraAngle: selectedScene.camera_angle,
      movement: selectedScene.movement,
      background: selectedScene.background,
      duration: selectedScene.duration_seconds,
      lighting: selectedScene.lighting,
      visualStyle: selectedScene.visual_style,
      textOverlay: selectedScene.text_overlay ?? '',
    });
  }, [selectedScene]);

  const previewAsset = assets.find((asset) => asset.type === 'model') ?? assets[0];
  const totalDuration = tracks.flatMap((track) => track.clips ?? []).reduce((sum, clip) => sum + Number(clip.duration_seconds ?? 0), 0);

  async function uploadFiles(event) {
    const files = Array.from(event.target.files ?? []);
    if (!files.length) return;
    setUploading(true);
    try {
      await uploadAssets(id, files, activeTab === 'models' ? 'model' : 'dress');
    } finally {
      setUploading(false);
      event.target.value = '';
    }
  }

  async function saveScene() {
    if (!selectedScene) return;
    await updateScene(selectedScene.id, {
      title: sceneDraft.title,
      prompt: sceneDraft.prompt,
      camera_angle: sceneDraft.cameraAngle,
      movement: sceneDraft.movement,
      background: sceneDraft.background,
      duration_seconds: Number(sceneDraft.duration),
      lighting: sceneDraft.lighting,
      visual_style: sceneDraft.visualStyle,
      text_overlay: sceneDraft.textOverlay,
    });
  }

  async function addScene() {
    const scene = await createScene(id, { ...defaultScene, title: `Scene ${scenes.length + 1}`, sceneOrder: scenes.length });
    setSelectedScene(scene);
    let videoTrack = tracks.find((track) => track.type === 'video');
    if (!videoTrack) {
      await createTrack(id, { name: 'Video 1', type: 'video' });
      videoTrack = useStudioStore.getState().tracks.at(-1);
    }
    await createClip(videoTrack.id, {
      sceneId: scene.id,
      name: scene.title,
      startSeconds: totalDuration,
      durationSeconds: scene.duration_seconds,
      trimStart: 0,
      trimEnd: 0,
      transition: 'fade',
    });
  }

  async function handleDragEnd({ active, over }) {
    if (!over || active.id === over.id) return;
    const sourceTrack = tracks.find((track) => (track.clips ?? []).some((clip) => clip.id === active.id));
    const targetTrack = tracks.find((track) => (track.clips ?? []).some((clip) => clip.id === over.id));
    if (!sourceTrack || !targetTrack) return;
    const sourceClips = [...sourceTrack.clips];
    const oldIndex = sourceClips.findIndex((clip) => clip.id === active.id);
    const newIndex = sourceClips.findIndex((clip) => clip.id === over.id);
    const [moved] = sourceClips.splice(oldIndex, 1);
    sourceClips.splice(newIndex, 0, moved);
    await updateClip(active.id, { sort_order: newIndex });
  }

  if (loading && !activeProject) return <Loading label="Opening project..." />;
  if (!activeProject) return <div className="editor-error">{error || 'Project not found'}<button onClick={() => navigate('/projects')}>Back to projects</button></div>;

  return (
    <div className="editor-shell">
      <header className="editor-topbar">
        <div className="editor-title"><button onClick={() => navigate('/projects')}><ArrowLeft size={18} /></button><div><strong>{activeProject.name}</strong><span>Saved locally · {activeProject.status}</span></div></div>
        <div className="editor-actions"><button title="Undo"><Undo2 /></button><button title="Redo"><Redo2 /></button><button title="Save" onClick={() => selectedScene && saveScene()}><Save /></button><button className="export-btn" onClick={() => setWorkflowOpen(true)}><Sparkles size={16} /> Generate AI video</button></div>
      </header>

      <div className="editor-workspace">
        <aside className="editor-sidebar">
          <div className="editor-tabs">
            <button className={activeTab === 'media' ? 'active' : ''} onClick={() => setActiveTab('media')}><ImagePlus />Media</button>
            <button className={activeTab === 'models' ? 'active' : ''} onClick={() => setActiveTab('models')}><CircleUserRound />Models</button>
            <button className={activeTab === 'audio' ? 'active' : ''} onClick={() => setActiveTab('audio')}><Music2 />Audio</button>
          </div>
          <div className="editor-panel-header"><div><strong>{activeTab === 'models' ? 'Models' : activeTab === 'audio' ? 'Audio library' : 'Media library'}</strong><span>{assets.length} assets</span></div><button onClick={() => fileInput.current?.click()}><Plus size={16} /></button></div>
          <input ref={fileInput} hidden type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={uploadFiles} />
          {activeTab === 'audio' ? (
            <div className="audio-empty"><Music2 /><p>Upload a music asset through the media API or configure a URL in scene properties.</p></div>
          ) : (
            <div className="asset-grid">
              {assets.filter((asset) => activeTab === 'models' ? asset.type === 'model' : asset.type !== 'model').map((asset) => (
                <button className="asset-card" key={asset.id} onClick={() => setSelectedScene(scenes[0] ?? null)}>
                  <img src={assetUrl(asset.file_url)} alt={asset.name} />
                  <span>{asset.name}</span>
                </button>
              ))}
              <button className="asset-upload" onClick={() => fileInput.current?.click()}>{uploading ? 'Uploading...' : <><Upload /> Upload {activeTab === 'models' ? 'model' : 'dress'} images</>}</button>
            </div>
          )}
          <div className="editor-panel-footer"><button onClick={addScene}><WandSparkles size={16} /> Add AI scene</button></div>
        </aside>

        <section className="preview-area">
          <div className="preview-toolbar"><span><Layers3 size={15} /> Scene preview</span><button><Maximize2 size={15} /></button></div>
          <div className={`preview-stage aspect-${activeProject.aspect_ratio.replace(':', '-')}`}>
            {previewAsset ? <img src={assetUrl(previewAsset.file_url)} alt="Current fashion preview" /> : <div className="preview-placeholder"><Sparkles /><strong>Start your fashion story</strong><span>Upload a dress or model image to begin.</span></div>}
            {selectedScene?.text_overlay && <div className="preview-text">{selectedScene.text_overlay}</div>}
            <div className="preview-badge"><Sparkles size={12} /> AI preview</div>
          </div>
          <div className="playback-controls">
            <button onClick={() => setPlayhead(Math.max(0, playhead - 5))}><RotateCcw size={16} /></button>
            <button className="play-button" onClick={() => setIsPlaying(!isPlaying)}>{isPlaying ? <Pause /> : <Play />}</button>
            <span>{playhead.toFixed(1)}s / {Math.max(1, totalDuration).toFixed(1)}s</span>
            <button onClick={() => setPlayhead(0)}><Maximize2 size={16} /></button>
          </div>
        </section>

        <aside className="properties-panel">
          <div className="properties-heading"><div><strong>Scene properties</strong><span>{selectedScene ? selectedScene.title : 'Select a scene'}</span></div><Settings2 size={18} /></div>
          {selectedScene ? (
            <div className="properties-form">
              <label>Scene title<input value={sceneDraft.title} onChange={(event) => setSceneDraft({ ...sceneDraft, title: event.target.value })} /></label>
              <label>Custom prompt<textarea rows="5" value={sceneDraft.prompt} onChange={(event) => setSceneDraft({ ...sceneDraft, prompt: event.target.value })} /></label>
              <div className="field-row"><label>Camera<select value={sceneDraft.cameraAngle} onChange={(event) => setSceneDraft({ ...sceneDraft, cameraAngle: event.target.value })}><option value="eye-level">Eye level</option><option value="low-angle">Low angle</option><option value="close-up">Close-up</option><option value="tracking">Tracking</option></select></label><label>Duration<input type="number" min="1" max="20" value={sceneDraft.duration} onChange={(event) => setSceneDraft({ ...sceneDraft, duration: event.target.value })} /></label></div>
              <label>Movement<select value={sceneDraft.movement} onChange={(event) => setSceneDraft({ ...sceneDraft, movement: event.target.value })}><option value="walk-forward">Walk toward camera</option><option value="show-dress">Show dress with hands</option><option value="touch-fabric">Touch fabric</option><option value="turn-around">Turn around</option><option value="pose">Pose</option><option value="close-up">Close-up shot</option></select></label>
              <label>Background<select value={sceneDraft.background} onChange={(event) => setSceneDraft({ ...sceneDraft, background: event.target.value })}><option value="studio">Premium studio</option><option value="city">Urban street</option><option value="runway">Runway</option><option value="beach">Beach</option><option value="custom">Custom</option></select></label>
              <div className="field-row"><label>Lighting<select value={sceneDraft.lighting} onChange={(event) => setSceneDraft({ ...sceneDraft, lighting: event.target.value })}><option value="soft-studio">Soft studio</option><option value="golden-hour">Golden hour</option><option value="dramatic">Dramatic</option><option value="neon">Neon</option></select></label><label>Style<select value={sceneDraft.visualStyle} onChange={(event) => setSceneDraft({ ...sceneDraft, visualStyle: event.target.value })}><option value="editorial">Editorial</option><option value="cinematic">Cinematic</option><option value="luxury">Luxury</option><option value="minimal">Minimal</option></select></label></div>
              <label>Text overlay<input value={sceneDraft.textOverlay} onChange={(event) => setSceneDraft({ ...sceneDraft, textOverlay: event.target.value })} placeholder="Add campaign text" /></label>
              <button className="secondary-btn wide" onClick={saveScene}><Save size={15} /> Save changes</button>
              <button className="danger-btn" onClick={async () => { await deleteScene(selectedScene.id); setSelectedScene(null); }}><Trash2 size={15} /> Delete scene</button>
            </div>
          ) : (
            <div className="properties-empty"><Sparkles /><p>Select a scene in the timeline to customize camera, motion, lighting, and style.</p></div>
          )}
        </aside>
      </div>

      <section className="timeline-shell">
        <div className="timeline-toolbar"><div><button onClick={() => setIsPlaying(!isPlaying)}>{isPlaying ? <Pause /> : <Play />}</button><span>{playhead.toFixed(1)}s</span></div><div><button onClick={() => setZoom(Math.max(0.5, zoom - 0.25))}><ZoomIn className="flip" /></button><input type="range" min="0.5" max="2" step="0.25" value={zoom} onChange={(event) => setZoom(Number(event.target.value))} /><button onClick={() => setZoom(Math.min(2, zoom + 0.25))}><ZoomIn /></button></div><button onClick={() => createTrack(id, { name: `Track ${tracks.length + 1}`, type: 'video' })}><Plus size={15} /> Track</button></div>
        <div className="timeline-content" style={{ '--timeline-scale': zoom }}>
          <div className="timeline-labels">{tracks.map((track) => <div key={track.id}><span className={`track-icon track-${track.type}`}>{track.type === 'audio' ? <Music2 /> : track.type === 'text' ? 'T' : <Layers3 />}</span><strong>{track.name}</strong><small>{track.type}</small></div>)}</div>
          <div className="timeline-tracks">
            <div className="time-ruler">{Array.from({ length: 16 }, (_, index) => <span key={index}>{index * 2}s</span>)}</div>
            {tracks.map((track) => (
              <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd} key={track.id}>
                <SortableContext items={(track.clips ?? []).map((clip) => clip.id)} strategy={horizontalListSortingStrategy}>
                  <div className={`timeline-row track-row-${track.type}`}>
                    {(track.clips ?? []).map((clip) => <SortableClip key={clip.id} clip={clip} selected={selectedClip?.id === clip.id} onSelect={(value) => { setSelectedClip(value); setSelectedScene(scenes.find((scene) => scene.id === value.scene_id) ?? null); }} onDelete={deleteClip} />)}
                    {!track.clips?.length && <button className="empty-track" onClick={addScene}>Drop clips here or add a scene</button>}
                  </div>
                </SortableContext>
              </DndContext>
            ))}
            <div className="playhead" style={{ left: `${Math.min(100, playhead * 3)}%` }}><span /></div>
          </div>
        </div>
      </section>

      {workflowOpen && <AIWorkflowModal onClose={() => setWorkflowOpen(false)} />}
    </div>
  );
}
