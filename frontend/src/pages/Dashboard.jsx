import { useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Clock3, FolderKanban, Plus, Sparkles, WandSparkles } from 'lucide-react';
import { useStudioStore } from '../store/studioStore';
import Loading from '../components/Loading';

export default function Dashboard() {
  const { user, projects, loading, loadProjects, error } = useStudioStore();
  const navigate = useNavigate();
  useEffect(() => { loadProjects(); }, [loadProjects]);

  return (
    <div className="page dashboard-page">
      <header className="page-header">
        <div><span className="eyebrow">Creative workspace</span><h1>Good {new Date().getHours() < 12 ? 'morning' : 'evening'}, {user?.name?.split(' ')[0]}</h1><p>Create images, edit concepts, and produce fashion videos from one studio.</p></div>
        <Link className="primary-btn" to="/projects/new"><Plus size={18} /> New project</Link>
      </header>
      <section className="hero-card">
        <div className="hero-copy"><span className="pill"><Sparkles size={14} /> General AI creative suite</span><h2>Create any image,<br />from any prompt.</h2><p>Generate, edit, and transform images in English, Tamil, or Tanglish, then continue into fashion try-on or video production.</p><button className="primary-btn" onClick={() => navigate('/image-studio')}><WandSparkles size={18} /> Open Image Studio</button></div>
        <div className="hero-art"><div className="fashion-card card-one"><div className="fashion-silhouette" /></div><div className="fashion-card card-two"><div className="fashion-silhouette" /></div><div className="spark spark-one">✦</div><div className="spark spark-two">✦</div></div>
      </section>
      <section className="metrics-grid">
        <article><span className="metric-icon coral"><FolderKanban size={20} /></span><div><strong>{projects.length}</strong><span>Active projects</span></div></article>
        <article><span className="metric-icon violet"><Sparkles size={20} /></span><div><strong>{projects.reduce((sum, project) => sum + Number(project.scene_count ?? 0), 0)}</strong><span>Scenes created</span></div></article>
        <article><span className="metric-icon blue"><Clock3 size={20} /></span><div><strong>{projects.reduce((sum, project) => sum + Number(project.video_count ?? 0), 0)}</strong><span>Videos generated</span></div></article>
      </section>
      <section className="section-block">
        <div className="section-heading"><div><h2>Recent projects</h2><p>Your latest creative work</p></div><Link to="/projects">View all <ArrowRight size={15} /></Link></div>
        {loading ? <Loading /> : error ? <div className="error-banner">{error}</div> : projects.length === 0 ? (
          <div className="empty-state"><FolderKanban /><h3>No projects yet</h3><p>Create your first project and start generating images.</p><Link className="secondary-btn" to="/projects/new"><Plus size={16} /> Create project</Link></div>
        ) : (
          <div className="project-grid">{projects.slice(0, 3).map((project) => (
            <Link className="project-card" to={`/editor/${project.id}`} key={project.id}>
              <div className={`project-thumb thumb-${project.id % 3}`}><span>{project.aspect_ratio}</span></div>
              <div className="project-card-body"><h3>{project.name}</h3><p>{project.scene_count ?? 0} scenes · Updated {new Date(project.updated_at).toLocaleDateString()}</p><span className={`status status-${project.status}`}>{project.status}</span></div>
            </Link>
          ))}</div>
        )}
      </section>
    </div>
  );
}
