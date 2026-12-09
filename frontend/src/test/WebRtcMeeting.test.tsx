import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RoomWorkspacePage } from '../pages/RoomWorkspacePage';
import { useAuthStore } from '../store/useAuthStore';
import { useProjectStore } from '../store/useProjectStore';
import { useRoomStore } from '../store/useRoomStore';
import * as api from '../lib/api';

vi.mock('../components/ide/CodeEditorPane', () => ({
  CodeEditorPane: ({ file }: { file?: { name: string } }) => (
    <div data-testid="mock-monaco-editor">Editor:{file?.name ?? 'none'}</div>
  ),
}));

class FakeMediaTrack {
  id: string;
  kind: 'audio' | 'video';
  enabled = true;
  readyState: MediaStreamTrackState = 'live';
  onended: (() => void) | null = null;
  stop = vi.fn(() => {
    this.readyState = 'ended';
  });

  constructor(kind: 'audio' | 'video', id?: string) {
    this.kind = kind;
    this.id = id ?? `${kind}-${Math.random().toString(36).slice(2, 7)}`;
  }
}

class FakeMediaStream {
  private tracks: FakeMediaTrack[];
  id = `stream-${Math.random().toString(36).slice(2, 7)}`;

  constructor(tracks: FakeMediaTrack[] = []) {
    this.tracks = tracks;
  }

  getTracks() {
    return this.tracks;
  }

  getAudioTracks() {
    return this.tracks.filter((t) => t.kind === 'audio');
  }

  getVideoTracks() {
    return this.tracks.filter((t) => t.kind === 'video');
  }

  addTrack(track: FakeMediaTrack) {
    this.tracks.push(track);
  }
}

class FakeRTCPeerConnection {
  static instances: FakeRTCPeerConnection[] = [];
  connectionState: RTCPeerConnectionState = 'new';
  iceConnectionState: RTCIceConnectionState = 'new';
  signalingState: RTCSignalingState = 'stable';
  localDescription: RTCSessionDescriptionInit | null = null;
  remoteDescription: RTCSessionDescriptionInit | null = null;
  onicecandidate: ((ev: { candidate: RTCIceCandidate | null }) => void) | null = null;
  ontrack: ((ev: { streams: MediaStream[]; track: MediaStreamTrack }) => void) | null = null;
  onconnectionstatechange: (() => void) | null = null;
  oniceconnectionstatechange: (() => void) | null = null;
  onnegotiationneeded: (() => void) | null = null;
  senders: Array<{ track: FakeMediaTrack | null; replaceTrack: ReturnType<typeof vi.fn> }> = [];
  closed = false;

  constructor(_config?: RTCConfiguration) {
    FakeRTCPeerConnection.instances.push(this);
  }

  addTrack(track: FakeMediaTrack, _stream: FakeMediaStream) {
    const sender: { track: FakeMediaTrack | null; replaceTrack: ReturnType<typeof vi.fn> } = {
      track,
      replaceTrack: vi.fn(async (nextTrack: FakeMediaTrack | null) => {
        sender.track = nextTrack;
      }),
    };
    this.senders.push(sender);
    return sender;
  }

  getSenders() {
    return this.senders;
  }

  async createOffer() {
    return { type: 'offer' as RTCSdpType, sdp: 'v=0\r\nmock-offer\r\n' };
  }

  async createAnswer() {
    return { type: 'answer' as RTCSdpType, sdp: 'v=0\r\nmock-answer\r\n' };
  }

  async setLocalDescription(desc: RTCSessionDescriptionInit) {
    this.localDescription = desc;
    this.signalingState = desc.type === 'offer' ? 'have-local-offer' : 'stable';
  }

  async setRemoteDescription(desc: RTCSessionDescriptionInit) {
    this.remoteDescription = desc;
    this.signalingState = desc.type === 'offer' ? 'have-remote-offer' : 'stable';
  }

  async addIceCandidate(_candidate: RTCIceCandidateInit) {
    return undefined;
  }

  restartIce() {
    return undefined;
  }

  close() {
    this.closed = true;
    this.connectionState = 'closed';
  }

  emitConnected() {
    this.connectionState = 'connected';
    this.iceConnectionState = 'connected';
    this.onconnectionstatechange?.();
  }

  emitIceCandidate(cand: string) {
    this.onicecandidate?.({
      candidate: {
        toJSON: () => ({ candidate: cand, sdpMid: '0', sdpMLineIndex: 0 }),
      } as RTCIceCandidate,
    });
  }

