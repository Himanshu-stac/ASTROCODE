import type { CallParticipant, RtcConfigResponse } from '../../types/api';

export interface RtcSignalMessage {
  type:
    | 'CALL_STATE'
    | 'CALL_PEER_JOINED'
    | 'CALL_PEER_LEFT'
    | 'CALL_MEDIA_STATE'
    | 'RTC_OFFER'
    | 'RTC_ANSWER'
    | 'RTC_ICE_CANDIDATE'
    | 'WS_RECONNECTED';
  roomId?: string;
  userId?: string;
  fromUserId?: string;
  fromUsername?: string;
  fromFullName?: string;
  participant?: CallParticipant;
  participants?: CallParticipant[];
  sdp?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
}

export interface MediaTransportAdapter {
  readonly kind: 'mesh' | 'livekit';
  join(localStream: MediaStream, initialPeers: CallParticipant[]): Promise<void>;
  handleSignal(signal: RtcSignalMessage): Promise<void>;
  replaceVideoTrack(track: MediaStreamTrack | null): Promise<void>;
  syncLocalStream(localStream: MediaStream): Promise<void>;
  closePeer(userId: string): void;
  closeAll(): void;
}

export function describeTransportStrategy(
  config: RtcConfigResponse | null,
  participantCount: number,
): { modeLabel: string; sfuRecommended: boolean } {
  const maxMesh = config?.maxMeshParticipants ?? 6;
  const sfuRecommended = participantCount > maxMesh;
  if (config?.mode === 'livekit' && config.sfuConfigured) {
    return { modeLabel: 'SFU (LiveKit)', sfuRecommended: false };
  }
  return {
    modeLabel: sfuRecommended ? `P2P Mesh (SFU ready >${maxMesh})` : 'P2P Mesh',
    sfuRecommended,
  };
}

interface MeshCallbacks {
  currentUserId: string;
  iceServers: RTCIceServer[];
  sendSignal: (payload: Record<string, unknown>) => boolean;
  onRemoteStream: (userId: string, stream: MediaStream) => void;
  onPeerRemoved: (userId: string) => void;
  onPeerConnectionStateChange: (userId: string, state: string) => void;
}

/**
 * WebRTC peer-to-peer mesh transport using RTCPeerConnection + ICE/STUN/TURN.
 * Isolated behind MediaTransportAdapter so group calls beyond maxMeshParticipants
 * can swap in an SFU (e.g. LiveKit) transport without rewriting meeting UI.
 */
export class MeshWebRtcTransport implements MediaTransportAdapter {
  readonly kind = 'mesh' as const;

  private readonly callbacks: MeshCallbacks;
  private readonly peers = new Map<string, RTCPeerConnection>();
  private readonly pendingCandidates = new Map<string, RTCIceCandidateInit[]>();
  private readonly politeRollbacks = new Map<string, boolean>();
  private localStream: MediaStream | null = null;

  constructor(callbacks: MeshCallbacks) {
    this.callbacks = callbacks;
  }

  async join(localStream: MediaStream, initialPeers: CallParticipant[]): Promise<void> {
    this.localStream = localStream;
    for (const peer of initialPeers) {
      if (peer.userId === this.callbacks.currentUserId) continue;
      await this.initiateOfferToPeer(peer.userId);
    }
  }

  async syncLocalStream(localStream: MediaStream): Promise<void> {
    this.localStream = localStream;
    for (const [remoteUserId, pc] of this.peers.entries()) {
      const senders = pc.getSenders();
      for (const track of localStream.getTracks()) {
        const existingSender = senders.find((s) => s.track?.kind === track.kind);
        if (existingSender) {
          await existingSender.replaceTrack(track);
        } else {
          pc.addTrack(track, localStream);
        }
      }
      if (pc.signalingState === 'stable') {
        await this.initiateOfferToPeer(remoteUserId);
      }
    }
  }

  async replaceVideoTrack(track: MediaStreamTrack | null): Promise<void> {
    for (const pc of this.peers.values()) {
      const videoSender = pc.getSenders().find((s) => s.track?.kind === 'video');
      if (videoSender) {
        await videoSender.replaceTrack(track);
      } else if (track && this.localStream) {
        pc.addTrack(track, this.localStream);
      }
    }
  }

