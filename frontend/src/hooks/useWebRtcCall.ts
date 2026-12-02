import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { extractApiError, fetchCallParticipants, fetchRtcConfig } from '../lib/api';
import {
  describeTransportStrategy,
  MeshWebRtcTransport,
  type RtcSignalMessage,
} from '../lib/rtc/RtcTransport';
import { useRoomStore } from '../store/useRoomStore';
import type {
  CallParticipant,
  PeerMediaTile,
  RtcConfigResponse,
  RtcConnectionState,
} from '../types/api';

interface UseWebRtcCallOptions {
  roomId?: string;
  currentUser: {
    id: string;
    username: string;
    fullName: string;
  } | null;
}

export function useWebRtcCall({ roomId, currentUser }: UseWebRtcCallOptions) {
  const { callParticipants, sendRoomWsFrame, registerRtcListener } = useRoomStore();

  const [inCall, setInCall] = useState(false);
  const [joining, setJoining] = useState(false);
  const [audioEnabled, setAudioEnabled] = useState(true);
  const [videoEnabled, setVideoEnabled] = useState(true);
  const [screenSharing, setScreenSharing] = useState(false);
  const [connectionState, setConnectionState] = useState<RtcConnectionState>('idle');
  const [rtcError, setRtcError] = useState<string | null>(null);
  const [rtcConfig, setRtcConfig] = useState<RtcConfigResponse | null>(null);
  const [localDisplayStream, setLocalDisplayStream] = useState<MediaStream | null>(null);
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});
  const [peerStates, setPeerStates] = useState<Record<string, string>>({});

  const transportRef = useRef<MeshWebRtcTransport | null>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const inCallRef = useRef(false);
  const audioRef = useRef(audioEnabled);
  const videoRef = useRef(videoEnabled);
  const screenRef = useRef(screenSharing);

  inCallRef.current = inCall;
  audioRef.current = audioEnabled;
  videoRef.current = videoEnabled;
  screenRef.current = screenSharing;

  // Fetch ICE/STUN/TURN config + current active call participants cleanly on room entry
  useEffect(() => {
    if (!roomId || !currentUser) return;
    let cancelled = false;
    void fetchRtcConfig(roomId)
      .then((cfg) => {
        if (!cancelled) setRtcConfig(cfg);
      })
      .catch(() => undefined);

    void fetchCallParticipants(roomId)
      .then((list: CallParticipant[]) => {
        if (!cancelled && list.length > 0) {
          useRoomStore.setState({ callParticipants: list });
        }
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [roomId, currentUser]);

  const stopAllMediaTracks = useCallback(() => {
    cameraStreamRef.current?.getTracks().forEach((t) => t.stop());
    cameraStreamRef.current = null;
    screenStreamRef.current?.getTracks().forEach((t) => t.stop());
    screenStreamRef.current = null;
    setLocalDisplayStream(null);
  }, []);

  const leaveCall = useCallback(() => {
    if (inCallRef.current) {
      sendRoomWsFrame({ type: 'CALL_LEAVE' });
    }
    transportRef.current?.closeAll();
    transportRef.current = null;
    stopAllMediaTracks();
    inCallRef.current = false;
    setInCall(false);
    setJoining(false);
    setScreenSharing(false);
    setAudioEnabled(true);
    setVideoEnabled(true);
    setRemoteStreams({});
    setPeerStates({});
    setConnectionState('idle');
    setRtcError(null);
    if (currentUser?.id) {
      useRoomStore.setState((state) => ({
        callParticipants: state.callParticipants.filter((p) => p.userId !== currentUser.id),
      }));
    }
  }, [currentUser?.id, sendRoomWsFrame, stopAllMediaTracks]);

  // Ensure cleanup on unmount or room switch
  useEffect(() => {
    return () => {
      if (inCallRef.current) {
        sendRoomWsFrame({ type: 'CALL_LEAVE' });
      }
      transportRef.current?.closeAll();
      transportRef.current = null;
      stopAllMediaTracks();
    };
  }, [roomId, sendRoomWsFrame, stopAllMediaTracks]);

  // Listen to WebRTC signaling messages routed through Room WebSocket
  useEffect(() => {
    const unsubscribe = registerRtcListener((signal: RtcSignalMessage) => {
      if (!inCallRef.current) return;

      if (signal.type === 'WS_RECONNECTED') {
        setConnectionState('reconnecting');
        sendRoomWsFrame({
          type: 'CALL_JOIN',
          audioEnabled: audioRef.current,
          videoEnabled: videoRef.current,
          screenSharing: screenRef.current,
        });
        return;
      }

      const transport = transportRef.current;
      if (!transport) return;

      void transport.handleSignal(signal).catch(() => undefined);
    });

    return unsubscribe;
  }, [registerRtcListener, sendRoomWsFrame]);

  // Compute aggregated connection status across peers
  useEffect(() => {
    if (!inCall) {
      setConnectionState('idle');
      return;
    }
    const remoteIds = callParticipants
      .map((p) => p.userId)
      .filter((id) => id !== currentUser?.id);
    if (remoteIds.length === 0) {
      setConnectionState('connected');
      return;
    }
    const states = remoteIds.map((id) => peerStates[id] || 'connecting');
    if (states.some((s) => s === 'connected')) {
      setConnectionState('connected');
    } else if (states.some((s) => s === 'failed')) {
      setConnectionState('failed');
    } else if (states.some((s) => s === 'disconnected')) {
      setConnectionState('reconnecting');
    } else {
      setConnectionState('connecting');
    }
  }, [inCall, callParticipants, peerStates, currentUser?.id]);

  const startOrJoinCall = useCallback(async () => {
    if (!roomId || !currentUser || inCallRef.current || joining) return;
    setJoining(true);
    setRtcError(null);
    setConnectionState('connecting');

    try {
      const cfg = rtcConfig ?? (await fetchRtcConfig(roomId));
      setRtcConfig(cfg);

      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Browser mediaDevices API is unavailable in this environment.');
      }

      let stream: MediaStream;
      let camEnabled = true;
      let micEnabled = true;

      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
      } catch {
        // Fallback to audio-only if camera device is busy or denied
        try {
          stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
          camEnabled = false;
        } catch (audioErr) {
          throw new Error(
            audioErr instanceof Error
              ? `Microphone/Camera permission denied: ${audioErr.message}`
              : 'Microphone and camera permissions are required to join the call.',
          );
        }
      }

      cameraStreamRef.current = stream;
      setLocalDisplayStream(stream);
      setAudioEnabled(micEnabled);
      setVideoEnabled(camEnabled);
      setScreenSharing(false);

      const iceServers: RTCIceServer[] = cfg.iceServers.map((s) => ({
        urls: s.urls,
        ...(s.username ? { username: s.username } : {}),
        ...(s.credential ? { credential: s.credential } : {}),
      }));

      const transport = new MeshWebRtcTransport({
        currentUserId: currentUser.id,
        iceServers,
        sendSignal: sendRoomWsFrame,
        onRemoteStream: (peerId, rStream) => {
          setRemoteStreams((prev) => ({ ...prev, [peerId]: rStream }));
        },
        onPeerRemoved: (peerId) => {
          setRemoteStreams((prev) => {
            const next = { ...prev };
            delete next[peerId];
            return next;
          });
          setPeerStates((prev) => {
            const next = { ...prev };
            delete next[peerId];
            return next;
          });
        },
        onPeerConnectionStateChange: (peerId, nextState) => {
          setPeerStates((prev) => ({ ...prev, [peerId]: nextState }));
        },
      });

      transportRef.current = transport;
      await transport.join(stream, useRoomStore.getState().callParticipants);

      setInCall(true);
      inCallRef.current = true;

      const sent = sendRoomWsFrame({
        type: 'CALL_JOIN',
        audioEnabled: micEnabled,
        videoEnabled: camEnabled,
        screenSharing: false,
      });
      if (!sent) {
        setRtcError('Signaling WebSocket is disconnected; reconnecting...');
      }
    } catch (err) {
      stopAllMediaTracks();
      transportRef.current?.closeAll();
      transportRef.current = null;
      setConnectionState('failed');
      setRtcError(err instanceof Error ? err.message : extractApiError(err).message);
    } finally {
      setJoining(false);
    }
  }, [currentUser, joining, roomId, rtcConfig, sendRoomWsFrame, stopAllMediaTracks]);

  const toggleAudio = useCallback(() => {
    const stream = cameraStreamRef.current;
    if (!stream) return;
    const next = !audioRef.current;
    stream.getAudioTracks().forEach((track) => {
      track.enabled = next;
    });
    setAudioEnabled(next);
    sendRoomWsFrame({
      type: 'CALL_MEDIA_STATE',
      audioEnabled: next,
      videoEnabled: videoRef.current,
      screenSharing: screenRef.current,
    });
  }, [sendRoomWsFrame]);

  const toggleVideo = useCallback(() => {
    const stream = cameraStreamRef.current;
    if (!stream) return;
    const videoTracks = stream.getVideoTracks();
    if (videoTracks.length === 0) {
      setRtcError('No local camera track available.');
      return;
    }
    const next = !videoRef.current;
    videoTracks.forEach((track) => {
      track.enabled = next;
    });
    setVideoEnabled(next);
    sendRoomWsFrame({
      type: 'CALL_MEDIA_STATE',
      audioEnabled: audioRef.current,
      videoEnabled: next,
      screenSharing: screenRef.current,
    });
  }, [sendRoomWsFrame]);

  const stopScreenShare = useCallback(async () => {
    if (!screenRef.current) return;
    screenStreamRef.current?.getTracks().forEach((t) => t.stop());
    screenStreamRef.current = null;
    setScreenSharing(false);

    const camStream = cameraStreamRef.current;
    const camTrack = camStream?.getVideoTracks()[0] ?? null;
    await transportRef.current?.replaceVideoTrack(camTrack);
    setLocalDisplayStream(camStream);

    sendRoomWsFrame({
      type: 'CALL_MEDIA_STATE',
      audioEnabled: audioRef.current,
      videoEnabled: Boolean(camTrack && camTrack.enabled),
      screenSharing: false,
    });
  }, [sendRoomWsFrame]);

  const toggleScreenShare = useCallback(async () => {
    if (screenRef.current) {
      await stopScreenShare();
      return;
    }
    if (!navigator.mediaDevices?.getDisplayMedia) {
      setRtcError('Screen sharing is not supported in this browser.');
      return;
    }
    try {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: false,
      });
      const screenTrack = displayStream.getVideoTracks()[0];
      if (!screenTrack) {
        displayStream.getTracks().forEach((t) => t.stop());
        return;
      }

      screenStreamRef.current = displayStream;
      setScreenSharing(true);
      setLocalDisplayStream(displayStream);
      await transportRef.current?.replaceVideoTrack(screenTrack);

      screenTrack.onended = () => {
        void stopScreenShare();
      };

      sendRoomWsFrame({
        type: 'CALL_MEDIA_STATE',
        audioEnabled: audioRef.current,
        videoEnabled: videoRef.current,
        screenSharing: true,
      });
    } catch (err) {
      if (err instanceof Error && err.name !== 'AbortError' && err.name !== 'NotAllowedError') {
        setRtcError(err.message);
      }
    }
  }, [sendRoomWsFrame, stopScreenShare]);

  const tiles: PeerMediaTile[] = useMemo(() => {
    if (!inCall || !currentUser) return [];

    const result: PeerMediaTile[] = [
      {
        userId: currentUser.id,
        username: currentUser.username,
        fullName: currentUser.fullName,
        isSelf: true,
        audioEnabled,
        videoEnabled,
        screenSharing,
        stream: localDisplayStream,
        connectionState: 'connected',
      },
    ];

    for (const peer of callParticipants) {
      if (peer.userId === currentUser.id) continue;
      result.push({
        userId: peer.userId,
        username: peer.username,
        fullName: peer.fullName,
        isSelf: false,
        audioEnabled: peer.audioEnabled,
        videoEnabled: peer.videoEnabled,
        screenSharing: peer.screenSharing,
        stream: remoteStreams[peer.userId] ?? null,
        connectionState: peerStates[peer.userId] ?? 'connecting',
      });
    }
    return result;
  }, [
    inCall,
    currentUser,
    audioEnabled,
    videoEnabled,
    screenSharing,
    localDisplayStream,
    callParticipants,
    remoteStreams,
    peerStates,
  ]);

  const strategy = useMemo(
    () => describeTransportStrategy(rtcConfig, Math.max(callParticipants.length, tiles.length)),
    [rtcConfig, callParticipants.length, tiles.length],
  );

  return {
    inCall,
    joining,
    audioEnabled,
    videoEnabled,
    screenSharing,
    connectionState,
    rtcError,
    setRtcError,
    rtcConfig,
    strategy,
    callParticipants,
    tiles,
    startOrJoinCall,
    leaveCall,
    toggleAudio,
    toggleVideo,
    toggleScreenShare,
  };
}