  emitRemoteTrack() {
    const remoteStream = new FakeMediaStream([
      new FakeMediaTrack('audio', 'remote-a'),
      new FakeMediaTrack('video', 'remote-v'),
    ]);
    this.ontrack?.({
      streams: [remoteStream as unknown as MediaStream],
      track: remoteStream.getVideoTracks()[0] as unknown as MediaStreamTrack,
    });
  }
}

class FakeWebSocket {
  static OPEN = 1;
  static instances: FakeWebSocket[] = [];
  readyState = 1;
  url: string;
  sent: string[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((ev: { data: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  onclose: ((ev: { code: number }) => void) | null = null;

  constructor(url: string) {
    this.url = url;
    FakeWebSocket.instances.push(this);
    queueMicrotask(() => this.onopen?.());
  }

  send(data: string) {
    this.sent.push(data);
  }

  close() {
    this.readyState = 3;
    this.onclose?.({ code: 1000 });
  }

  receiveJson(payload: unknown) {
    this.onmessage?.({ data: JSON.stringify(payload) });
  }
}

describe('WebRTC audio/video meeting workflow', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    FakeRTCPeerConnection.instances = [];
    FakeWebSocket.instances = [];

    useAuthStore.setState({
      user: {
        id: 'user-alice',
        username: 'alice',
        email: 'alice@devsync.dev',
        fullName: 'Alice Dev',
        bio: null,
        avatarUrl: null,
        roles: ['USER'],
        createdAt: '2026-12-02T10:00:00Z',
        updatedAt: '2026-12-02T10:00:00Z',
      },
      accessToken: 'mock-jwt',
      isAuthenticated: true,
      isInitializing: false,
    });

    useProjectStore.setState({
      projects: [],
      projectsLoading: false,
      projectsError: null,
      activeProject: {
        id: 'proj-1',
        name: 'WebRTC Pair Lab',
        description: null,
        defaultLanguage: 'java',
        ownerId: 'user-alice',
        ownerUsername: 'alice',
        currentUserRole: 'OWNER',
        memberCount: 3,
        fileCount: 1,
        lastOpenedAt: '2026-12-02T10:00:00Z',
        createdAt: '2026-12-02T10:00:00Z',
        updatedAt: '2026-12-02T10:00:00Z',
      },
      files: [
        {
          id: 'file-1',
          projectId: 'proj-1',
          parentId: null,
          name: 'Main.java',
          nodeType: 'FILE',
          language: 'java',
          content: 'class Main {}',
          createdAt: '2026-12-02T10:00:00Z',
          updatedAt: '2026-12-02T10:00:00Z',
        },
      ],
      selectedFileId: 'file-1',
      openTabIds: ['file-1'],
      draftContents: { 'file-1': 'class Main {}' },
      savingFileIds: {},
      activeProjectLoading: false,
      activeProjectError: null,
    });

    useRoomStore.setState({
      rooms: [],
      error: null,
      activeRoom: {
        id: 'room-1',
        roomCode: 'SYNC-8888',
        name: 'Architecture Sync',
        description: null,
        visibility: 'PRIVATE',
        status: 'ACTIVE',
        projectId: 'proj-1',
        projectName: 'WebRTC Pair Lab',
        ownerId: 'user-alice',
        ownerUsername: 'alice',
        currentUserRole: 'OWNER',
        memberCount: 3,
        onlineCount: 3,
        createdAt: '2026-12-02T10:00:00Z',
        updatedAt: '2026-12-02T10:00:00Z',
        closedAt: null,
      },
      participants: [
        {
          id: 'pm-1',
          userId: 'user-alice',
          username: 'alice',
          email: 'alice@devsync.dev',
          fullName: 'Alice Dev',
          role: 'OWNER',
          online: true,
          joinedAt: '2026-12-02T10:00:00Z',
        },
        {
          id: 'pm-2',
          userId: 'user-bob',
          username: 'bob',
          email: 'bob@devsync.dev',
          fullName: 'Bob Coder',
          role: 'EDITOR',
          online: true,
          joinedAt: '2026-12-02T10:00:00Z',
        },
        {
          id: 'pm-3',
          userId: 'user-carol',
          username: 'carol',
          email: 'carol@devsync.dev',
          fullName: 'Carol Reviewer',
          role: 'INTERVIEWER',
          online: true,
          joinedAt: '2026-12-02T10:00:00Z',
        },
      ],
      invitations: [],
      messages: [],
      typingUsers: [],
      callParticipants: [],
      wsStatus: 'connected',
      loading: false,
      closedReason: null,
    });

    vi.spyOn(api, 'fetchRoomDetail').mockResolvedValue({
      room: useRoomStore.getState().activeRoom!,
      participants: useRoomStore.getState().participants,
      invitations: [],
      messages: [],
    });
    vi.spyOn(api, 'fetchProjectDetail').mockResolvedValue({
      project: useProjectStore.getState().activeProject!,
      members: [],
      files: useProjectStore.getState().files,
    });
    vi.spyOn(api, 'fetchExecutionHistory').mockResolvedValue([]);
    vi.spyOn(api, 'fetchCallParticipants').mockResolvedValue([]);
    vi.spyOn(api, 'fetchRtcConfig').mockResolvedValue({
      mode: 'mesh',
      maxMeshParticipants: 6,
      sfuConfigured: false,
      livekitUrl: null,
      iceServers: [{ urls: ['stun:stun.l.google.com:19302'] }],
    });

    Object.defineProperty(HTMLMediaElement.prototype, 'play', {
      configurable: true,
      value: vi.fn().mockResolvedValue(undefined),
    });

    const getUserMedia = vi.fn().mockImplementation(
      async () => new FakeMediaStream([new FakeMediaTrack('audio'), new FakeMediaTrack('video')])
    );
    const getDisplayMedia = vi.fn().mockImplementation(
      async () => new FakeMediaStream([new FakeMediaTrack('video', 'screen-track-1')])
    );

    Object.defineProperty(globalThis.navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia, getDisplayMedia },
    });

    (globalThis as unknown as { MediaStream: typeof FakeMediaStream }).MediaStream = FakeMediaStream;
    (globalThis as unknown as { RTCPeerConnection: typeof FakeRTCPeerConnection }).RTCPeerConnection =
      FakeRTCPeerConnection;
    (globalThis as unknown as { RTCSessionDescription: new (init: RTCSessionDescriptionInit) => RTCSessionDescriptionInit }).RTCSessionDescription =
      class {
        type: RTCSdpType;
        sdp?: string;
        constructor(init: RTCSessionDescriptionInit) {
          this.type = init.type;
          this.sdp = init.sdp;
        }
      };
    (globalThis as unknown as { RTCIceCandidate: new (init: RTCIceCandidateInit) => RTCIceCandidateInit }).RTCIceCandidate =
      class {
        candidate?: string;
        sdpMid?: string | null;
        sdpMLineIndex?: number | null;
        constructor(init: RTCIceCandidateInit) {
          this.candidate = init.candidate;
          this.sdpMid = init.sdpMid;
          this.sdpMLineIndex = init.sdpMLineIndex;
        }
      };
    (globalThis as unknown as { WebSocket: typeof FakeWebSocket }).WebSocket = FakeWebSocket;
  });

