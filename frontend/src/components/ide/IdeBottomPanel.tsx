import { useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Clock,
  Cpu,
  History,
  Loader2,
  Play,
  Terminal,
  Trash2,
} from 'lucide-react';
import type { EditorProblem } from '../../lib/codeUtils';
import type { ExecutionResult } from '../../types/api';
import { Badge } from '../ui/Badge';

export type BottomPanelTab = 'terminal' | 'output' | 'problems';

export interface WorkspaceLogEntry {
  id: string;
  timestamp: string;
  level: 'info' | 'success' | 'error';
  message: string;
}

interface IdeBottomPanelProps {
  activeTab: BottomPanelTab;
  onTabChange: (tab: BottomPanelTab) => void;
  logs: WorkspaceLogEntry[];
  outputLines: string[];
  problems: EditorProblem[];
  onClearLogs: () => void;
  onClearOutput: () => void;
  onSelectProblem: (problem: EditorProblem) => void;
  onCollapse: () => void;
  // OnlineCompiler.io Execution props
  stdin?: string;
  onStdinChange?: (next: string) => void;
  executing?: boolean;
  executionResult?: ExecutionResult | null;
  executionError?: string | null;
  executionHistory?: ExecutionResult[];
  onSelectHistoryItem?: (item: ExecutionResult) => void;
  onRunCode?: () => void;
}

function statusBadgeVariant(result: ExecutionResult): 'success' | 'warning' | 'error' | 'default' {
  if (result.timedOut || result.statusId === 5) return 'warning';
  if (result.statusId === 3 || result.status.toLowerCase() === 'accepted') return 'success';
  if (result.statusId && result.statusId >= 6) return 'error';
  return 'default';
}

