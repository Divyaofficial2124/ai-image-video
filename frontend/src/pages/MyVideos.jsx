import { useEffect, useState } from 'react';
import { Download, Trash2, Video } from 'lucide-react';
import { assetUrl } from '../services/api';
import { useStudioStore } from '../store/studioStore';
import Loading from '../components/Loading';

export default function MyVideos() {
  const { videos, loadVideos, deleteVideo, loading, error } = useStudioStore();
  const [busy, setBusy] = useState(null);
  const [localError, setLocalError] = useState('');
  useEffect(() => { loadVideos(); }, [loadVideos]);

  async function remove(id) {
    if (!window.confirm('Delete this generated video?')) return;
    setBusy(id);
    setLocalError('');
    try {
      await deleteVideo(id);
    } catch (requestError) {
      setLocalError(requestError.message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="page">
      <header className="page-header"><div><span className="eyebrow">Render library</span><h1>My Videos</h1><p>Preview, download, and manage completed exports.</p></div></header>
      {(error || localError) && <div className="error-banner">{localError || error}</div>}
      {loading ? <Loading /> : videos.length === 0 ? (
        <div className="empty-state"><Video /><h3>No videos yet.</h3><p>Generate your first video!</p></div>
      ) : (
        <div className="video-grid">{videos.map((video) => (
          <article className="video-card" key={video.id}>
            <div className="video-thumb">
              <video src={assetUrl(video.file_url)} controls preload="metadata" />
              <span>{video.aspect_ratio}</span>
            </div>
            <div className="video-card-body">
              <div>
                <h3>{video.name}</h3>
                <p>{video.file_url?.split('/').pop() || 'video.mp4'}</p>
                <p>{video.project_name} · {Number(video.duration_seconds).toFixed(1)} sec · {video.status}</p>
                <p>{video.created_at ? new Date(video.created_at).toLocaleString() : ''}</p>
              </div>
              <div className="video-actions">
                <a href={assetUrl(video.file_url)} download={video.file_url?.split('/').pop()} title="Download"><Download size={17} /></a>
                <button onClick={() => remove(video.id)} disabled={busy === video.id} title="Delete"><Trash2 size={17} /></button>
              </div>
            </div>
          </article>
        ))}</div>
      )}
    </div>
  );
}