  function renderRoomPage() {
    return render(
      <MemoryRouter initialEntries={['/rooms/room-1']}>
        <Routes>
          <Route path="/rooms/:roomId" element={<RoomWorkspacePage />} />
        </Routes>
      </MemoryRouter>
    );
  }

  it('starts group call, negotiates WebRTC offer/answer/ICE, toggles mic/cam/screen/chat, and leaves cleanly', async () => {
    renderRoomPage();

    const ws = await waitFor(() => {
      const found = FakeWebSocket.instances.find((w) => w.url.includes('/ws/rooms/room-1'));
      expect(found).toBeDefined();
      return found!;
    });
    const startBtn = await screen.findByRole('button', { name: /Start Video Call/i });
    await waitFor(() => {
      expect(startBtn).not.toBeDisabled();
    });
    await act(async () => {
      fireEvent.click(startBtn);
    });

    await waitFor(() => {
      expect(ws.sent.some((raw) => JSON.parse(raw).type === 'CALL_JOIN')).toBe(true);
    });

    // Backend confirms Alice + Bob in call -> Alice initiates WebRTC Offer to Bob
    act(() => {
      ws.receiveJson({
        type: 'CALL_STATE',
        roomId: 'room-1',
        participants: [
          {
            userId: 'user-alice',
            username: 'alice',
            fullName: 'Alice Dev',
            audioEnabled: true,
            videoEnabled: true,
            screenSharing: false,
            joinedAt: '2026-12-02T10:00:00Z',
          },
          {
            userId: 'user-bob',
            username: 'bob',
            fullName: 'Bob Coder',
            audioEnabled: true,
            videoEnabled: true,
            screenSharing: false,
            joinedAt: '2026-12-02T10:00:01Z',
          },
        ],
      });
    });

    await waitFor(() => {
      expect(FakeRTCPeerConnection.instances.length).toBe(1);
      expect(ws.sent.some((raw) => JSON.parse(raw).type === 'RTC_OFFER')).toBe(true);
    });

    const pcBob = FakeRTCPeerConnection.instances[0];
    act(() => {
      pcBob.emitRemoteTrack();
      pcBob.emitIceCandidate('candidate:1 1 UDP 2122252543 127.0.0.1 55555 typ host');
      ws.receiveJson({
        type: 'RTC_ANSWER',
        roomId: 'room-1',
        fromUserId: 'user-bob',
        sdp: { type: 'answer', sdp: 'v=0\r\nmock-bob-answer\r\n' },
      });
      pcBob.emitConnected();
    });

    await waitFor(() => {
      expect(screen.getByTestId('video-tile-user-alice')).toBeInTheDocument();
      expect(screen.getByTestId('video-tile-user-bob')).toBeInTheDocument();
      expect(screen.getByText('Connected')).toBeInTheDocument();
    });

    // 3rd participant Carol joins -> adaptive grid scales to 3 tiles
    act(() => {
      ws.receiveJson({
        type: 'CALL_PEER_JOINED',
        roomId: 'room-1',
        participant: {
          userId: 'user-carol',
          username: 'carol',
          fullName: 'Carol Reviewer',
          audioEnabled: false,
          videoEnabled: false,
          screenSharing: false,
          joinedAt: '2026-12-02T10:00:02Z',
        },
        participants: [
          {
            userId: 'user-alice',
            username: 'alice',
            fullName: 'Alice Dev',
            audioEnabled: true,
            videoEnabled: true,
            screenSharing: false,
            joinedAt: '2026-12-02T10:00:00Z',
          },
          {
            userId: 'user-bob',
            username: 'bob',
            fullName: 'Bob Coder',
            audioEnabled: true,
            videoEnabled: true,
            screenSharing: false,
            joinedAt: '2026-12-02T10:00:01Z',
          },
          {
            userId: 'user-carol',
            username: 'carol',
            fullName: 'Carol Reviewer',
            audioEnabled: false,
            videoEnabled: false,
            screenSharing: false,
            joinedAt: '2026-12-02T10:00:02Z',
          },
        ],
      });
    });

    await waitFor(() => {
      expect(screen.getByTestId('video-tile-user-carol')).toBeInTheDocument();
      expect(screen.getByTestId('meeting-video-grid').className).toContain('sm:grid-cols-2');
    });

    // Mic mute & Camera off send CALL_MEDIA_STATE
    fireEvent.click(screen.getByRole('button', { name: 'Mute microphone' }));
    fireEvent.click(screen.getByRole('button', { name: 'Turn camera off' }));

    await waitFor(() => {
      const mediaUpdates = ws.sent
        .map((s) => JSON.parse(s))
        .filter((f) => f.type === 'CALL_MEDIA_STATE');
      expect(mediaUpdates.some((u) => u.audioEnabled === false)).toBe(true);
      expect(mediaUpdates.some((u) => u.videoEnabled === false)).toBe(true);
    });

    // Screen sharing replaces outgoing video sender track
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Share screen' }));
    });
    await waitFor(() => {
      expect(screen.getByText('Sharing screen')).toBeInTheDocument();
      expect(pcBob.senders.some((s) => s.replaceTrack.mock.calls.length > 0)).toBe(true);
    });

    // Collapsible chat panel opens inside meeting UI
    const meetingFooter = screen.getByLabelText('Meeting Controls');
    fireEvent.click(meetingFooter.querySelector('button:has(svg.lucide-message-square)') ?? screen.getAllByRole('button', { name: /Chat/i })[1]);
    expect(screen.getByLabelText('Meeting Collaboration Panel')).toBeInTheDocument();

    // Leave call closes peer connections and sends CALL_LEAVE; shows Join Call (2) since Bob & Carol remain in call
    fireEvent.click(screen.getByRole('button', { name: /Leave Call/i }));
    await waitFor(() => {
      expect(pcBob.closed).toBe(true);
      expect(ws.sent.some((raw) => JSON.parse(raw).type === 'CALL_LEAVE')).toBe(true);
      expect(screen.getByRole('button', { name: /Join Call \(2\)/i })).toBeInTheDocument();
    });
  });
});
