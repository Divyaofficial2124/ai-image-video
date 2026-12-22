import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { FolderKanban, MoreHorizontal, Plus, Search } from 'lucide-react';
import { useStudioStore } from '../store/studioStore';
import Loading from '../components/Loading';

export default function ProjectsPage() {
  const { projects, loadProjects, loading, error } = useStudioStore();
  const [query, setQuery] = useState('');
  useEffect(() => { loadProjects(); }, [loadProjects]);
  const filtered = projects.filter((project) => project.name.toLowerCase().includes(query.toLowerCase()));

  return (
    <div className="page">
      <header className="page-header"><div><span className="eyebrow">Workspace</span><h1>My Projects</h1><p>Manage every campaign and creative version in one place.</p></div><Link className="primary-btn" to="/projects/new"><Plus size={18} /> New project</Link></header>
      <div className="toolbar"><div className="search-field"><Search size={17} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search projects..." /></div><span>{filtered.length} projects</span></div>
      {loading ? <Loading /> : error ? <div className="error-banner">{error}</div> : filtered.length === 0 ? (
        <div className="empty-state"><FolderKanban /><h3>No projects found</h3><p>Create a project or adjust your search.</p></div>
      ) : (
        <div className="project-grid project-grid-large">{filtered.map((project) => (
          <Link className="project-card" to={`/editor/${project.id}`} key={project.id}>
            <div className={`project-thumb thumb-${project.id % 3}`}><span>{project.aspect_ratio}</span><button aria-label="Project menu"><MoreHorizontal /></button></div>
            <div className="project-card-body"><h3>{project.name}</h3><p>{project.description || 'No description'}</p><div className="card-meta"><span>{project.scene_count ?? 0} scenes</span><span>{new Date(project.updated_at).toLocaleDateString()}</span></div></div>
          </Link>
        ))}</div>
      )}
    </div>
  );
}
