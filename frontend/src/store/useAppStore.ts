import { create } from 'zustand';
import { fetchBackendHealth } from '../lib/api';
import type { HealthResponse } from '../types/api';

interface AppState {
  sidebarCollapsed: boolean;
  editorTheme: 'vs-dark' | 'light';
  editorFontSize: number;
  minimapEnabled: boolean;
  autoSaveEnabled: boolean;
  health: HealthResponse | null;
  healthLoading: boolean;
  healthError: string | null;
  toggleSidebar: () => void;
  toggleEditorTheme: () => void;
  setEditorTheme: (theme: 'vs-dark' | 'light') => void;
  setEditorFontSize: (size: number) => void;
  toggleMinimap: () => void;
  toggleAutoSave: () => void;
  refreshHealth: () => Promise<void>;
}

export const useAppStore = create<AppState>((set) => ({
  sidebarCollapsed: false,
  editorTheme: 'vs-dark',
  editorFontSize: 13,
  minimapEnabled: true,
  autoSaveEnabled: true,
  health: null,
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

  refreshHealth: async () => {
    set({ healthLoading: true, healthError: null });
    try {
      const health = await fetchBackendHealth();
      set({ health, healthLoading: false, healthError: null });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to reach backend';
      set({ health: null, healthLoading: false, healthError: message });
    }
  },
}));
