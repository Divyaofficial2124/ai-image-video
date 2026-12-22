import { BrowserRouter, Route, Routes } from 'react-router-dom';
import AppLayout from './components/AppLayout';
import ProtectedRoute from './components/ProtectedRoute';
import AuthPage from './pages/AuthPage';
import Dashboard from './pages/Dashboard';
import ProjectsPage from './pages/ProjectsPage';
import CreateProject from './pages/CreateProject';
import MyVideos from './pages/MyVideos';
import VideoEditor from './pages/VideoEditor';
import ImageStudio from './pages/ImageStudio';

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<AuthPage />} />
        <Route element={<ProtectedRoute />}>
          <Route element={<AppLayout />}>
            <Route index element={<Dashboard />} />
            <Route path="/projects" element={<ProjectsPage />} />
            <Route path="/projects/new" element={<CreateProject />} />
            <Route path="/videos" element={<MyVideos />} />
            <Route path="/image-studio" element={<ImageStudio />} />
          </Route>
          <Route path="/editor/:id" element={<VideoEditor />} />
        </Route>
        <Route path="*" element={<AuthPage />} />
      </Routes>
    </BrowserRouter>
  );
}
