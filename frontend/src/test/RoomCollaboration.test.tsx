import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import * as api from '../lib/api';
import { useAppStore } from '../store/useAppStore';
import { useAuthStore } from '../store/useAuthStore';
import { useProjectStore } from '../store/useProjectStore';
import { useRoomStore } from '../store/useRoomStore';
import type {
  ChatMessage,
  ProjectFileNode,
  ProjectSummary,
  RoomDetail,
  RoomParticipant,
  RoomSummary,
} from '../types/api';

vi.mock('@monaco-editor/react', () => ({
  default: ({ value, options }: { value?: string; options?: { readOnly?: boolean } }) => (
    <pre data-testid="monaco-mock" data-readonly={String(Boolean(options?.readOnly))}>
      {value}
    </pre>
  ),
}));

class MockWebSocket {
  static instances: MockWebSocket[] = [];
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;

  readonly url: string;
  readyState = MockWebSocket.CONNECTING;
  sent: string[] = [];
  onopen: ((event: Event) => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onclose: ((event: CloseEvent) => void) | null = null;

  constructor(url: string) {
    this.url = url;
    MockWebSocket.instances.push(this);
  }

  open() {
    this.readyState = MockWebSocket.OPEN;
    this.onopen?.(new Event('open'));
  }

  receiveJson(payload: Record<string, unknown>) {
    this.onmessage?.(new MessageEvent('message', { data: JSON.stringify(payload) }));
  }

  send(data: string) {
    this.sent.push(data);
  }

  close() {
    this.readyState = MockWebSocket.CLOSED;
  }
}

const ownerUser = {
  id: '11111111-1111-1111-1111-111111111111',
  username: 'alice_dev',
  email: 'alice@devsync.dev',
  fullName: 'Alice Mercer',
  bio: 'Owner',
  avatarUrl: null,
  roles: ['USER'],
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-01T00:00:00Z',
};

const viewerUser = {
  ...ownerUser,
  id: '22222222-2222-2222-2222-222222222222',
  username: 'bob_viewer',
  email: 'bob@devsync.dev',
  fullName: 'Bob Viewer',
};

const sampleProject: ProjectSummary = {
  id: 'aaaa1111-1111-1111-1111-111111111111',
  name: 'Distributed Room Project',
  description: 'Phase 6 Coding Room project',
  defaultLanguage: 'java',
  ownerId: ownerUser.id,
  ownerUsername: ownerUser.username,
  currentUserRole: 'OWNER',
  memberCount: 2,
  fileCount: 1,
  lastOpenedAt: '2026-12-02T01:00:00Z',
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-02T01:00:00Z',
};

const mainFile: ProjectFileNode = {
  id: 'f-main-java',
  projectId: sampleProject.id,
  parentId: null,
  name: 'Main.java',
  nodeType: 'FILE',
  language: 'java',
  content: 'public class Main {}',
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-02T00:00:00Z',
};

const sampleRoom: RoomSummary = {
  id: 'rrrr1111-1111-1111-1111-111111111111',
  roomCode: 'DS-ROOM-2026',
  name: 'Sprint Review Room',
  description: 'Live collaborative coding and review',
  projectId: sampleProject.id,
  projectName: sampleProject.name,
  ownerId: ownerUser.id,
  ownerUsername: ownerUser.username,
  visibility: 'PRIVATE',
  status: 'ACTIVE',
  currentUserRole: 'OWNER',
  memberCount: 2,
  onlineCount: 2,
  closedAt: null,
  createdAt: '2026-12-02T00:00:00Z',
  updatedAt: '2026-12-02T01:00:00Z',
};

const sampleParticipants: RoomParticipant[] = [
  {
    id: 'rm-1',
    userId: ownerUser.id,
    username: ownerUser.username,
    email: ownerUser.email,
    fullName: ownerUser.fullName,
    role: 'OWNER',
    online: true,
    joinedAt: '2026-12-02T00:00:00Z',
  },
  {
    id: 'rm-2',
    userId: viewerUser.id,
    username: viewerUser.username,
    email: viewerUser.email,
    fullName: viewerUser.fullName,
    role: 'EDITOR',
    online: false,
    joinedAt: '2026-12-02T00:05:00Z',
  },
];

const initialMessages: ChatMessage[] = [
  {
    id: 'msg-sys-1',
    roomId: sampleRoom.id,
    senderId: ownerUser.id,
    senderUsername: ownerUser.username,
    senderName: ownerUser.fullName,
    messageType: 'SYSTEM',
    content: 'Alice Mercer created coding room DS-ROOM-2026',
    createdAt: '2026-12-02T00:00:00Z',
  },
];

const sampleRoomDetail: RoomDetail = {
  room: sampleRoom,
  participants: sampleParticipants,
  invitations: [],
  messages: initialMessages,
};

describe('ASTROCODE Coding Rooms & Real-Time Chat', () => {
  const originalWebSocket = globalThis.WebSocket;

  beforeEach(() => {
    vi.restoreAllMocks();
    MockWebSocket.instances = [];
    globalThis.WebSocket = MockWebSocket as unknown as typeof WebSocket;

    vi.spyOn(api, 'fetchBackendHealth').mockResolvedValue({
      status: 'UP',
      service: 'astrocode-backend',
      version: '0.1.0',
      database: 'UP',
      timestamp: '2026-12-02T00:00:00Z',
    });
    vi.spyOn(api, 'refreshSession').mockRejectedValue(new Error('No session'));
    vi.spyOn(api, 'fetchInterviews').mockResolvedValue([]);
    vi.spyOn(api, 'fetchExecutionHistory').mockResolvedValue([]);
    vi.spyOn(api, 'fetchCallParticipants').mockResolvedValue([]);
    vi.spyOn(api, 'fetchRtcConfig').mockResolvedValue({
      mode: 'mesh',
      maxMeshParticipants: 6,
      sfuConfigured: false,
      livekitUrl: null,
      iceServers: [{ urls: ['stun:stun.l.google.com:19302'] }],
    });

    useAppStore.setState({
      sidebarCollapsed: false,
      editorTheme: 'vs-dark',
      editorFontSize: 13,
      minimapEnabled: true,
      autoSaveEnabled: false,
    });
    useAuthStore.setState({
      user: ownerUser,
      accessToken: 'jwt-owner-123',
      isAuthenticated: true,
      isInitializing: false,
      loading: false,
      error: null,
      fieldErrors: {},
    });
    useProjectStore.getState().resetProjectState();
    useRoomStore.getState().clearActiveRoom();
    useRoomStore.setState({ rooms: [] });
  });

  afterEach(() => {
    useRoomStore.getState().disconnectRoomSocket();
    globalThis.WebSocket = originalWebSocket;
  });

  it('creates a room from Dashboard and joins another room via invitation link input', async () => {
    vi.spyOn(api, 'fetchProjects').mockResolvedValue([sampleProject]);
    vi.spyOn(api, 'fetchRooms').mockResolvedValue([sampleRoom]);
    const createRoomSpy = vi.spyOn(api, 'createRoom').mockResolvedValue(sampleRoom);
    const joinRoomSpy = vi.spyOn(api, 'joinRoom').mockResolvedValue(sampleRoomDetail);
    vi.spyOn(api, 'fetchRoomDetail').mockResolvedValue(sampleRoomDetail);
    vi.spyOn(api, 'fetchProjectDetail').mockResolvedValue({
      project: sampleProject,
      members: [],
      files: [mainFile],
    });

    window.history.pushState({}, '', '/dashboard');
    const { unmount } = render(<App />);

    await waitFor(() => {
      expect(
        screen.getAllByRole('button', { name: /Start Room for Distributed Room Project/i }).length,
      ).toBeGreaterThanOrEqual(1);
    });

    // Join Room modal parses /rooms/join/:token links cleanly
    fireEvent.click(screen.getAllByRole('button', { name: /Join Coding Room/i })[0]);
    fireEvent.change(screen.getByLabelText(/Room Code, Room ID, or Invitation Link/i), {
      target: { value: 'http://localhost:5173/rooms/join/abcdef1234567890' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^Join Room$/i }));

    await waitFor(() => {
      expect(joinRoomSpy).toHaveBeenCalledWith({ inviteToken: 'abcdef1234567890' });
      expect(screen.getByText('Sprint Review Room')).toBeInTheDocument();
      expect(screen.getByTestId('monaco-mock')).toBeInTheDocument();
    });
    await act(async () => {
      await Promise.resolve();
    });

    // Navigating back to dashboard and creating a room
    unmount();
    window.history.pushState({}, '', '/dashboard');
    render(<App />);
    await waitFor(() => {
      expect(screen.getAllByRole('button', { name: /Start Room for Distributed Room Project/i }).length).toBeGreaterThanOrEqual(1);
    });
    fireEvent.click(screen.getAllByRole('button', { name: /Start Room for Distributed Room Project/i })[0]);
    fireEvent.change(screen.getByLabelText(/Room Name/i), {
      target: { value: 'Architecture Pairing' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Launch Room/i }));

    await waitFor(() => {
      expect(createRoomSpy).toHaveBeenCalledWith({
        projectId: sampleProject.id,
        name: 'Architecture Pairing',
        description: sampleProject.description,
        visibility: 'PRIVATE',
      });
      expect(screen.getByText('Sprint Review Room')).toBeInTheDocument();
      expect(screen.getByTestId('monaco-mock')).toBeInTheDocument();
    });
    await act(async () => {
      await Promise.resolve();
    });
  });

  it('delivers live room WebSocket chat, typing indicators, invitations, role updates, and closes room', async () => {
    vi.spyOn(api, 'fetchRoomDetail').mockResolvedValue(sampleRoomDetail);
    vi.spyOn(api, 'fetchProjectDetail').mockResolvedValue({
      project: sampleProject,
      members: [],
      files: [mainFile],
    });
    const inviteSpy = vi.spyOn(api, 'createRoomInvitation').mockResolvedValue({
      id: 'inv-1',
      roomId: sampleRoom.id,
      token: 'invite-token-xyz',
      invitePath: '/rooms/join/invite-token-xyz',
      invitedUsername: null,
      role: 'VIEWER',
      expiresAt: '2026-12-03T00:00:00Z',
      acceptedAt: null,
      revoked: false,
      createdAt: '2026-12-02T01:00:00Z',
    });
    const roleSpy = vi.spyOn(api, 'updateRoomMemberRole').mockResolvedValue({
      ...sampleParticipants[1],
      role: 'VIEWER',
    });
    const closeSpy = vi.spyOn(api, 'closeRoom').mockResolvedValue({
      ...sampleRoom,
      status: 'CLOSED',
      onlineCount: 0,
    });

    window.history.pushState({}, '', `/rooms/${sampleRoom.id}`);
    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('Sprint Review Room')).toBeInTheDocument();
      expect(screen.getByText(/Alice Mercer created coding room/i)).toBeInTheDocument();
      expect(screen.getByTestId('monaco-mock')).toBeInTheDocument();
      expect(
        MockWebSocket.instances.some((ws) => ws.url.includes(`/ws/rooms/${sampleRoom.id}`)),
      ).toBe(true);
    });
    await act(async () => {
      await Promise.resolve();
    });

    // Room WebSocket connects with JWT token
    const roomWs = MockWebSocket.instances.find((ws) => ws.url.includes(`/ws/rooms/${sampleRoom.id}`));
    expect(roomWs).toBeDefined();

    act(() => {
      roomWs!.open();
      roomWs!.receiveJson({
        type: 'PRESENCE_UPDATE',
        roomId: sampleRoom.id,
        userId: viewerUser.id,
        online: true,
        onlineUserIds: [ownerUser.id, viewerUser.id],
      });
      roomWs!.receiveJson({
        type: 'TYPING',
        roomId: sampleRoom.id,
        userId: viewerUser.id,
        username: viewerUser.username,
        fullName: viewerUser.fullName,
        typing: true,
      });
      roomWs!.receiveJson({
        type: 'CHAT_MESSAGE',
        message: {
          id: 'msg-live-1',
          roomId: sampleRoom.id,
          senderId: viewerUser.id,
          senderUsername: viewerUser.username,
          senderName: viewerUser.fullName,
          messageType: 'CHAT',
          content: 'Ready to pair on Main.java!',
          createdAt: '2026-12-02T01:10:00Z',
        },
      });
    });

    expect(screen.getByText('Ready to pair on Main.java!')).toBeInTheDocument();

    // Owner sends message over live WS
    fireEvent.change(screen.getByLabelText(/Room chat message/i), {
      target: { value: 'Awesome, let us start!' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Send message/i }));

    expect(
      roomWs!.sent.some((frame) => {
        const parsed = JSON.parse(frame) as { type: string; content?: string };
        return parsed.type === 'CHAT_SEND' && parsed.content === 'Awesome, let us start!';
      }),
    ).toBe(true);

    // Participants tab shows online dot, allows role update and invite link creation
    fireEvent.click(screen.getByRole('button', { name: /Participants \(2\/2\)/i }));
    expect(screen.getByLabelText('bob_viewer online')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Role for bob_viewer'), {
      target: { value: 'VIEWER' },
    });
    await waitFor(() => {
      expect(roleSpy).toHaveBeenCalledWith(sampleRoom.id, 'rm-2', 'VIEWER');
    });

