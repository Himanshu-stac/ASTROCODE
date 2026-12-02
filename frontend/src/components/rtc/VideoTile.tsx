import { useEffect, useRef } from 'react';
import {
  Mic,
  MicOff,
  MonitorUp,
  Pin,
  PinOff,
  VideoOff,
  Wifi,
} from 'lucide-react';
import type { PeerMediaTile } from '../../types/api';

interface VideoTileProps {
  tile: PeerMediaTile;
  pinned: boolean;
  compact?: boolean;
  onTogglePin: (userId: string) => void;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function stateBadgeColor(state: PeerMediaTile['connectionState']): string {
  switch (state) {
    case 'connected':
      return 'text-status-success';
    case 'connecting':
    case 'reconnecting':
      return 'text-status-warning';
    case 'failed':
      return 'text-status-error';
    default:
      return 'text-content-muted';
  }
}

export function VideoTile({ tile, pinned, compact = false, onTogglePin }: VideoTileProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const displayName = tile.fullName || tile.username;

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    if (el.srcObject !== tile.stream) {
      el.srcObject = tile.stream;
    }
    if (tile.stream) {
      void el.play().catch(() => {
        // Autoplay fallback handled by user interaction / muted self stream
      });
    }
  }, [tile.stream]);

  const hasLiveVideo = Boolean(
    tile.stream &&
      (tile.videoEnabled || tile.screenSharing) &&
      tile.stream.getVideoTracks().some((t) => t.readyState === 'live')
  );

  return (
    <div
      data-testid={`video-tile-${tile.userId}`}
      data-self={tile.isSelf ? 'true' : 'false'}
      className={`group relative flex h-full w-full items-center justify-center overflow-hidden rounded-xl border bg-canvas transition-colors ${
        tile.screenSharing
          ? 'border-accent-cyan/70 shadow-sm shadow-accent-cyan/10'
          : pinned
            ? 'border-accent-primary/70'
            : 'border-border-subtle'
      }`}
    >
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted={tile.isSelf}
        aria-label={`${displayName} video stream`}
        className={`h-full w-full ${
          tile.screenSharing ? 'object-contain bg-black' : 'object-cover'
        } ${tile.isSelf && !tile.screenSharing ? '-scale-x-100' : ''} ${
          hasLiveVideo ? 'opacity-100' : 'opacity-0 pointer-events-none absolute inset-0'
        }`}
      />

      {!hasLiveVideo && (
        <div className="flex flex-col items-center justify-center gap-2 p-4 text-center">
          <div
            className={`flex items-center justify-center rounded-full border border-border-subtle bg-surface font-semibold text-content-primary ${
              compact ? 'h-12 w-12 text-sm' : 'h-16 w-16 text-lg'
            }`}
          >
            {getInitials(displayName)}
          </div>
          <div className="flex items-center gap-1.5 text-xs text-content-muted">
            <VideoOff className="h-3.5 w-3.5" />
            <span>Camera off</span>
          </div>
        </div>
      )}

      {/* Top-left badges: Screen share / WebRTC peer connection */}
      <div className="absolute left-2.5 top-2.5 flex items-center gap-1.5">
        {tile.screenSharing && (
          <span className="inline-flex items-center gap-1 rounded-md bg-accent-cyan/90 px-2 py-0.5 text-[11px] font-medium text-canvas">
            <MonitorUp className="h-3 w-3" />
            Sharing screen
          </span>
        )}
        <span
          title={`WebRTC: ${tile.connectionState}`}
          className="inline-flex items-center gap-1 rounded-md bg-surface/85 px-1.5 py-0.5 text-[10px] font-medium text-content-secondary backdrop-blur"
        >
          <Wifi className={`h-3 w-3 ${stateBadgeColor(tile.connectionState)}`} />
          {!compact && <span className="capitalize">{tile.connectionState}</span>}
        </span>
      </div>

      {/* Top-right pin button */}
      <button
        type="button"
        onClick={() => onTogglePin(tile.userId)}
        aria-label={pinned ? `Unpin ${displayName}` : `Pin ${displayName}`}
        className="absolute right-2.5 top-2.5 rounded-md bg-surface/80 p-1.5 text-content-secondary opacity-0 backdrop-blur transition-opacity hover:text-content-primary group-hover:opacity-100 focus:opacity-100"
      >
        {pinned ? <PinOff className="h-3.5 w-3.5" /> : <Pin className="h-3.5 w-3.5" />}
      </button>

      {/* Bottom nameplate + mic state */}
      <div className="absolute inset-x-2.5 bottom-2.5 flex items-center justify-between gap-2">
        <div className="inline-flex max-w-[80%] items-center gap-1.5 rounded-md bg-surface/85 px-2.5 py-1 text-xs font-medium text-content-primary backdrop-blur">
          <span className="truncate">
            {displayName}
            {tile.isSelf ? ' (You)' : ''}
          </span>
        </div>

        <span
          title={tile.audioEnabled ? 'Microphone on' : 'Microphone muted'}
          className={`inline-flex h-7 w-7 items-center justify-center rounded-md backdrop-blur ${
            tile.audioEnabled
              ? 'bg-surface/85 text-status-success'
              : 'bg-status-error/90 text-white'
          }`}
        >
          {tile.audioEnabled ? (
            <Mic className="h-3.5 w-3.5" />
          ) : (
            <MicOff className="h-3.5 w-3.5" />
          )}
        </span>
      </div>
    </div>
  );
}
