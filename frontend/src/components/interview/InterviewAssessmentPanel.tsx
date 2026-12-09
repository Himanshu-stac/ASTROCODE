import { useState } from 'react';
import { CheckCircle2, EyeOff, FlaskConical, Play, Plus, Trash2, XCircle } from 'lucide-react';
import type {
  InterviewTestCase,
  InterviewTestCaseInput,
  InterviewTestSuiteRun,
} from '../../types/api';

interface InterviewAssessmentPanelProps {
  testCases: InterviewTestCase[];
  lastRun: InterviewTestSuiteRun | null;
  running: boolean;
  isInterviewer: boolean;
  isEditable: boolean;
  onRunTests: (publicOnly: boolean) => Promise<void>;
  onAddTestCase: (payload: InterviewTestCaseInput) => Promise<void>;
  onDeleteTestCase: (testCaseId: string) => Promise<void>;
}

function verdictStyle(verdict?: string | null) {
  switch (verdict) {
    case 'Accepted':
      return 'border-status-success/40 bg-status-success/15 text-status-success';
    case 'Compilation Error':
      return 'border-status-warning/40 bg-status-warning/15 text-status-warning';
    case 'Time Limit Exceeded':
    case 'Memory Limit Exceeded':
      return 'border-status-warning/40 bg-status-warning/15 text-status-warning';
    default:
      return 'border-status-error/40 bg-status-error/15 text-status-error';
  }
}