    fireEvent.change(screen.getByLabelText('Invitation role'), {
      target: { value: 'VIEWER' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Create Invite/i }));
    await waitFor(() => {
      expect(inviteSpy).toHaveBeenCalledWith(sampleRoom.id, {
        identifier: undefined,
        role: 'VIEWER',
      });
      expect(screen.getByText('/rooms/join/invite-token-xyz')).toBeInTheDocument();
    });

    // Close Room button
    fireEvent.click(screen.getByRole('button', { name: /Close Room/i }));
    await waitFor(() => {
      expect(closeSpy).toHaveBeenCalledWith(sampleRoom.id);
      expect(screen.getByText(/This coding room has been closed/i)).toBeInTheDocument();
    });
  });

  it('enforces read-only Monaco mode for room VIEWER and redeems invite link route', async () => {
    useAuthStore.setState({
      user: viewerUser,
      accessToken: 'jwt-viewer-123',
      isAuthenticated: true,
      isInitializing: false,
    });

    const viewerRoomDetail: RoomDetail = {
      room: { ...sampleRoom, currentUserRole: 'VIEWER' },
      participants: [
        { ...sampleParticipants[0] },
        { ...sampleParticipants[1], role: 'VIEWER', online: true },
      ],
      invitations: [],
      messages: initialMessages,
    };

    const joinSpy = vi.spyOn(api, 'joinRoom').mockResolvedValue(viewerRoomDetail);
    vi.spyOn(api, 'fetchRoomDetail').mockResolvedValue(viewerRoomDetail);
    vi.spyOn(api, 'fetchProjectDetail').mockResolvedValue({
      project: { ...sampleProject, currentUserRole: 'EDITOR' }, // Even if project role differs, room VIEWER stays read-only!
      members: [],
      files: [mainFile],
    });

    window.history.pushState({}, '', '/rooms/join/my-secret-invite');
    render(<App />);

    await waitFor(() => {
      expect(joinSpy).toHaveBeenCalledWith({ inviteToken: 'my-secret-invite' });
      expect(screen.getByText(/Read-only \(Viewer\)/i)).toBeInTheDocument();
      expect(screen.getByTestId('monaco-mock')).toHaveAttribute('data-readonly', 'true');
      expect(
        MockWebSocket.instances.some((ws) => ws.url.includes(`/ws/rooms/${sampleRoom.id}`)),
      ).toBe(true);
    });
    await act(async () => {
      await Promise.resolve();
    });

    expect(screen.getByTestId('monaco-mock')).toHaveAttribute('data-readonly', 'true');
    expect(screen.queryByRole('button', { name: /Close Room/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Leave Room/i })).toBeInTheDocument();
  });
});
