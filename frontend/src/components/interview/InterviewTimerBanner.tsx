import { Clock, Pause, Play, PlusCircle, RotateCcw } from 'lucide-react';
import type { TimerStatus } from '../../types/api';

interface InterviewTimerBannerProps {
  timerStatus: TimerStatus;
  remainingSeconds: number;
  durationSeconds: number;
  isInterviewer: boolean;
  isCompleted: boolean;
  busy: boolean;
  onTimerAction: (action: 'START' | 'PAUSE' | 'RESET' | 'ADD_TIME', extraMinutes?: number) => void;
}

export function formatCountdown(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = clamped % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function InterviewTimerBanner({
  timerStatus,
  remainingSeconds,
  durationSeconds,
  isInterviewer,
  isCompleted,
  busy,
  onTimerAction,
}: InterviewTimerBannerProps) {
  const lowTime = timerStatus === 'RUNNING' && remainingSeconds <= 300;
  const badgeClass =
    timerStatus === 'RUNNING'
      ? lowTime
        ? 'border-status-error/50 bg-status-error/15 text-status-error'
        : 'border-status-success/40 bg-status-success/15 text-status-success'
      : timerStatus === 'PAUSED'
        ? 'border-status-warning/40 bg-status-warning/15 text-status-warning'
        : 'border-border-subtle bg-panel text-content-primary';

  return (
    <div className="flex items-center gap-2">
      <div
        aria-label="Interview countdown timer"
        className={`flex items-center gap-2 rounded-md border px-2.5 py-1 font-mono text-xs font-semibold ${badgeClass}`}
      >
        <Clock className="h-3.5 w-3.5" />
        <span>{formatCountdown(remainingSeconds)}</span>
        <span className="text-[10px] font-normal uppercase opacity-75">
          / {Math.round(durationSeconds / 60)}m &bull; {timerStatus}
        </span>
      </div>

      {isInterviewer && !isCompleted && (
        <div className="flex items-center gap-1">
          {timerStatus !== 'RUNNING' ? (
            <button
              type="button"
              onClick={() => onTimerAction('START')}
              disabled={busy}
              title="Start Timer"
              className="inline-flex items-center gap-1 rounded bg-status-success px-2 py-1 text-[11px] font-medium text-white hover:opacity-90 disabled:opacity-50"
            >
              <Play className="h-3 w-3" />
              Start
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onTimerAction('PAUSE')}
              disabled={busy}
              title="Pause Timer"
              className="inline-flex items-center gap-1 rounded bg-status-warning px-2 py-1 text-[11px] font-medium text-white hover:opacity-90 disabled:opacity-50"
            >
              <Pause className="h-3 w-3" />
              Pause
            </button>
          )}
          <button
            type="button"
            onClick={() => onTimerAction('ADD_TIME', 5)}
            disabled={busy}
            title="Add 5 minutes"
            className="inline-flex items-center gap-1 rounded border border-border-subtle bg-panel px-2 py-1 text-[11px] text-content-primary hover:bg-surface disabled:opacity-50"
          >
            <PlusCircle className="h-3 w-3" />
            +5m
          </button>
          <button
            type="button"
            onClick={() => onTimerAction('RESET')}
            disabled={busy}
            title="Reset Timer"
            className="inline-flex items-center gap-1 rounded border border-border-subtle bg-panel px-2 py-1 text-[11px] text-content-secondary hover:bg-surface disabled:opacity-50"
          >
            <RotateCcw className="h-3 w-3" />
            Reset
          </button>
        </div>
      )}
    </div>
  );
}
