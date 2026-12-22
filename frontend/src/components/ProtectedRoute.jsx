import { Navigate, Outlet } from 'react-router-dom';
import { useStudioStore } from '../store/studioStore';

export default function ProtectedRoute() {
  const token = useStudioStore((state) => state.token);
  return token ? <Outlet /> : <Navigate to="/login" replace />;
}
