import { create } from 'zustand';
import {
  extractApiError,
  getCurrentUser,
  loginUser,
  logoutUser,
  refreshSession,
  registerAuthBridge,
  registerUser,
  updateCurrentUser,
} from '../lib/api';
import { useNotificationStore } from './useNotificationStore';
import { useProjectStore } from './useProjectStore';
import type {
  AuthResponse,
  LoginPayload,
  RegisterPayload,
  UpdateProfilePayload,
  UserProfile,
} from '../types/api';

interface PendingVerificationState {
  email: string;
  maskedEmail: string | null;
  message: string | null;
}

interface AuthState {
  user: UserProfile | null;
  accessToken: string | null;
  isAuthenticated: boolean;
  isInitializing: boolean;
  loading: boolean;
  error: string | null;
  errorCode: string | null;
  fieldErrors: Record<string, string>;
  pendingVerification: PendingVerificationState | null;

  initializeAuth: () => Promise<void>;
  register: (payload: RegisterPayload) => Promise<boolean>;
  login: (payload: LoginPayload) => Promise<boolean>;
  logout: () => Promise<void>;
  fetchMe: () => Promise<void>;
  updateProfile: (payload: UpdateProfilePayload) => Promise<boolean>;
  setSession: (auth: AuthResponse) => void;
  clearSession: () => void;
  clearError: () => void;
  clearPendingVerification: () => void;
}

let initPromise: Promise<void> | null = null;

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  accessToken: null,
  isAuthenticated: false,
  isInitializing: true,
  loading: false,
  error: null,
  errorCode: null,
  fieldErrors: {},
  pendingVerification: null,

  setSession: (auth) => {
    if (!auth.accessToken) {
      set({
        user: null,
        accessToken: null,
        isAuthenticated: false,
        isInitializing: false,
        pendingVerification: auth.verificationRequired
          ? {
              email: auth.user.email,
              maskedEmail: auth.maskedEmail ?? null,
              message: auth.message ?? null,
            }
          : null,
      });
      return;
    }
    set({
      user: auth.user,
      accessToken: auth.accessToken,
      isAuthenticated: true,
      isInitializing: false,
      error: null,
      errorCode: null,
      fieldErrors: {},
      pendingVerification: null,
    });
  },

  clearSession: () => {
    useProjectStore.getState().resetProjectState();
    useNotificationStore.getState().reset();
    set({
      user: null,
      accessToken: null,
      isAuthenticated: false,
      isInitializing: false,
    });
  },

  clearError: () => set({ error: null, errorCode: null, fieldErrors: {} }),

  clearPendingVerification: () => set({ pendingVerification: null }),

  initializeAuth: async () => {
    if (get().isAuthenticated) {
      set({ isInitializing: false });
      return;
    }
    if (!initPromise) {
      initPromise = refreshSession()
        .then((auth) => {
          get().setSession(auth);
        })
        .catch(() => {
          get().clearSession();
        })
        .finally(() => {
          initPromise = null;
        });
    }
    await initPromise;
  },

  register: async (payload) => {
    set({ loading: true, error: null, errorCode: null, fieldErrors: {} });
    try {
      const auth = await registerUser(payload);
      get().setSession(auth);
      set({ loading: false });
      return true;
    } catch (err) {
      const parsed = extractApiError(err);
      set({
        loading: false,
        error: parsed.message,
        errorCode: parsed.code ?? null,
        fieldErrors: parsed.fieldErrors,
      });
      return false;
    }
  },

  login: async (payload) => {
    set({ loading: true, error: null, errorCode: null, fieldErrors: {} });
    try {
      const auth = await loginUser(payload);
      get().setSession(auth);
      set({ loading: false });
      return true;
    } catch (err) {
      const parsed = extractApiError(err);
      set({
        loading: false,
        error: parsed.message,
        errorCode: parsed.code ?? null,
        fieldErrors: parsed.fieldErrors,
        pendingVerification:
          parsed.code === 'EMAIL_VERIFICATION_REQUIRED'
            ? {
                email: payload.identifier,
                maskedEmail: parsed.maskedEmail ?? null,
                message: parsed.message,
              }
            : null,
      });
      return false;
    }
  },

  logout: async () => {
    set({ loading: true });
    try {
      await logoutUser();
    } catch {
      // Clear local session even if server cookie was already invalidated.
    } finally {
      get().clearSession();
      set({ loading: false, error: null, fieldErrors: {} });
    }
  },

  fetchMe: async () => {
    const user = await getCurrentUser();
    set({ user, isAuthenticated: true });
  },

  updateProfile: async (payload) => {
    set({ loading: true, error: null, fieldErrors: {} });
    try {
      const updated = await updateCurrentUser(payload);
      set({ user: updated, loading: false, error: null, fieldErrors: {} });
      return true;
    } catch (err) {
      const { message, fieldErrors } = extractApiError(err);
      set({ loading: false, error: message, fieldErrors });
      return false;
    }
  },
}));

registerAuthBridge({
  getAccessToken: () => useAuthStore.getState().accessToken,
  setSession: (auth) => useAuthStore.getState().setSession(auth),
  clearSession: () => useAuthStore.getState().clearSession(),
});
