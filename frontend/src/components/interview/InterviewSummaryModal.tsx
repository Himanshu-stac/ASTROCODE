import { CheckCircle2, ClipboardList, Lock, X } from 'lucide-react';
import type { InterviewReport } from '../../types/api';
import { formatCountdown } from './InterviewTimerBanner';

interface InterviewSummaryModalProps {
  report: InterviewReport | null;
  onClose: () => void;
}

export function InterviewSummaryModal({ report, onClose }: InterviewSummaryModalProps) {
  if (!report) return null;

  const isInterviewer = report.viewerRole === 'INTERVIEWER';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Interview Session Summary"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
    >
      <div className="flex max-h-[85vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-slate-800 bg-slate-900 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <ClipboardList className="h-4 w-4 text-indigo-400" />
            <div>
              <h2 className="text-sm font-semibold text-slate-100">{report.title} — Summary</h2>
              <p className="text-xs text-slate-400">
                {report.problemTitle} &bull; Status: {report.status} &bull; Time Elapsed:{' '}
                {formatCountdown(report.elapsedSeconds)} / {formatCountdown(report.durationSeconds)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close summary modal"
            className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
          {isInterviewer && (report.recommendation || report.overallScore || report.summaryText) && (
            <div className="rounded-lg border border-indigo-500/30 bg-indigo-950/30 p-3.5">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 font-semibold text-indigo-200">
                  <Lock className="h-3.5 w-3.5" />
                  Interviewer Evaluation (Private)
                </span>
                <div className="flex items-center gap-2">
                  {report.recommendation && (
                    <span className="rounded border border-indigo-400/40 bg-indigo-500/20 px-2 py-0.5 font-semibold text-indigo-200">
                      {report.recommendation}
                    </span>
                  )}
                  {report.overallScore !== null && (
                    <span className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 font-mono text-slate-100">
                      Score: {report.overallScore}/10
                    </span>
                  )}
                </div>
              </div>
              {report.summaryText && (
                <p className="mt-2 whitespace-pre-wrap text-slate-200">{report.summaryText}</p>
              )}
            </div>
          )}

          <div>
            <h3 className="mb-2 font-semibold uppercase tracking-wider text-slate-400">
              Participants ({report.participants.length})
            </h3>
            <div className="flex flex-wrap gap-2">
              {report.participants.map((p) => (
                <span
                  key={p.userId}
                  className="rounded-md border border-slate-800 bg-slate-950 px-2.5 py-1 text-slate-200"
                >
                  {p.fullName} (@{p.username}) &bull; {p.role}
                </span>
              ))}
            </div>
          </div>

          <div>
            <h3 className="mb-2 font-semibold uppercase tracking-wider text-slate-400">
              Candidate Submissions ({report.submissions.length})
            </h3>
            {report.submissions.length === 0 ? (
              <p className="text-slate-500">No formal submissions recorded.</p>
            ) : (
              <div className="space-y-3">
                {report.submissions.map((sub, idx) => (
                  <div
                    key={sub.id}
                    className="rounded-lg border border-slate-800 bg-slate-950/80 p-3"
                  >
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1.5 font-semibold text-emerald-300">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Submission #{report.submissions.length - idx} ({sub.language} &bull;{' '}
                        {sub.fileName})
                      </span>
                      <span className="text-slate-400">
                        @{sub.submittedByUsername} &bull; Elapsed {formatCountdown(sub.elapsedSeconds)}
                      </span>
                    </div>
                    {sub.executionStatus && (
                      <p className="mt-1 text-[11px] text-slate-300">
                        Execution: {sub.executionStatus}
                        {sub.executionTime ? ` (${sub.executionTime}s)` : ''}
                      </p>
                    )}
                    <pre className="mt-2 max-h-48 overflow-auto rounded border border-slate-800 bg-slate-900 p-2 font-mono text-[11px] text-slate-200">
                      {sub.sourceCode}
                    </pre>
                  </div>
                ))}
              </div>
            )}
          </div>

          {isInterviewer && (
            <div>
              <h3 className="mb-2 flex items-center gap-1.5 font-semibold uppercase tracking-wider text-amber-300">
                <Lock className="h-3.5 w-3.5" />
                Private Interviewer Notes ({report.privateNotes.length})
              </h3>
              {report.privateNotes.length === 0 ? (
                <p className="text-slate-500">No private notes captured during this session.</p>
              ) : (
                <div className="space-y-2">
                  {report.privateNotes.map((note) => (
                    <div
                      key={note.id}
                      className="rounded border border-amber-500/20 bg-amber-950/20 p-2.5"
                    >
                      <span className="text-[10px] font-semibold text-amber-300">
                        {note.category}
                      </span>
                      <p className="mt-1 whitespace-pre-wrap text-slate-200">{note.content}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
