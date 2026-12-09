import { CheckCircle2, ClipboardList, Download, Lock, Printer, X } from 'lucide-react';
import type { EvaluationRubric, InterviewReport } from '../../types/api';
import { formatCountdown } from './InterviewTimerBanner';

interface InterviewSummaryModalProps {
  report: InterviewReport | null;
  onClose: () => void;
}

type RubricScoreKey =
  | 'problemSolvingScore'
  | 'codeCorrectnessScore'
  | 'codeQualityScore'
  | 'complexityScore'
  | 'communicationScore'
  | 'testingDebuggingScore'
  | 'technicalUnderstandingScore';

const RUBRIC_LABELS: Array<{ key: RubricScoreKey; label: string }> = [
  { key: 'problemSolvingScore', label: 'Problem Solving' },
  { key: 'codeCorrectnessScore', label: 'Code Correctness' },
  { key: 'codeQualityScore', label: 'Code Quality' },
  { key: 'complexityScore', label: 'Complexity' },
  { key: 'communicationScore', label: 'Communication' },
  { key: 'testingDebuggingScore', label: 'Testing & Debugging' },
  { key: 'technicalUnderstandingScore', label: 'Technical Understanding' },
];

function getRubricValue(evalObj: EvaluationRubric, key: RubricScoreKey): number | null {
  return evalObj[key];
}

function buildMarkdownReport(report: InterviewReport): string {
  const lines: string[] = [
    `# ASTROCODE Interview Report: ${report.title}`,
    `- Problem: ${report.problemTitle}${report.difficulty ? ` (${report.difficulty})` : ''}`,
    `- Status: ${report.status}`,
    `- Elapsed: ${formatCountdown(report.elapsedSeconds)} / ${formatCountdown(report.durationSeconds)}`,
    '',
    '## Participants',
    ...report.participants.map((p) => `- ${p.fullName} (@${p.username}) — ${p.role}`),
  ];
  if (
    report.viewerRole === 'INTERVIEWER' &&
    (report.recommendation || report.overallScore || report.evaluation)
  ) {
    lines.push('', '## Interviewer Evaluation (Private)');
    if (report.recommendation) lines.push(`- Recommendation: ${report.recommendation}`);
    if (report.overallScore !== null && report.overallScore !== undefined) {
      lines.push(`- Overall Score: ${report.overallScore}/10`);
    }
    if (report.evaluation) {
      lines.push('### Rubric Breakdown');
      for (const item of RUBRIC_LABELS) {
        const val = getRubricValue(report.evaluation, item.key);
        if (val !== undefined && val !== null) lines.push(`- ${item.label}: ${val}/10`);
      }
    }
    if (report.summaryText) {
      lines.push('', '### Summary Feedback', report.summaryText);
    }
  }
  lines.push('', '## Candidate Submissions');
  report.submissions.forEach((sub, idx) => {
    lines.push(
      `### Submission #${report.submissions.length - idx} (${sub.language} / ${sub.fileName})`,
      `- Verdict: ${sub.executionStatus ?? 'N/A'}${
        sub.totalTests ? ` (${sub.passedTests ?? 0}/${sub.totalTests} passed)` : ''
      }`,
      '```' + sub.language,
      sub.sourceCode,
      '```',
    );
  });
  return lines.join('\n');
}

function triggerDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function InterviewSummaryModal({ report, onClose }: InterviewSummaryModalProps) {
  if (!report) return null;

  const isInterviewer = report.viewerRole === 'INTERVIEWER';
  const safeSlug =
    report.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'interview';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Interview Session Summary"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
    >
      <div className="flex max-h-[85vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-border-subtle bg-surface shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-subtle px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <ClipboardList className="h-4 w-4 text-accent-primary" />
            <div>
              <h2 className="text-sm font-semibold text-content-primary">{report.title} — Summary</h2>
              <p className="text-xs text-content-secondary">
                {report.problemTitle}
                {report.difficulty ? ` (${report.difficulty})` : ''} &bull; Status: {report.status}{' '}
                &bull; Time Elapsed: {formatCountdown(report.elapsedSeconds)} /{' '}
                {formatCountdown(report.durationSeconds)}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 print:hidden">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1 rounded border border-border-subtle bg-panel px-2.5 py-1 text-[11px] text-content-primary hover:bg-canvas"
            >
              <Printer className="h-3.5 w-3.5" /> Print
            </button>
            <button
              type="button"
              onClick={() =>
                triggerDownload(`${safeSlug}-report.md`, buildMarkdownReport(report), 'text/markdown')
              }
              className="inline-flex items-center gap-1 rounded border border-border-subtle bg-panel px-2.5 py-1 text-[11px] text-content-primary hover:bg-canvas"
            >
              <Download className="h-3.5 w-3.5" /> Markdown
            </button>
            <button
              type="button"
              onClick={() =>
                triggerDownload(
                  `${safeSlug}-report.json`,
                  JSON.stringify(report, null, 2),
                  'application/json',
                )
              }
              className="inline-flex items-center gap-1 rounded border border-border-subtle bg-panel px-2.5 py-1 text-[11px] text-content-primary hover:bg-canvas"
            >
              <Download className="h-3.5 w-3.5" /> JSON
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close summary modal"
              className="rounded p-1 text-content-muted hover:bg-panel hover:text-content-primary"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
          {isInterviewer &&
            (report.recommendation ||
              report.overallScore ||
              report.summaryText ||
              report.evaluation) && (
              <div className="rounded-lg border border-accent-primary/30 bg-accent-primary/10 p-3.5">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 font-semibold text-accent-primary">
                    <Lock className="h-3.5 w-3.5" />
                    Interviewer Evaluation (Private)
                  </span>
                  <div className="flex items-center gap-2">
                    {report.recommendation && (
                      <span className="rounded border border-accent-primary/40 bg-accent-primary/15 px-2 py-0.5 font-semibold text-accent-primary">
                        {report.recommendation}
                      </span>
                    )}
                    {report.overallScore !== null && (
                      <span className="rounded border border-border-subtle bg-canvas px-2 py-0.5 font-mono text-content-primary">
                        Score: {report.overallScore}/10
                      </span>
                    )}
                  </div>
                </div>
                {report.evaluation && (
                  <div className="mt-3 grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                    {RUBRIC_LABELS.map((item) => {
                      const val = getRubricValue(report.evaluation!, item.key);
                      if (val === undefined || val === null) return null;
                      return (
                        <div
                          key={item.key}
                          className="rounded border border-accent-primary/20 bg-canvas/80 px-2 py-1"
                        >
                          <div className="text-[10px] text-content-muted">{item.label}</div>
                          <div className="font-mono font-semibold text-accent-primary">{val}/10</div>
                        </div>
                      );
                    })}
                  </div>
                )}
                {report.summaryText && (
                  <p className="mt-2 whitespace-pre-wrap text-content-primary">{report.summaryText}</p>
                )}
              </div>
            )}

          <div>
            <h3 className="mb-2 font-semibold uppercase tracking-wider text-content-muted">
              Participants ({report.participants.length})
            </h3>
            <div className="flex flex-wrap gap-2">
              {report.participants.map((p) => (
                <span
                  key={p.userId}
                  className="rounded-md border border-border-subtle bg-canvas px-2.5 py-1 text-content-primary"
                >
                  {p.fullName} (@{p.username}) &bull; {p.role}
                </span>
              ))}
            </div>
          </div>

          <div>
            <h3 className="mb-2 font-semibold uppercase tracking-wider text-content-muted">
              Candidate Submissions ({report.submissions.length})
            </h3>
            {report.submissions.length === 0 ? (
              <p className="text-content-muted">No formal submissions recorded.</p>
            ) : (
              <div className="space-y-3">
                {report.submissions.map((sub, idx) => (
                  <div
                    key={sub.id}
                    className="rounded-lg border border-border-subtle bg-panel p-3"
                  >
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1.5 font-semibold text-status-success">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Submission #{report.submissions.length - idx} ({sub.language} &bull;{' '}
                        {sub.fileName})
                      </span>
                      <span className="text-content-muted">
                        @{sub.submittedByUsername} &bull; Elapsed {formatCountdown(sub.elapsedSeconds)}
                      </span>
                    </div>
                    {sub.executionStatus && (
                      <p className="mt-1 text-[11px] text-content-secondary">
                        Execution: {sub.executionStatus}
                        {sub.totalTests ? ` (${sub.passedTests ?? 0}/${sub.totalTests} tests)` : ''}
                        {sub.executionTime ? ` • ${sub.executionTime}s` : ''}
                        {sub.memoryUsageKb ? ` • ${sub.memoryUsageKb}KB` : ''}
                      </p>
                    )}
                    <pre className="mt-2 max-h-48 overflow-auto rounded border border-border-subtle bg-canvas p-2 font-mono text-[11px] text-content-primary">
                      {sub.sourceCode}
                    </pre>
                  </div>
                ))}
              </div>
            )}
          </div>

          {isInterviewer && (
            <div>
              <h3 className="mb-2 flex items-center gap-1.5 font-semibold uppercase tracking-wider text-status-warning">
                <Lock className="h-3.5 w-3.5" />
                Private Interviewer Notes ({report.privateNotes.length})
              </h3>
              {report.privateNotes.length === 0 ? (
                <p className="text-content-muted">No private notes captured during this session.</p>
              ) : (
                <div className="space-y-2">
                  {report.privateNotes.map((note) => (
                    <div
                      key={note.id}
                      className="rounded border border-status-warning/25 bg-status-warning/10 p-2.5"
                    >
                      <span className="text-[10px] font-semibold text-status-warning">
                        {note.category}
                      </span>
                      <p className="mt-1 whitespace-pre-wrap text-content-primary">{note.content}</p>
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
