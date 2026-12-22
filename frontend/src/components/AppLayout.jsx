import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { Clapperboard, FolderKanban, Image, LayoutDashboard, LogOut, Sparkles, Video } from 'lucide-react';
import { useStudioStore } from '../store/studioStore';

const links = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/image-studio', label: 'Image Studio', icon: Image },
  { to: '/projects', label: 'My Projects', icon: FolderKanban },
  { to: '/videos', label: 'My Videos', icon: Video },
];

export default function AppLayout() {
  const { user, logout } = useStudioStore();
  const navigate = useNavigate();

  function handleLogout() {
    logout();
    navigate('/login');
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <Link to="/" className="brand">
          <span className="brand-mark"><Sparkles size={18} /></span>
          <span>AI Image Studio</span>
        </Link>
        <nav className="nav-list">
          {links.map(({ to, label, icon: Icon }) => (
            <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
              <Icon size={18} />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="account-card">
            <div className="avatar">{user?.name?.slice(0, 1).toUpperCase()}</div>
            <div>
              <strong>{user?.name}</strong>
              <span>{user?.email}</span>
            </div>
          </div>
          <button className="nav-link logout" onClick={handleLogout}>
            <LogOut size={18} /> Sign out
          </button>
        </div>
      </aside>
      <main className="main-area">
        <Outlet />
      </main>
      <div className="mobile-brand"><Clapperboard size={18} /> AI Image Studio</div>
    </div>
  );
}
