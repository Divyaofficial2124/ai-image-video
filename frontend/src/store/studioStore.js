import { create } from 'zustand';
import { api } from '../services/api';

const initialAuth = () => {
  try {
    return JSON.parse(localStorage.getItem('fashion-studio-user')) ?? null;
  } catch {
    return null;
  }
};

export const useStudioStore = create((set, get) => ({
  user: initialAuth(),
  token: localStorage.getItem('fashion-studio-token'),
  projects: [],
  videos: [],
  activeProject: null,
  assets: [],
  scenes: [],
  tracks: [],
  generationJobs: [],
  generationConfiguration: null,
  pvideoDailyLimit: null,
  generatedImages: [],
  loading: false,
  error: '',

  setError: (error) => set({ error }),
  clearError: () => set({ error: '' }),

  authenticate: async (mode, values) => {
    set({ loading: true, error: '' });
    try {
      const { data } = await api.post(`/auth/${mode}`, values);
      localStorage.setItem('fashion-studio-token', data.token);
      localStorage.setItem('fashion-studio-user', JSON.stringify(data.user));
      set({ user: data.user, token: data.token, loading: false });
      return data.user;
    } catch (error) {
      set({ loading: false, error: error.message });
      throw error;
    }
  },

  logout: () => {
    localStorage.removeItem('fashion-studio-token');
    localStorage.removeItem('fashion-studio-user');
    set({ user: null, token: null, projects: [], videos: [], activeProject: null });
  },

  loadProjects: async () => {
    set({ loading: true, error: '' });
    try {
      const { data } = await api.get('/projects');
      set({ projects: data.projects, loading: false });
    } catch (error) {
      set({ loading: false, error: error.message });
    }
  },

  createProject: async (values) => {
    const { data } = await api.post('/projects', values);
    set((state) => ({ projects: [data.project, ...state.projects] }));
    return data.project;
  },

  loadProject: async (id) => {
    set({ loading: true, error: '' });
    try {
      const { data } = await api.get(`/projects/${id}`);
      set({
        activeProject: data.project,
        assets: data.assets,
        scenes: data.scenes,
        tracks: data.tracks,
        generationJobs: data.generationJobs ?? [],
        loading: false,
      });
      return data;
    } catch (error) {
      set({ loading: false, error: error.message });
      throw error;
    }
  },

  uploadAssets: async (projectId, files, type) => {
    const form = new FormData();
    files.forEach((file) => form.append('files', file));
    form.append('type', type);
    const { data } = await api.post(`/media/projects/${projectId}`, form);
    set((state) => ({ assets: [...data.assets, ...state.assets] }));
    return data.assets;
  },

  deleteAsset: async (id) => {
    await api.delete(`/media/${id}`);
    set((state) => ({ assets: state.assets.filter((asset) => asset.id !== id) }));
  },

  createScene: async (projectId, values) => {
    const { data } = await api.post(`/scenes/projects/${projectId}`, values);
    set((state) => ({ scenes: [...state.scenes, data.scene] }));
    return data.scene;
  },

  loadGenerationConfiguration: async () => {
    const { data } = await api.get('/generation/config');
    set({ generationConfiguration: data.configuration });
    return data.configuration;
  },

  loadPVideoDailyLimit: async () => {
    const { data } = await api.get('/generation/pvideo/daily-limit');
    set({ pvideoDailyLimit: data.pvideoDailyLimit });
    return data.pvideoDailyLimit;
  },

  startGeneration: async (projectId, type, values) => {
    const { data } = await api.post(`/generation/projects/${projectId}/${type}`, values);
    set((state) => ({ generationJobs: [data.job, ...state.generationJobs] }));
    return data.job;
  },

  getGenerationJob: async (id) => {
    const { data } = await api.get(`/generation/jobs/${id}`);
    set((state) => ({
      generationJobs: state.generationJobs.map((job) => (job.id === id ? data.job : job)),
    }));
    return data.job;
  },

  retryGeneration: async (id) => {
    const { data } = await api.post(`/generation/jobs/${id}/retry`);
    set((state) => ({ generationJobs: [data.job, ...state.generationJobs] }));
    return data.job;
  },

  loadGeneratedImages: async (projectId) => {
    const { data } = await api.get(`/generation/projects/${projectId}/images`);
    set({ generatedImages: data.images });
    return data.images;
  },

  deleteGeneratedImage: async (id) => {
    await api.delete(`/generation/images/${id}`);
    set((state) => ({ generatedImages: state.generatedImages.filter((image) => image.id !== id) }));
  },

  updateProjectSelection: async (id, values) => {
    await api.patch(`/projects/${id}`, values);
    set((state) => ({ activeProject: { ...state.activeProject, ...values } }));
  },

  updateScene: async (id, values) => {
    await api.patch(`/scenes/${id}`, values);
    set((state) => ({
      scenes: state.scenes.map((scene) => (scene.id === id ? { ...scene, ...values } : scene)),
    }));
  },

  deleteScene: async (id) => {
    await api.delete(`/scenes/${id}`);
    set((state) => ({ scenes: state.scenes.filter((scene) => scene.id !== id) }));
  },

  createTrack: async (projectId, values) => {
    const { data } = await api.post(`/timeline/projects/${projectId}/tracks`, values);
    set((state) => ({ tracks: [...state.tracks, { ...data, ...values, clips: [] }] }));
  },

  createClip: async (trackId, values) => {
    const { data } = await api.post(`/timeline/${trackId}/clips`, values);
    set((state) => ({
      tracks: state.tracks.map((track) =>
        track.id === trackId ? { ...track, clips: [...(track.clips ?? []), { id: data.id, ...values }] } : track,
      ),
    }));
  },

  updateClip: async (id, values) => {
    await api.patch(`/timeline/clips/${id}`, values);
    set((state) => ({
      tracks: state.tracks.map((track) => ({
        ...track,
        clips: (track.clips ?? []).map((clip) => (clip.id === id ? { ...clip, ...values } : clip)),
      })),
    }));
  },

  deleteClip: async (id) => {
    await api.delete(`/timeline/clips/${id}`);
    set((state) => ({
      tracks: state.tracks.map((track) => ({
        ...track,
        clips: (track.clips ?? []).filter((clip) => clip.id !== id),
      })),
    }));
  },

  loadVideos: async () => {
    set({ loading: true, error: '' });
    try {
      const { data } = await api.get('/videos');
      set({ videos: data.videos, loading: false });
      return data.videos;
    } catch (requestError) {
      set({ loading: false, error: requestError.message });
      throw requestError;
    }
  },

  deleteVideo: async (id) => {
    await api.delete(`/videos/${id}`);
    set((state) => ({ videos: state.videos.filter((video) => video.id !== id) }));
  },

  ensureSession: async () => {
    if (!get().token) return false;
    try {
      const { data } = await api.get('/auth/me');
      set({ user: data.user });
      return true;
    } catch {
      get().logout();
      return false;
    }
  },
}));