export function IdeBottomPanel({
  activeTab,
  onTabChange,
  logs,
  outputLines,
  problems,
  onClearLogs,
  onClearOutput,
  onSelectProblem,
  onCollapse,
  stdin = '',
  onStdinChange,
  executing = false,
  executionResult = null,
  executionError = null,
  executionHistory = [],
  onSelectHistoryItem,
  onRunCode,
}: IdeBottomPanelProps) {
  const [showHistory, setShowHistory] = useState(false);

  return (
    <section
      aria-label="IDE Bottom Panel"
      className="flex h-full flex-col border-t border-border-subtle bg-surface"
    >
      <div className="flex items-center justify-between border-b border-border-subtle bg-canvas px-3 py-1">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onTabChange('terminal')}
            className={`rounded px-2.5 py-1 text-[11px] font-medium transition-colors ${
              activeTab === 'terminal'
                ? 'bg-panel text-content-primary'
                : 'text-content-secondary hover:text-content-primary'
            }`}
          >
            Terminal
          </button>
          <button
            type="button"
            onClick={() => onTabChange('output')}
            className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-[11px] font-medium transition-colors ${
              activeTab === 'output'
                ? 'bg-panel text-content-primary'
                : 'text-content-secondary hover:text-content-primary'
            }`}
          >
            <span>Output</span>
            {executing && <Loader2 className="h-3 w-3 animate-spin text-accent-primary" />}
          </button>
          <button
            type="button"
            onClick={() => onTabChange('problems')}
            className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-[11px] font-medium transition-colors ${
              activeTab === 'problems'
                ? 'bg-panel text-content-primary'
                : 'text-content-secondary hover:text-content-primary'
            }`}
          >
            <span>Problems</span>
            <Badge
              variant={problems.length > 0 ? 'warning' : 'default'}
              className="px-1.5 py-0 text-[10px]"
            >
              {problems.length}
            </Badge>
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          {activeTab === 'terminal' && (
            <button
              type="button"
              onClick={onClearLogs}
              title="Clear terminal logs"
              className="rounded p-1 text-content-muted hover:bg-panel hover:text-content-primary"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
          {activeTab === 'output' && (
            <>
              <button
                type="button"
                onClick={() => setShowHistory((prev) => !prev)}
                className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] transition-colors ${
                  showHistory
                    ? 'bg-accent-primary/15 text-accent-primary'
                    : 'text-content-muted hover:bg-panel hover:text-content-primary'
                }`}
                title="Toggle execution history"
              >
                <History className="h-3 w-3" />
                <span>History ({executionHistory.length})</span>
              </button>
              <button
                type="button"
                onClick={onClearOutput}
                title="Clear output"
                aria-label="Clear output"
                className="rounded p-1 text-content-muted hover:bg-panel hover:text-content-primary"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </>
          )}
          <button
            type="button"
            onClick={onCollapse}
            title="Collapse bottom panel"
            aria-label="Collapse bottom panel"
            className="rounded p-1 text-content-muted hover:bg-panel hover:text-content-primary"
          >
            <ChevronDown className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-3 font-mono text-[11px]">
        {activeTab === 'terminal' && (
          <div className="space-y-1">
            <div className="mb-2 flex items-center gap-2 text-content-muted">
              <Terminal className="h-3.5 w-3.5 text-accent-secondary" />
              <span>
                Shortcuts: Ctrl+S (Save) · Ctrl+F (Find) · Ctrl+H (Replace) · Shift+Alt+F (Format) · Ctrl+B (Sidebar) · Ctrl+` (Panel)
              </span>
            </div>
            {logs.length === 0 ? (
              <p className="text-content-muted">Workspace console ready.</p>
            ) : (
              logs.map((entry) => (
                <div key={entry.id} className="flex items-start gap-2">
                  <span className="shrink-0 text-content-muted">[{entry.timestamp}]</span>
                  <span
                    className={
                      entry.level === 'error'
                        ? 'text-status-error'
                        : entry.level === 'success'
                          ? 'text-status-success'
                          : 'text-content-secondary'
                    }
                  >
                    {entry.message}
                  </span>
                </div>
              ))
            )}
          </div>
        )}

        {activeTab === 'output' && (
          <div className="grid h-full gap-3 md:grid-cols-12">
            {/* Execution Results & History */}
            <div className="space-y-2.5 md:col-span-8">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[10px] uppercase tracking-wider text-content-muted">
                    ASTROCODE Execution Engine (OnlineCompiler.io)
                  </span>
                  {executionResult && (
                    <>
                      <Badge variant={statusBadgeVariant(executionResult)}>
                        {executionResult.status}
                      </Badge>
                      <Badge variant="default" className="uppercase">
                        {executionResult.language}
                      </Badge>
                      {executionResult.executionTime && (
                        <span className="inline-flex items-center gap-1 text-content-secondary">
                          <Clock className="h-3 w-3 text-accent-secondary" />
                          {executionResult.executionTime}s
                        </span>
                      )}
                      {executionResult.memoryUsageKb !== null && (
                        <span className="inline-flex items-center gap-1 text-content-secondary">
                          <Cpu className="h-3 w-3 text-accent-primary" />
                          {executionResult.memoryUsageKb} KB
                        </span>
                      )}
                    </>
                  )}
                </div>

                {onRunCode && (
                  <button
                    type="button"
                    disabled={executing}
                    onClick={onRunCode}
                    className="inline-flex items-center gap-1 rounded border border-border-subtle bg-canvas px-2 py-0.5 text-[11px] text-content-primary hover:border-accent-primary disabled:opacity-50"
                  >
                    {executing ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Play className="h-3 w-3 text-accent-primary" />
                    )}
                    {executing ? 'Running...' : 'Re-run'}
                  </button>
                )}
              </div>

              {executing && (
                <div className="flex items-center gap-2 rounded border border-accent-primary/30 bg-accent-primary/10 px-3 py-2 text-accent-primary">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Submitting code to OnlineCompiler.io and awaiting output...</span>
                </div>
              )}

              {executionError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded border border-status-error/40 bg-status-error/10 px-3 py-2 text-status-error"
                >
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{executionError}</span>
                </div>
              )}

              {executionResult?.timedOut && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded border border-status-warning/40 bg-status-warning/10 px-3 py-2 text-status-warning"
                >
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>
                    Execution timed out (infinite loop or time limit exceeded in sandbox).
                  </span>
                </div>
              )}

              {executionResult && (
                <div className="space-y-2">
                  {executionResult.compileOutput && (
                    <div className="rounded border border-status-error/35 bg-canvas p-2.5">
                      <p className="mb-1 text-[10px] font-semibold uppercase text-status-error">
                        Compilation Error
                      </p>
                      <pre className="whitespace-pre-wrap break-words text-status-error">
                        {executionResult.compileOutput}
                      </pre>
                    </div>
                  )}

                  {executionResult.stderr && (
                    <div className="rounded border border-status-warning/35 bg-canvas p-2.5">
                      <p className="mb-1 text-[10px] font-semibold uppercase text-status-warning">
                        Standard Error (stderr)
                      </p>
                      <pre className="whitespace-pre-wrap break-words text-status-warning">
                        {executionResult.stderr}
                      </pre>
                    </div>
                  )}

                  <div className="rounded border border-border-subtle bg-canvas p-2.5">
                    <p className="mb-1 text-[10px] font-semibold uppercase text-content-muted">
                      Standard Output (stdout)
                    </p>
                    <pre className="whitespace-pre-wrap break-words text-content-primary">
                      {executionResult.stdout && executionResult.stdout.length > 0
                        ? executionResult.stdout
                        : '(no output)'}
                    </pre>
                  </div>
                </div>
              )}

              {!executing && !executionResult && !executionError && outputLines.length > 0 && (
                <div className="space-y-1">
                  {outputLines.map((line, idx) => (
                    <div key={idx} className="whitespace-pre-wrap text-content-secondary">
                      {line}
                    </div>
                  ))}
                </div>
              )}

              {!executing && !executionResult && !executionError && outputLines.length === 0 && (
                <p className="text-content-muted">
                  Click Run to execute Java, Python, C, or C++ via OnlineCompiler.io with optional custom input.
                </p>
              )}

              {showHistory && (
                <div className="space-y-1.5 border-t border-border-subtle pt-2">
                  <p className="text-[10px] font-semibold uppercase text-content-muted">
                    Recent Executions
                  </p>
                  {executionHistory.length === 0 ? (
                    <p className="text-content-muted">No recorded runs yet.</p>
                  ) : (
                    executionHistory.slice(0, 8).map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => onSelectHistoryItem?.(item)}
                        className="flex w-full items-center justify-between gap-2 rounded border border-border-subtle bg-canvas px-2.5 py-1.5 text-left hover:border-border-strong"
                      >
                        <div className="flex items-center gap-2">
                          <Badge variant={statusBadgeVariant(item)} className="text-[10px]">
                            {item.status}
                          </Badge>
                          <span className="uppercase text-content-primary">{item.language}</span>
                        </div>
                        <div className="flex items-center gap-3 text-[10px] text-content-muted">
                          {item.executionTime && <span>{item.executionTime}s</span>}
                          {item.memoryUsageKb !== null && <span>{item.memoryUsageKb} KB</span>}
                          <span>{new Date(item.createdAt).toLocaleTimeString()}</span>
                        </div>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>

            {/* Custom Input (stdin) */}
            <div className="flex flex-col space-y-1.5 md:col-span-4">
              <label
                htmlFor="execution-stdin"
                className="text-[10px] font-semibold uppercase tracking-wider text-content-muted"
              >
                Custom Input (stdin)
              </label>
              <textarea
                id="execution-stdin"
                aria-label="Custom Input (stdin)"
                rows={4}
                value={stdin}
                onChange={(e) => onStdinChange?.(e.target.value)}
                placeholder="Enter stdin lines passed to your program..."
                className="flex-1 resize-none rounded border border-border-subtle bg-canvas p-2 text-xs text-content-primary placeholder:text-content-muted focus:border-accent-primary focus:outline-none"
              />
            </div>
          </div>
        )}

        {activeTab === 'problems' && (
          <div className="space-y-1.5">
            {problems.length === 0 ? (
              <div className="flex items-center gap-2 text-status-success">
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>No syntax or bracket balance problems detected across project files.</span>
              </div>
            ) : (
              problems.map((prob) => (
                <button
                  key={prob.id}
                  type="button"
                  onClick={() => onSelectProblem(prob)}
                  className="flex w-full items-center justify-between gap-3 rounded border border-border-subtle bg-canvas px-2.5 py-1.5 text-left hover:border-border-strong"
                >
                  <span className="flex items-center gap-2 text-content-primary">
                    <AlertTriangle
                      className={`h-3.5 w-3.5 shrink-0 ${
                        prob.severity === 'error' ? 'text-status-error' : 'text-status-warning'
                      }`}
                    />
                    <span>{prob.message}</span>
                  </span>
                  <span className="shrink-0 text-content-muted">
                    {prob.fileName} ({prob.line}:{prob.column})
                  </span>
                </button>
              ))
            )}
          </div>
        )}
      </div>
    </section>
  );
}
