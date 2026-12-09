import { create } from 'zustand';
import {
  addRoomMember as addRoomMemberApi,
  closeRoom as closeRoomApi,
  createRoom as createRoomApi,
  createRoomInvitation as createRoomInvitationApi,
  extractApiError,
  fetchRoomDetail,
  fetchRooms,
  joinRoom as joinRoomApi,
  leaveRoom as leaveRoomApi,
  removeRoomMember as removeRoomMemberApi,
  sendRoomMessage as sendRoomMessageApi,
  updateRoomMemberRole as updateRoomMemberRoleApi,
} from '../lib/api';
import { getRoomWebSocketUrl } from '../lib/wsUrls';
import type {
  AddRoomMemberPayload,
  CallParticipant,
  ChatMessage,
  CreateInvitationPayload,
  CreateRoomPayload,
  JoinRoomPayload,
  RoomDetail,
  RoomInvitation,
  RoomParticipant,
  RoomRole,
  RoomSummary,
  RoomWsStatus,
  TypingUser,
} from '../types/api';
import type { RtcSignalMessage } from '../lib/rtc/RtcTransport';
import { useAuthStore } from './useAuthStore';

export interface VersionRestoredEvent {
  type: 'VERSION_RESTORED';
  roomId: string;
  projectId: string;
  versionNumber: number;
  restoredByUsername: string;
}

interface RoomState {
  rooms: RoomSummary[];
  activeRoom: RoomSummary | null;
  participants: RoomParticipant[];
  invitations: RoomInvitation[];
  messages: ChatMessage[];
  typingUsers: TypingUser[];
  callParticipants: CallParticipant[];
  wsStatus: RoomWsStatus;
  loading: boolean;
  error: string | null;
  closedReason: string | null;

  loadRooms: () => Promise<void>;
  createRoom: (payload: CreateRoomPayload) => Promise<RoomSummary>;
  loadRoomDetail: (roomIdOrCode: string) => Promise<RoomDetail>;
  joinRoom: (payload: JoinRoomPayload) => Promise<RoomDetail>;
  createInvitation: (roomId: string, payload: CreateInvitationPayload) => Promise<RoomInvitation>;
  addMember: (roomId: string, payload: AddRoomMemberPayload) => Promise<RoomParticipant>;
  updateMemberRole: (
    roomId: string,
    memberId: string,
    role: RoomRole,
  ) => Promise<RoomParticipant>;
  removeMember: (roomId: string, memberId: string) => Promise<void>;
  leaveRoom: (roomId: string) => Promise<void>;
  closeRoom: (roomId: string) => Promise<RoomSummary>;
  connectRoomSocket: (roomId: string, currentUserId: string) => void;
  disconnectRoomSocket: () => void;
  sendChatMessage: (roomId: string, content: string) => Promise<void>;
  sendTyping: (typing: boolean) => void;
  sendRoomWsFrame: (payload: Record<string, unknown>) => boolean;
  registerRtcListener: (listener: (signal: RtcSignalMessage) => void) => () => void;
  registerVersionListener: (listener: (event: VersionRestoredEvent) => void) => () => void;
  clearActiveRoom: () => void;
  clearError: () => void;
}

let activeSocket: WebSocket | null = null;
let socketRoomId: string | null = null;
let socketToken: string | null = null;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
let shouldReconnect = false;
const typingExpiryTimers = new Map<string, ReturnType<typeof setTimeout>>();
const rtcListeners = new Set<(signal: RtcSignalMessage) => void>();
const versionListeners = new Set<(event: VersionRestoredEvent) => void>();

function notifyRtcListeners(signal: RtcSignalMessage) {
  rtcListeners.forEach((listener) => {
    try {
      listener(signal);
    } catch {
      // Protect socket handler from subscriber errors
    }
  });
}

function notifyVersionListeners(event: VersionRestoredEvent) {
  versionListeners.forEach((listener) => {
    try {
      listener(event);
    } catch {
      // Protect socket handler from subscriber errors
    }
  });
}

function clearSocketTimers() {
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  typingExpiryTimers.forEach((timer) => clearTimeout(timer));
  typingExpiryTimers.clear();
}

function appendUniqueMessage(list: ChatMessage[], msg: ChatMessage): ChatMessage[] {
  if (list.some((existing) => existing.id === msg.id)) {
    return list;
  }
  return [...list, msg];
}