  async handleSignal(signal: RtcSignalMessage): Promise<void> {
    if (signal.type === 'CALL_STATE' && signal.participants) {
      for (const peer of signal.participants) {
        if (peer.userId === this.callbacks.currentUserId) continue;
        if (!this.peers.has(peer.userId)) {
          await this.initiateOfferToPeer(peer.userId);
        }
      }
      return;
    }

    if (signal.type === 'CALL_PEER_LEFT' && signal.userId) {
      this.closePeer(signal.userId);
      return;
    }

    const fromUserId = signal.fromUserId;
    if (!fromUserId || fromUserId === this.callbacks.currentUserId) {
      return;
    }

    if (signal.type === 'RTC_OFFER' && signal.sdp) {
      const pc = this.ensurePeerConnection(fromUserId);
      const isCollision = pc.signalingState !== 'stable';
      const isPolite = this.callbacks.currentUserId.localeCompare(fromUserId) > 0;
      if (isCollision && !isPolite) {
        return;
      }
      if (isCollision && isPolite) {
        this.politeRollbacks.set(fromUserId, true);
        await Promise.all([
          pc.setLocalDescription({ type: 'rollback' }),
          pc.setRemoteDescription(new RTCSessionDescription(signal.sdp)),
        ]);
      } else {
        await pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
      }
      await this.flushPendingCandidates(fromUserId, pc);
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      this.callbacks.sendSignal({
        type: 'RTC_ANSWER',
        targetUserId: fromUserId,
        sdp: pc.localDescription ?? answer,
      });
      return;
    }

    if (signal.type === 'RTC_ANSWER' && signal.sdp) {
      const pc = this.peers.get(fromUserId);
      if (!pc) return;
      await pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
      await this.flushPendingCandidates(fromUserId, pc);
      return;
    }

    if (signal.type === 'RTC_ICE_CANDIDATE' && signal.candidate) {
      const pc = this.ensurePeerConnection(fromUserId);
      if (pc.remoteDescription) {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(signal.candidate));
        } catch {
          // Ignore stale ICE candidate errors during renegotiation
        }
      } else {
        const queued = this.pendingCandidates.get(fromUserId) ?? [];
        queued.push(signal.candidate);
        this.pendingCandidates.set(fromUserId, queued);
      }
    }
  }

  closePeer(userId: string): void {
    const pc = this.peers.get(userId);
    if (pc) {
      this.peers.delete(userId);
      try {
        pc.close();
      } catch {
        // Ignore close error
      }
    }
    this.pendingCandidates.delete(userId);
    this.politeRollbacks.delete(userId);
    this.callbacks.onPeerRemoved(userId);
  }

  closeAll(): void {
    for (const userId of Array.from(this.peers.keys())) {
      this.closePeer(userId);
    }
    this.localStream = null;
  }

  private async initiateOfferToPeer(remoteUserId: string, iceRestart = false): Promise<void> {
    const pc = this.ensurePeerConnection(remoteUserId);
    const offer = await pc.createOffer(iceRestart ? { iceRestart: true } : undefined);
    await pc.setLocalDescription(offer);
    this.callbacks.sendSignal({
      type: 'RTC_OFFER',
      targetUserId: remoteUserId,
      sdp: pc.localDescription ?? offer,
    });
  }

  private ensurePeerConnection(remoteUserId: string): RTCPeerConnection {
    const existing = this.peers.get(remoteUserId);
    if (existing) return existing;

    const pc = new RTCPeerConnection({
      iceServers:
        this.callbacks.iceServers.length > 0
          ? this.callbacks.iceServers
          : [{ urls: 'stun:stun.l.google.com:19302' }],
    });

    if (this.localStream) {
      for (const track of this.localStream.getTracks()) {
        pc.addTrack(track, this.localStream);
      }
    }

    const remoteStream = new MediaStream();
    pc.ontrack = (event) => {
      const streams = event.streams;
      if (streams && streams[0]) {
        this.callbacks.onRemoteStream(remoteUserId, streams[0]);
      } else {
        remoteStream.addTrack(event.track);
        this.callbacks.onRemoteStream(remoteUserId, remoteStream);
      }
    };

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        this.callbacks.sendSignal({
          type: 'RTC_ICE_CANDIDATE',
          targetUserId: remoteUserId,
          candidate: event.candidate.toJSON(),
        });
      }
    };

    pc.onconnectionstatechange = () => {
      const state = pc.connectionState || pc.iceConnectionState || 'connecting';
      this.callbacks.onPeerConnectionStateChange(remoteUserId, state);
      if (state === 'failed' || state === 'disconnected') {
        const shouldInitiateRestart = this.callbacks.currentUserId.localeCompare(remoteUserId) < 0;
        if (shouldInitiateRestart && pc.signalingState === 'stable') {
          void this.initiateOfferToPeer(remoteUserId, true).catch(() => undefined);
        }
      }
    };

    pc.oniceconnectionstatechange = () => {
      if (!pc.connectionState) {
        this.callbacks.onPeerConnectionStateChange(remoteUserId, pc.iceConnectionState);
      }
    };

    this.peers.set(remoteUserId, pc);
    return pc;
  }

  private async flushPendingCandidates(remoteUserId: string, pc: RTCPeerConnection): Promise<void> {
    const queued = this.pendingCandidates.get(remoteUserId);
    if (!queued || queued.length === 0) return;
    this.pendingCandidates.delete(remoteUserId);
    for (const candidate of queued) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch {
        // Ignore invalid candidate
      }
    }
  }
}
