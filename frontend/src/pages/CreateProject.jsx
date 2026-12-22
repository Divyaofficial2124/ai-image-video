import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Check, Sparkles } from 'lucide-react';
import { useStudioStore } from '../store/studioStore';

export default function CreateProject() {
  const [values, setValues] = useState({ name: '', description: '', aspectRatio: '9:16' });
  const [submitting, setSubmitting] = useState(false);
  const { createProject, error, setError } = useStudioStore();
  const navigate = useNavigate();

  async function submit(event) {
    event.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const project = await createProject(values);
      navigate(`/editor/${project.id}`);
    } catch (error) {
      setError(error.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="page create-page">
      <button className="back-btn" onClick={() => navigate(-1)}><ArrowLeft size={16} /> Back</button>
      <div className="create-layout">
        <div className="create-intro"><span className="eyebrow">New campaign</span><h1>Create a project</h1><p>Set your canvas and give your production a clear direction. You can adjust every detail in the editor.</p><div className="feature-line"><Check /> Professional scene controls</div><div className="feature-line"><Check /> Multi-track timeline</div><div className="feature-line"><Check /> Multiple export formats</div></div>
        <form className="create-form" onSubmit={submit}>
          <div className="form-heading"><span className="form-icon"><Sparkles /></span><div><h2>Project details</h2><p>Start with the essentials.</p></div></div>
          <label>Project name<input required maxLength={180} value={values.name} onChange={(event) => setValues({ ...values, name: event.target.value })} placeholder="Summer collection campaign" /></label>
          <label>Description<textarea rows="4" value={values.description} onChange={(event) => setValues({ ...values, description: event.target.value })} placeholder="Describe the campaign, mood, and desired outcome..." /></label>
          <fieldset><legend>Canvas format</legend><div className="format-grid">
            {[['9:16', 'Reels', '1080 × 1920'], ['16:9', 'YouTube', '1920 × 1080'], ['1:1', 'Square', '1080 × 1080']].map(([ratio, label, size]) => (
              <label className={`format-option ${values.aspectRatio === ratio ? 'selected' : ''}`} key={ratio}><input type="radio" name="aspect" value={ratio} checked={values.aspectRatio === ratio} onChange={() => setValues({ ...values, aspectRatio: ratio })} /><span className={`format-shape shape-${ratio.replace(':', '-')}`} /><strong>{label}</strong><small>{size}</small></label>
            ))}
          </div></fieldset>
          {error && <div className="error-banner">{error}</div>}
          <button className="primary-btn wide" disabled={submitting}>{submitting ? 'Creating...' : 'Create project'}<ArrowRight size={17} /></button>
        </form>
      </div>
    </div>
  );
}