export const useRoomStore = create<RoomState>((set, get) => ({
  rooms: [],
  activeRoom: null,
  participants: [],
  invitations: [],
  messages: [],
  typingUsers: [],
  callParticipants: [],
  wsStatus: 'disconnected',
  loading: false,
  error: null,
  closedReason: null,

  loadRooms: async () => {
    set({ loading: true, error: null });
    try {
      const rooms = await fetchRooms();
      set({ rooms, loading: false });
    } catch (error) {
      set({ loading: false, error: extractApiError(error).message });
    }
  },

  createRoom: async (payload) => {
    const created = await createRoomApi(payload);
    set((state) => ({
      rooms: [created, ...state.rooms.filter((r) => r.id !== created.id)],
    }));
    return created;
  },

  loadRoomDetail: async (roomIdOrCode) => {
    set({ loading: true, error: null, closedReason: null });
    try {
      const detail = await fetchRoomDetail(roomIdOrCode);
      set({
        activeRoom: detail.room,
        participants: detail.participants,
        invitations: detail.invitations,
        messages: detail.messages,
        loading: false,
      });
      return detail;
    } catch (error) {
      set({ loading: false, error: extractApiError(error).message });
      throw error;
    }
  },

  joinRoom: async (payload) => {
    set({ loading: true, error: null, closedReason: null });
    try {
      const detail = await joinRoomApi(payload);
      set((state) => ({
        activeRoom: detail.room,
        participants: detail.participants,
        invitations: detail.invitations,
        messages: detail.messages,
        rooms: [detail.room, ...state.rooms.filter((r) => r.id !== detail.room.id)],
        loading: false,
      }));
      return detail;
    } catch (error) {
      set({ loading: false, error: extractApiError(error).message });
      throw error;
    }
  },

  createInvitation: async (roomId, payload) => {
    const invitation = await createRoomInvitationApi(roomId, payload);
    set((state) => ({
      invitations: [invitation, ...state.invitations],
    }));
    return invitation;
  },

  addMember: async (roomId, payload) => {
    const member = await addRoomMemberApi(roomId, payload);
    set((state) => {
      const nextParticipants = [
        ...state.participants.filter((p) => p.id !== member.id),
        member,
      ];
      return {
        participants: nextParticipants,
        activeRoom:
          state.activeRoom && state.activeRoom.id === roomId
            ? { ...state.activeRoom, memberCount: nextParticipants.length }
            : state.activeRoom,
      };
    });
    return member;
  },

  updateMemberRole: async (roomId, memberId, role) => {
    const updated = await updateRoomMemberRoleApi(roomId, memberId, role);
    set((state) => ({
      participants: state.participants.map((p) => (p.id === memberId ? updated : p)),
    }));
    return updated;
  },

  removeMember: async (roomId, memberId) => {
    await removeRoomMemberApi(roomId, memberId);
    set((state) => {
      const nextParticipants = state.participants.filter((p) => p.id !== memberId);
      return {
        participants: nextParticipants,
        activeRoom:
          state.activeRoom && state.activeRoom.id === roomId
            ? { ...state.activeRoom, memberCount: nextParticipants.length }
            : state.activeRoom,
      };
    });
  },

  leaveRoom: async (roomId) => {
    get().disconnectRoomSocket();
    await leaveRoomApi(roomId);
    set((state) => ({
      rooms: state.rooms.filter((r) => r.id !== roomId),
      activeRoom: state.activeRoom?.id === roomId ? null : state.activeRoom,
      participants: state.activeRoom?.id === roomId ? [] : state.participants,
      invitations: state.activeRoom?.id === roomId ? [] : state.invitations,
      messages: state.activeRoom?.id === roomId ? [] : state.messages,
      typingUsers: [],
    }));
  },

  closeRoom: async (roomId) => {
    const closed = await closeRoomApi(roomId);
    get().disconnectRoomSocket();
    set((state) => ({
      rooms: state.rooms.map((r) => (r.id === roomId ? closed : r)),
      activeRoom: state.activeRoom?.id === roomId ? closed : state.activeRoom,
      participants: state.participants.map((p) => ({ ...p, online: false })),
      typingUsers: [],
      closedReason: 'This coding room has been closed by the owner.',
    }));
    return closed;
  },

  connectRoomSocket: (roomId, currentUserId) => {
    const token = useAuthStore.getState().accessToken;
    if (!token) {
      get().disconnectRoomSocket();
      set({ wsStatus: 'disconnected' });
      return;
    }

    if (
      activeSocket &&
      socketRoomId === roomId &&
      socketToken === token &&
      (activeSocket.readyState === WebSocket.OPEN ||
        activeSocket.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }

    get().disconnectRoomSocket();
    shouldReconnect = true;
    socketRoomId = roomId;
    socketToken = token;

    const openConnection = () => {
      const latestToken = useAuthStore.getState().accessToken;
      if (!shouldReconnect || !latestToken || socketRoomId !== roomId) {
        return;
      }

      socketToken = latestToken;
      set({ wsStatus: 'connecting' });
      const ws = new WebSocket(getRoomWebSocketUrl(roomId, latestToken));
      activeSocket = ws;

      ws.onopen = () => {
        if (activeSocket !== ws) return;
        set({ wsStatus: 'connected' });
        notifyRtcListeners({ type: 'WS_RECONNECTED', roomId });
      };

      ws.onmessage = (event) => {
        if (activeSocket !== ws) return;
        try {
          const payload = JSON.parse(String(event.data)) as Record<string, unknown>;
          const type = String(payload.type ?? '');

          if (type === 'CHAT_MESSAGE' && payload.message) {
            const msg = payload.message as ChatMessage;
            set((state) => ({
              messages: appendUniqueMessage(state.messages, msg),
              typingUsers: state.typingUsers.filter((t) => t.userId !== msg.senderId),
            }));
            if (msg.messageType === 'SYSTEM') {
              void fetchRoomDetail(roomId)
                .then((detail) => {
                  set({
                    activeRoom: detail.room,
                    participants: detail.participants,
                  });
                })
                .catch(() => undefined);
            }
          } else if (type === 'TYPING') {
            const typingUserId = String(payload.userId ?? '');
            const username = String(payload.username ?? '');
            const fullName = String(payload.fullName ?? username);
            const isTyping = Boolean(payload.typing);
            if (!typingUserId || typingUserId === currentUserId) return;

            const existingTimer = typingExpiryTimers.get(typingUserId);
            if (existingTimer) {
              clearTimeout(existingTimer);
              typingExpiryTimers.delete(typingUserId);
            }

            if (isTyping) {
              set((state) => ({
                typingUsers: [
                  ...state.typingUsers.filter((t) => t.userId !== typingUserId),
                  { userId: typingUserId, username, fullName },
                ],
              }));
              const expiry = setTimeout(() => {
                typingExpiryTimers.delete(typingUserId);
                set((state) => ({
                  typingUsers: state.typingUsers.filter((t) => t.userId !== typingUserId),
                }));
              }, 3500);
              typingExpiryTimers.set(typingUserId, expiry);
            } else {
              set((state) => ({
                typingUsers: state.typingUsers.filter((t) => t.userId !== typingUserId),
              }));
            }
          } else if (type === 'PRESENCE_UPDATE') {
            const onlineIds = new Set(
              Array.isArray(payload.onlineUserIds)
                ? payload.onlineUserIds.map((id) => String(id))
                : [],
            );
            const currentParticipants = get().participants;
            const hasUnknownOnlineUser = Array.from(onlineIds).some(
              (id) => !currentParticipants.some((p) => p.userId === id),
            );
            if (hasUnknownOnlineUser) {
              void fetchRoomDetail(roomId)
                .then((detail) => {
                  set({
                    activeRoom: detail.room,
                    participants: detail.participants,
                  });
                })
                .catch(() => undefined);
            } else {
              set((state) => ({
                participants: state.participants.map((p) => ({
                  ...p,
                  online: onlineIds.has(p.userId),
                })),
                activeRoom: state.activeRoom
                  ? { ...state.activeRoom, onlineCount: onlineIds.size }
                  : null,
              }));
            }
          } else if (type === 'ROLE_UPDATED') {
            const targetUserId = String(payload.userId ?? '');
            const nextRole = payload.role as RoomRole;
            set((state) => ({
              participants: state.participants.map((p) =>
                p.userId === targetUserId ? { ...p, role: nextRole } : p,
              ),
              activeRoom:
                state.activeRoom && targetUserId === currentUserId
                  ? { ...state.activeRoom, currentUserRole: nextRole }
                  : state.activeRoom,
            }));
          } else if (type === 'MEMBER_REMOVED') {
            const removedUserId = String(payload.userId ?? '');
            if (removedUserId === currentUserId) {
              shouldReconnect = false;
              set({
                closedReason: 'You were removed from this coding room.',
              });
            } else {
              set((state) => {
                const nextParticipants = state.participants.filter(
                  (p) => p.userId !== removedUserId,
                );
                return {
                  participants: nextParticipants,
                  activeRoom: state.activeRoom
                    ? { ...state.activeRoom, memberCount: nextParticipants.length }
                    : null,
                };
              });
            }
          } else if (type === 'ROOM_CLOSED') {
            shouldReconnect = false;
            set((state) => ({
              activeRoom: state.activeRoom
                ? { ...state.activeRoom, status: 'CLOSED', onlineCount: 0 }
                : null,
              participants: state.participants.map((p) => ({ ...p, online: false })),
              typingUsers: [],
              callParticipants: [],
              closedReason: 'This coding room has been closed by the owner.',
            }));
          } else if (type === 'CALL_STATE') {
            const list = Array.isArray(payload.participants)
              ? (payload.participants as CallParticipant[])
              : [];
            set({ callParticipants: list });
            notifyRtcListeners(payload as unknown as RtcSignalMessage);
          } else if (type === 'CALL_PEER_JOINED') {
            const list = Array.isArray(payload.participants)
              ? (payload.participants as CallParticipant[])
              : [];
            set({ callParticipants: list });
            notifyRtcListeners(payload as unknown as RtcSignalMessage);
          } else if (type === 'CALL_PEER_LEFT') {
            const list = Array.isArray(payload.participants)
              ? (payload.participants as CallParticipant[])
              : [];
            set({ callParticipants: list });
            notifyRtcListeners(payload as unknown as RtcSignalMessage);
          } else if (type === 'CALL_MEDIA_STATE' && payload.participant) {
            const updated = payload.participant as CallParticipant;
            set((state) => ({
              callParticipants: state.callParticipants.map((p) =>
                p.userId === updated.userId ? updated : p,
              ),
            }));
            notifyRtcListeners(payload as unknown as RtcSignalMessage);
          } else if (
            type === 'RTC_OFFER' ||
            type === 'RTC_ANSWER' ||
            type === 'RTC_ICE_CANDIDATE'
          ) {
            notifyRtcListeners(payload as unknown as RtcSignalMessage);
          } else if (type === 'VERSION_RESTORED') {
            notifyVersionListeners(payload as unknown as VersionRestoredEvent);
          }
        } catch {
          // Ignore malformed WS frames
        }
      };

      ws.onclose = (event) => {
        if (activeSocket === ws) {
          activeSocket = null;
        }
        set({ wsStatus: 'disconnected' });
        if (event.code === 4403 || event.code === 4404) {
          shouldReconnect = false;
          if (!get().closedReason) {
            set({
              closedReason:
                event.reason ||
                (event.code === 4404
                  ? 'This coding room has been closed.'
                  : 'Your access to this coding room was revoked.'),
            });
          }
          return;
        }
        if (shouldReconnect && socketRoomId === roomId) {
          reconnectTimer = setTimeout(openConnection, 2000);
        }
      };
    };

    openConnection();
  },

  disconnectRoomSocket: () => {
    shouldReconnect = false;
    socketRoomId = null;
    socketToken = null;
    clearSocketTimers();
    if (activeSocket) {
      try {
        activeSocket.close();
      } catch {
        // Ignore close failures
      }
      activeSocket = null;
    }
    set({ wsStatus: 'disconnected', typingUsers: [] });
  },

  sendChatMessage: async (roomId, content) => {
    const trimmed = content.trim();
    if (!trimmed) return;
    if (activeSocket && activeSocket.readyState === WebSocket.OPEN && socketRoomId === roomId) {
      activeSocket.send(JSON.stringify({ type: 'CHAT_SEND', content: trimmed }));
      return;
    }
    const saved = await sendRoomMessageApi(roomId, trimmed);
    set((state) => ({
      messages: appendUniqueMessage(state.messages, saved),
    }));
  },

  sendTyping: (typing) => {
    if (activeSocket && activeSocket.readyState === WebSocket.OPEN) {
      activeSocket.send(JSON.stringify({ type: 'TYPING', typing }));
    }
  },

  sendRoomWsFrame: (payload) => {
    if (activeSocket && activeSocket.readyState === WebSocket.OPEN) {
      activeSocket.send(JSON.stringify(payload));
      return true;
    }
    return false;
  },

  registerRtcListener: (listener) => {
    rtcListeners.add(listener);
    return () => {
      rtcListeners.delete(listener);
    };
  },

  registerVersionListener: (listener) => {
    versionListeners.add(listener);
    return () => {
      versionListeners.delete(listener);
    };
  },

  clearActiveRoom: () => {
    get().disconnectRoomSocket();
    set({
      activeRoom: null,
      participants: [],
      invitations: [],
      messages: [],
      typingUsers: [],
      callParticipants: [],
      closedReason: null,
      error: null,
    });
  },

  clearError: () => set({ error: null }),
}));
