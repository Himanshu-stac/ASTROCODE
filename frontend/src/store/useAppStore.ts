import { create } from 'zustand';
import { fetchBackendHealth } from '../lib/api';
import type { HealthResponse } from '../types/api';

const HEALTH_CACHE_TTL_MS = 15_000;
const THEME_STORAGE_KEY = 'astrocode_theme';
let inflightHealthCheck: Promise<void> | null = null;
let healthRequestSeq = 0;

function readInitialUiTheme(): 'dark' | 'light' {
  try {
    if (typeof window !== 'undefined') {
      const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === 'light' || saved === 'dark') {
        document.documentElement.classList.toggle('dark', saved === 'dark');
        return saved;
      }
      document.documentElement.classList.add('dark');
    }
  } catch {
    // Ignore storage issues in restricted browsers
  }
  return 'dark';
}

function applyDocumentTheme(theme: 'dark' | 'light') {
  try {
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('dark', theme === 'dark');
    }
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    }
  } catch {
    // Ignore storage issues
  }
}

interface AppState {
  sidebarCollapsed: boolean;
  uiTheme: 'dark' | 'light';
  editorTheme: 'vs-dark' | 'light';
  editorFontSize: number;
  minimapEnabled: boolean;
  autoSaveEnabled: boolean;
  health: HealthResponse | null;
  healthCheckedAt: number;
  healthLoading: boolean;
  healthError: string | null;
  toggleSidebar: () => void;
  setUiTheme: (theme: 'dark' | 'light') => void;
  toggleUiTheme: () => void;
  toggleEditorTheme: () => void;
  setEditorTheme: (theme: 'vs-dark' | 'light') => void;
  setEditorFontSize: (size: number) => void;
  toggleMinimap: () => void;
  toggleAutoSave: () => void;
  refreshHealth: (force?: boolean) => Promise<void>;
}

const initialTheme = readInitialUiTheme();

export const useAppStore = create<AppState>((set, get) => ({
  sidebarCollapsed: false,
  uiTheme: initialTheme,
  editorTheme: initialTheme === 'light' ? 'light' : 'vs-dark',
  editorFontSize: 13,
  minimapEnabled: true,
  autoSaveEnabled: true,
  health: null,
  healthCheckedAt: 0,
  healthLoading: false,
  healthError: null,

  toggleSidebar: () => set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed })),

  setUiTheme: (uiTheme) => {
    applyDocumentTheme(uiTheme);
    set({
      uiTheme,
      editorTheme: uiTheme === 'light' ? 'light' : 'vs-dark',
    });
  },

  toggleUiTheme: () => {
    const next = get().uiTheme === 'dark' ? 'light' : 'dark';
    applyDocumentTheme(next);
    set({
      uiTheme: next,
      editorTheme: next === 'light' ? 'light' : 'vs-dark',
    });
  },

  toggleEditorTheme: () =>
    set((state) => ({
      editorTheme: state.editorTheme === 'vs-dark' ? 'light' : 'vs-dark',
    })),

  setEditorTheme: (editorTheme) => set({ editorTheme }),

  setEditorFontSize: (editorFontSize) => set({ editorFontSize }),

  toggleMinimap: () => set((state) => ({ minimapEnabled: !state.minimapEnabled })),

  toggleAutoSave: () => set((state) => ({ autoSaveEnabled: !state.autoSaveEnabled })),

  refreshHealth: async (force = false) => {
    const { health, healthCheckedAt } = get();
    if (!force && health && Date.now() - healthCheckedAt < HEALTH_CACHE_TTL_MS) {
      return;
    }
    if (inflightHealthCheck && !force) {
      return inflightHealthCheck;
    }

    set({ healthLoading: true, healthError: null });
    const reqId = ++healthRequestSeq;
    const currentRun = (async () => {
      try {
        const nextHealth = await fetchBackendHealth();
        set({
          health: nextHealth,
          healthCheckedAt: Date.now(),
          healthLoading: false,
          healthError: null,
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unable to reach service';
        set({
          health: null,
          healthCheckedAt: 0,
          healthLoading: false,
          healthError: message,
        });
      } finally {
        if (healthRequestSeq === reqId) {
          inflightHealthCheck = null;
        }
      }
    })();

    inflightHealthCheck = currentRun;
    return currentRun;
  },
}));
