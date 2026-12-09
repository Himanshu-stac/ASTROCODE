import { useEffect, useState } from 'react';
import { BookOpen, Edit3, Save, Users } from 'lucide-react';
import type { InterviewParticipant } from '../../types/api';

interface InterviewProblemPanelProps {
  problemTitle: string;
  problemDescription: string;
  defaultLanguage: string;
  difficulty?: string;
  allowedLanguages?: string[];
  executionTimeoutSeconds?: number;
  memoryLimitMb?: number;
  participants: InterviewParticipant[];
  isInterviewer: boolean;
  isCompleted: boolean;
  onUpdateProblem: (payload: {
    problemTitle: string;
    problemDescription: string;
    defaultLanguage: string;
  }) => Promise<void>;
}

export function InterviewProblemPanel({
  problemTitle,
  problemDescription,
  defaultLanguage,
  difficulty,
  allowedLanguages,
  executionTimeoutSeconds,
  memoryLimitMb,
  participants,
  isInterviewer,
  isCompleted,
  onUpdateProblem,
}: InterviewProblemPanelProps) {
  const [editing, setEditing] = useState(false);
  const [draftTitle, setDraftTitle] = useState(problemTitle);
  const [draftDescription, setDraftDescription] = useState(problemDescription);
  const [draftLanguage, setDraftLanguage] = useState(defaultLanguage);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setDraftTitle(problemTitle);
    setDraftDescription(problemDescription);
    setDraftLanguage(defaultLanguage);
  }, [problemTitle, problemDescription, defaultLanguage]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftTitle.trim() || !draftDescription.trim()) return;
    setSaving(true);
    try {
      await onUpdateProblem({
        problemTitle: draftTitle.trim(),
        problemDescription: draftDescription.trim(),
        defaultLanguage: draftLanguage,
      });
      setEditing(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <aside className="flex h-full flex-col overflow-hidden border-r border-border-subtle bg-surface">
      <div className="flex items-center justify-between border-b border-border-subtle px-3.5 py-2.5">
        <div className="flex items-center gap-2">
          <BookOpen className="h-4 w-4 text-accent-primary" />
          <span className="text-xs font-semibold uppercase tracking-wider text-content-primary">
            Problem Statement
          </span>
        </div>
        {isInterviewer && !isCompleted && !editing && (
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="inline-flex items-center gap-1 rounded border border-border-subtle bg-panel px-2 py-1 text-[11px] text-content-primary hover:bg-canvas"
          >
            <Edit3 className="h-3 w-3" />
            Edit
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-3.5 text-xs">
        {editing ? (
          <form onSubmit={handleSave} className="space-y-3">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-content-muted">Title</label>
              <input
                type="text"
                value={draftTitle}
                onChange={(e) => setDraftTitle(e.target.value)}
                className="w-full rounded border border-border-subtle bg-canvas px-2.5 py-1.5 text-content-primary focus:border-accent-primary focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-content-muted">
                Suggested Language
              </label>
              <select
                value={draftLanguage}
                onChange={(e) => setDraftLanguage(e.target.value)}
                className="w-full rounded border border-border-subtle bg-canvas px-2.5 py-1.5 text-content-primary focus:border-accent-primary focus:outline-none"
              >
                <option value="java">Java</option>
                <option value="python">Python</option>
                <option value="cpp">C++</option>
                <option value="c">C</option>
                <option value="javascript">JavaScript</option>
                <option value="typescript">TypeScript</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-content-muted">
                Description
              </label>
              <textarea
                rows={10}
                value={draftDescription}
                onChange={(e) => setDraftDescription(e.target.value)}
                className="w-full rounded border border-border-subtle bg-canvas px-2.5 py-1.5 font-mono text-xs text-content-primary focus:border-accent-primary focus:outline-none"
              />
            </div>
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1 rounded bg-accent-primary px-3 py-1.5 font-medium text-white hover:bg-accent-primaryHover disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" />
                {saving ? 'Saving...' : 'Save Problem'}
              </button>
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="rounded border border-border-subtle px-2.5 py-1.5 text-content-secondary hover:bg-panel"
              >
                Cancel
              </button>
            </div>
          </form>
        ) : (
          <div className="space-y-3">
            <div>
              <h2 className="text-sm font-semibold text-content-primary">{problemTitle}</h2>
              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                <span className="inline-block rounded border border-border-subtle bg-canvas px-1.5 py-0.5 font-mono text-[10px] uppercase text-accent-primary">
                  {defaultLanguage}
                </span>
                {difficulty && (
                  <span className="inline-block rounded border border-status-warning/40 bg-status-warning/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-status-warning">
                    {difficulty}
                  </span>
                )}
                {(executionTimeoutSeconds || memoryLimitMb) && (
                  <span className="inline-block rounded border border-border-subtle bg-canvas px-1.5 py-0.5 text-[10px] text-content-muted">
                    {executionTimeoutSeconds ?? 5}s / {memoryLimitMb ?? 256}MB
                  </span>
                )}
              </div>
              {allowedLanguages && allowedLanguages.length > 0 && (
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {allowedLanguages.map((lang) => (
                    <span
                      key={lang}
                      className="rounded border border-border-subtle bg-canvas px-1.5 py-0.5 text-[10px] text-content-secondary"
                    >
                      {lang}
                    </span>
                  ))}
                </div>
              )}
            </div>
            <div className="whitespace-pre-wrap leading-relaxed text-content-secondary">
              {problemDescription}
            </div>
          </div>
        )}
      </div>

      <div className="border-t border-border-subtle bg-canvas/50 p-3">
        <div className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-content-muted">
          <Users className="h-3.5 w-3.5 text-accent-secondary" />
          Participants ({participants.length})
        </div>
        <ul className="space-y-1.5">
          {participants.map((p) => (
            <li key={p.userId} className="flex items-center justify-between text-xs">
              <div className="flex min-w-0 items-center gap-1.5">
                <span
                  className={`h-2 w-2 shrink-0 rounded-full ${
                    p.online ? 'bg-status-success' : 'bg-content-muted/50'
                  }`}
                />
                <span className="truncate font-medium text-content-primary">{p.fullName}</span>
              </div>
              <span
                className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${
                  p.role === 'INTERVIEWER'
                    ? 'border-accent-primary/40 bg-accent-primary/15 text-accent-primary'
                    : 'border-accent-secondary/40 bg-accent-secondary/15 text-accent-secondary'
                }`}
              >
                {p.role}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </aside>
  );
}
