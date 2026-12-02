import { AlertTriangle, CheckCircle2, ChevronDown, Terminal, Trash2 } from 'lucide-react';
import type { EditorProblem } from '../../lib/codeUtils';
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
}: IdeBottomPanelProps) {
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
            className={`rounded px-2.5 py-1 text-[11px] font-medium transition-colors ${
              activeTab === 'output'
                ? 'bg-panel text-content-primary'
                : 'text-content-secondary hover:text-content-primary'
            }`}
          >
            Output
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
            <Badge variant={problems.length > 0 ? 'warning' : 'default'} className="px-1.5 py-0 text-[10px]">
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
            <button
              type="button"
              onClick={onClearOutput}
              title="Clear output"
              className="rounded p-1 text-content-muted hover:bg-panel hover:text-content-primary"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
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
          <div className="space-y-1">
            {outputLines.length === 0 ? (
              <p className="text-content-muted">
                Click Run in the top toolbar to validate the active file (Judge0 sandboxed execution activates in Phase 7).
              </p>
            ) : (
              outputLines.map((line, idx) => (
                <div key={idx} className="whitespace-pre-wrap text-content-secondary">
                  {line}
                </div>
              ))
            )}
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
