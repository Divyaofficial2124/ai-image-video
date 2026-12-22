import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { ArrowRight, Sparkles } from 'lucide-react';
import { useStudioStore } from '../store/studioStore';

export default function AuthPage() {
  const [mode, setMode] = useState('login');
  const [values, setValues] = useState({ name: '', email: '', password: '' });
  const { token, authenticate, loading, error } = useStudioStore();
  const navigate = useNavigate();
  if (token) return <Navigate to="/" replace />;

  async function submit(event) {
    event.preventDefault();
    try {
      await authenticate(mode, values);
      navigate('/');
    } catch {}
  }

  return (
    <div className="auth-page">
      <section className="auth-visual">
        <div className="auth-logo"><Sparkles size={22} /> AI Image Studio</div>
        <div className="auth-copy">
          <span className="eyebrow">AI-powered production suite</span>
          <h1>Turn any idea into a finished image.</h1>
          <p>Generate, edit, and transform images in English, Tamil, or Tanglish. Fashion try-on and cinematic video tools are included.</p>
        </div>
        <div className="auth-glow" />
      </section>
      <section className="auth-form-wrap">
        <form className="auth-form" onSubmit={submit}>
          <span className="eyebrow">Welcome</span>
          <h2>{mode === 'login' ? 'Sign in to your studio' : 'Create your workspace'}</h2>
          <p>{mode === 'login' ? 'Continue where you left off.' : 'Start creating your next visual concept.'}</p>
          {mode === 'register' && (
            <label>Full name<input required value={values.name} onChange={(event) => setValues({ ...values, name: event.target.value })} placeholder="Alex Morgan" /></label>
          )}
          <label>Email address<input required type="email" value={values.email} onChange={(event) => setValues({ ...values, email: event.target.value })} placeholder="you@studio.com" /></label>
          <label>Password<input required minLength={8} type="password" value={values.password} onChange={(event) => setValues({ ...values, password: event.target.value })} placeholder="Minimum 8 characters" /></label>
          {error && <div className="error-banner">{error}</div>}
          <button className="primary-btn wide" disabled={loading}>{loading ? 'Please wait...' : mode === 'login' ? 'Sign in' : 'Create account'}<ArrowRight size={17} /></button>
          <button type="button" className="text-btn" onClick={() => setMode(mode === 'login' ? 'register' : 'login')}>
            {mode === 'login' ? 'New to AI Image Studio? Create an account' : 'Already have an account? Sign in'}
          </button>
        </form>
      </section>
    </div>
  );
}
