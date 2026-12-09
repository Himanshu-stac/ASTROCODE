import { create } from 'zustand';
import { fetchBackendHealth } from '../lib/api';
import type { HealthResponse } from '../types/api';

const HEALTH_CACHE_TTL_MS = 15_000;
let inflightHealthCheck: Promise<void> | null = null;
let healthRequestSeq = 0;

interface AppState {
  sidebarCollapsed: boolean;
  editorTheme: 'vs-dark' | 'light';
  editorFontSize: number;
  minimapEnabled: boolean;
  autoSaveEnabled: boolean;
  health: HealthResponse | null;
  healthCheckedAt: number;
  healthLoading: boolean;
  healthError: string | null;
  toggleSidebar: () => void;
  toggleEditorTheme: () => void;
  setEditorTheme: (theme: 'vs-dark' | 'light') => void;
  setEditorFontSize: (size: number) => void;
  toggleMinimap: () => void;
  toggleAutoSave: () => void;
  refreshHealth: (force?: boolean) => Promise<void>;
}

export const useAppStore = create<AppState>((set, get) => ({
  sidebarCollapsed: false,
  editorTheme: 'vs-dark',
  editorFontSize: 13,
  minimapEnabled: true,
  autoSaveEnabled: true,
  health: null,
  healthCheckedAt: 0,
  healthLoading: false,
  healthError: null,

  toggleSidebar: () => set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed })),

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
        const message = err instanceof Error ? err.message : 'Unable to reach backend';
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