export function InterviewAssessmentPanel({
  testCases,
  lastRun,
  running,
  isInterviewer,
  isEditable,
  onRunTests,
  onAddTestCase,
  onDeleteTestCase,
}: InterviewAssessmentPanelProps) {
  const [showAddForm, setShowAddForm] = useState(false);
  const [title, setTitle] = useState('');
  const [input, setInput] = useState('');
  const [expectedOutput, setExpectedOutput] = useState('');
  const [hidden, setHidden] = useState(false);
  const [savingCase, setSavingCase] = useState(false);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSavingCase(true);
    try {
      await onAddTestCase({
        title: title.trim(),
        input,
        expectedOutput,
        hidden,
      });
      setTitle('');
      setInput('');
      setExpectedOutput('');
      setHidden(false);
      setShowAddForm(false);
    } finally {
      setSavingCase(false);
    }
  };

  return (
    <div className="space-y-3 p-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <FlaskConical className="h-4 w-4 text-accent-secondary" />
          <span className="font-semibold text-content-primary">
            Assessment Test Cases ({testCases.length})
          </span>
          {lastRun && (
            <span
              className={`rounded border px-2 py-0.5 text-[11px] font-semibold ${verdictStyle(lastRun.verdict)}`}
            >
              {lastRun.verdict} &bull; {lastRun.passedTests}/{lastRun.totalTests} passed
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {isEditable && testCases.length > 0 && (
            <>
              <button
                type="button"
                disabled={running}
                onClick={() => void onRunTests(true)}
                className="inline-flex items-center gap-1 rounded border border-accent-secondary/40 bg-accent-secondary/15 px-2.5 py-1 text-[11px] font-medium text-accent-secondary hover:bg-accent-secondary/25 disabled:opacity-50"
              >
                <Play className="h-3 w-3" />
                {running ? 'Running...' : 'Run Public Tests'}
              </button>
              {isInterviewer && testCases.some((t) => t.hidden) && (
                <button
                  type="button"
                  disabled={running}
                  onClick={() => void onRunTests(false)}
                  className="inline-flex items-center gap-1 rounded border border-accent-primary/40 bg-accent-primary/15 px-2.5 py-1 text-[11px] font-medium text-accent-primary hover:bg-accent-primary/25 disabled:opacity-50"
                >
                  <Play className="h-3 w-3" />
                  Run All (incl. Hidden)
                </button>
              )}
            </>
          )}
          {isInterviewer && isEditable && (
            <button
              type="button"
              onClick={() => setShowAddForm((v) => !v)}
              className="inline-flex items-center gap-1 rounded border border-border-subtle bg-panel px-2 py-1 text-[11px] text-content-primary hover:bg-surface"
            >
              <Plus className="h-3 w-3" /> Add Case
            </button>
          )}
        </div>
      </div>

      {isInterviewer && showAddForm && (
        <form
          onSubmit={handleAdd}
          className="space-y-2 rounded-lg border border-border-subtle bg-panel p-3"
        >
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Test case title (e.g. Negative integers)"
              className="flex-1 rounded border border-border-subtle bg-canvas px-2.5 py-1.5 text-content-primary focus:border-accent-primary focus:outline-none"
            />
            <label className="flex items-center gap-1.5 text-content-secondary">
              <input
                type="checkbox"
                checked={hidden}
                onChange={(e) => setHidden(e.target.checked)}
              />
              Hidden case
            </label>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <textarea
              rows={2}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="stdin input"
              className="w-full rounded border border-border-subtle bg-canvas px-2.5 py-1.5 font-mono text-[11px] text-content-primary"
            />
            <textarea
              rows={2}
              value={expectedOutput}
              onChange={(e) => setExpectedOutput(e.target.value)}
              placeholder="Expected stdout"
              className="w-full rounded border border-border-subtle bg-canvas px-2.5 py-1.5 font-mono text-[11px] text-content-primary"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="rounded border border-border-subtle px-2.5 py-1 text-content-secondary hover:bg-surface"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingCase || !title.trim()}
              className="rounded bg-accent-primary px-3 py-1 font-medium text-white hover:bg-accent-primaryHover disabled:opacity-50"
            >
              {savingCase ? 'Adding...' : 'Save Test Case'}
            </button>
          </div>
        </form>
      )}

      {lastRun && lastRun.results.length > 0 && (
        <div className="space-y-1.5">
          {lastRun.compileOutput && (
            <pre className="whitespace-pre-wrap rounded border border-status-warning/40 bg-status-warning/10 p-2 font-mono text-[11px] text-status-warning">
              {lastRun.compileOutput}
            </pre>
          )}
          {lastRun.results.map((res, idx) => (
            <div
              key={`${res.testCaseId}-${idx}`}
              className="rounded border border-border-subtle bg-panel p-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  {res.passed ? (
                    <CheckCircle2 className="h-3.5 w-3.5 text-status-success" />
                  ) : (
                    <XCircle className="h-3.5 w-3.5 text-status-error" />
                  )}
                  <span className="font-medium text-content-primary">{res.title}</span>
                  {res.hidden && (
                    <span className="inline-flex items-center gap-1 rounded border border-status-warning/30 bg-status-warning/10 px-1.5 py-0.5 text-[10px] text-status-warning">
                      <EyeOff className="h-2.5 w-2.5" /> Hidden
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2 text-[11px] text-content-muted">
                  {res.executionTimeMs !== null && <span>{res.executionTimeMs}ms</span>}
                  {res.memoryUsageKb !== null && <span>{res.memoryUsageKb}KB</span>}
                  <span className={`rounded border px-1.5 py-0.5 text-[10px] ${verdictStyle(res.verdict)}`}>
                    {res.verdict}
                  </span>
                </div>
              </div>
              {res.hidden && !isInterviewer ? (
                <p className="mt-1 text-[11px] italic text-content-muted">
                  Hidden test case details are visible only to interviewers.
                </p>
              ) : (
                !res.passed && (
                  <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <div className="rounded border border-border-subtle bg-canvas p-1.5 font-mono text-[11px] text-content-secondary">
                      <div className="mb-0.5 text-[10px] uppercase text-content-muted">Expected</div>
                      <pre className="whitespace-pre-wrap">{res.expectedOutput ?? '(empty)'}</pre>
                    </div>
                    <div className="rounded border border-border-subtle bg-canvas p-1.5 font-mono text-[11px] text-status-error">
                      <div className="mb-0.5 text-[10px] uppercase text-content-muted">Actual / Error</div>
                      <pre className="whitespace-pre-wrap">
                        {res.stderr || res.actualOutput || '(no output)'}
                      </pre>
                    </div>
                  </div>
                )
              )}
            </div>
          ))}
        </div>
      )}

      {testCases.length === 0 ? (
        <p className="text-[11px] text-content-muted">
          No coding test cases configured for this session.
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
          {testCases.map((tc) => (
            <div
              key={tc.id}
              className="rounded border border-border-subtle bg-panel p-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 font-medium text-content-primary">
                  <span>{tc.title}</span>
                  {tc.hidden && (
                    <span className="inline-flex items-center gap-1 rounded border border-status-warning/30 bg-status-warning/10 px-1.5 py-0.5 text-[10px] text-status-warning">
                      <EyeOff className="h-2.5 w-2.5" /> Hidden
                    </span>
                  )}
                </div>
                {isInterviewer && isEditable && (
                  <button
                    type="button"
                    onClick={() => void onDeleteTestCase(tc.id)}
                    aria-label={`Delete ${tc.title}`}
                    className="rounded p-1 text-content-muted hover:bg-surface hover:text-status-error"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                )}
              </div>
              {tc.hidden && !isInterviewer ? (
                <p className="mt-1 text-[11px] italic text-content-muted">
                  Hidden test case (input and expected output protected).
                </p>
              ) : (
                <div className="mt-1.5 space-y-1 font-mono text-[11px] text-content-secondary">
                  {tc.input && (
                    <div className="truncate text-content-muted">
                      stdin: <span className="text-content-primary">{tc.input}</span>
                    </div>
                  )}
                  <div className="truncate text-content-muted">
                    expected: <span className="text-status-success">{tc.expectedOutput}</span>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
