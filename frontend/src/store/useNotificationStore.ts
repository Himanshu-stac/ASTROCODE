import { create } from 'zustand';
import {
  acceptCollaborationInvitation,
  declineCollaborationInvitation,
  deleteNotificationItem,
  extractApiError,
  fetchNotifications,
  fetchUnreadNotificationCount,
  markAllNotificationsRead,
  markNotificationRead,
} from '../lib/api';
import { getNotificationWebSocketUrl } from '../lib/wsUrls';
import type { UserNotification } from '../types/api';

interface NotificationState {
  items: UserNotification[];
  unreadCount: number;
  loading: boolean;
  error: string | null;
  connected: boolean;

  loadNotifications: (page?: number, size?: number) => Promise<void>;
  refreshUnreadCount: () => Promise<void>;
  markRead: (notificationId: string) => Promise<void>;
  markAllRead: () => Promise<void>;
  removeNotification: (notificationId: string) => Promise<void>;
  acceptInvitationFromNotification: (notification: UserNotification) => Promise<boolean>;
  declineInvitationFromNotification: (notification: UserNotification) => Promise<boolean>;
  connectRealtime: (token: string) => void;
  disconnectRealtime: () => void;
  reset: () => void;
}

let activeSocket: WebSocket | null = null;
let reconnectTimer: number | null = null;
let currentToken: string | null = null;

export const useNotificationStore = create<NotificationState>((set, get) => ({
  items: [],
  unreadCount: 0,
  loading: false,
  error: null,
  connected: false,

  loadNotifications: async (page = 0, size = 25) => {
    set({ loading: true, error: null });
    try {
      const res = await fetchNotifications({ page, size });
      set({
        items: res.items,
        unreadCount: res.unreadCount,
        loading: false,
      });
    } catch (err) {
      set({
        loading: false,
        error: extractApiError(err).message,
      });
    }
  },

  refreshUnreadCount: async () => {
    try {
      const unreadCount = await fetchUnreadNotificationCount();
      set({ unreadCount });
    } catch {
      // Best-effort polling fallback when WS is unavailable
    }
  },

  markRead: async (notificationId) => {
    const updated = await markNotificationRead(notificationId);
    set((state) => {
      const nextItems = state.items.map((n) => (n.id === notificationId ? updated : n));
      const wasUnread = state.items.find((n) => n.id === notificationId)?.read === false;
      return {
        items: nextItems,
        unreadCount: wasUnread ? Math.max(0, state.unreadCount - 1) : state.unreadCount,
      };
    });
  },

  markAllRead: async () => {
    const unreadCount = await markAllNotificationsRead();
    const nowIso = new Date().toISOString();
    set((state) => ({
      unreadCount,
      items: state.items.map((n) => (n.read ? n : { ...n, read: true, readAt: nowIso })),
    }));
  },

  removeNotification: async (notificationId) => {
    const existing = get().items.find((n) => n.id === notificationId);
    await deleteNotificationItem(notificationId);
    set((state) => ({
      items: state.items.filter((n) => n.id !== notificationId),
      unreadCount:
        existing && !existing.read ? Math.max(0, state.unreadCount - 1) : state.unreadCount,
    }));
  },

  acceptInvitationFromNotification: async (notification) => {
    if (!notification.relatedInvitationId) return false;
    await acceptCollaborationInvitation(notification.relatedInvitationId);
    if (!notification.read) {
      await get().markRead(notification.id).catch(() => {});
    }
    return true;
  },

  declineInvitationFromNotification: async (notification) => {
    if (!notification.relatedInvitationId) return false;
    await declineCollaborationInvitation(notification.relatedInvitationId);
    if (!notification.read) {
      await get().markRead(notification.id).catch(() => {});
    }
    return true;
  },

  connectRealtime: (token) => {
    if (!token || typeof WebSocket === 'undefined') return;
    if (currentToken === token && activeSocket && activeSocket.readyState <= WebSocket.OPEN) {
      return;
    }
    get().disconnectRealtime();
    currentToken = token;

    try {
      const ws = new WebSocket(getNotificationWebSocketUrl(token));
      activeSocket = ws;

      ws.onopen = () => {
        set({ connected: true });
      };

      ws.onmessage = (event) => {
        try {
          const payload = JSON.parse(event.data) as {
            type?: string;
            unreadCount?: number;
            notification?: UserNotification;
          };
          if (payload.type === 'NOTIFICATION_CREATED' && payload.notification) {
            const incoming = payload.notification;
            set((state) => {
              const filtered = state.items.filter((item) => item.id !== incoming.id);
              return {
                items: [incoming, ...filtered],
                unreadCount:
                  typeof payload.unreadCount === 'number'
                    ? payload.unreadCount
                    : state.unreadCount + (incoming.read ? 0 : 1),
              };
            });
          } else if (payload.type === 'UNREAD_COUNT' && typeof payload.unreadCount === 'number') {
            set({ unreadCount: payload.unreadCount });
          }
        } catch {
          // Ignore malformed notification frames
        }
      };

      ws.onclose = (ev) => {
        if (activeSocket === ws) {
          activeSocket = null;
          set({ connected: false });
          // Do not auto-reconnect on explicit policy revocation (1008) or missing token.
          if (ev.code !== 1008 && currentToken) {
            reconnectTimer = window.setTimeout(() => {
              if (currentToken) {
                get().connectRealtime(currentToken);
              }
            }, 5000);
          }
        }
      };

      ws.onerror = () => {
        set({ connected: false });
      };
    } catch {
      set({ connected: false });
    }
  },

  disconnectRealtime: () => {
    currentToken = null;
    if (reconnectTimer !== null) {
      window.clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    if (activeSocket) {
      try {
        activeSocket.close();
      } catch {
        // Ignore
      }
      activeSocket = null;
    }
    set({ connected: false });
  },

  reset: () => {
    get().disconnectRealtime();
    set({
      items: [],
      unreadCount: 0,
      loading: false,
      error: null,
      connected: false,
    });
  },
}));
