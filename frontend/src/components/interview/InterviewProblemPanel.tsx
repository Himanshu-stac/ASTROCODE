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
    <aside className="flex h-full flex-col overflow-hidden border-r border-slate-800 bg-slate-950/70">
      <div className="flex items-center justify-between border-b border-slate-800 px-3.5 py-2.5">
        <div className="flex items-center gap-2">
          <BookOpen className="h-4 w-4 text-indigo-400" />
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-200">
            Problem Statement
          </span>
        </div>
        {isInterviewer && !isCompleted && !editing && (
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[11px] text-slate-200 hover:bg-slate-700"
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
              <label className="mb-1 block text-[11px] font-medium text-slate-400">Title</label>
              <input
                type="text"
                value={draftTitle}
                onChange={(e) => setDraftTitle(e.target.value)}
                className="w-full rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-slate-100 focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-400">
                Suggested Language
              </label>
              <select
                value={draftLanguage}
                onChange={(e) => setDraftLanguage(e.target.value)}
                className="w-full rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-slate-100 focus:border-indigo-500 focus:outline-none"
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
              <label className="mb-1 block text-[11px] font-medium text-slate-400">
                Description
              </label>
              <textarea
                rows={10}
                value={draftDescription}
                onChange={(e) => setDraftDescription(e.target.value)}
                className="w-full rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono text-xs text-slate-100 focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1 rounded bg-indigo-600 px-3 py-1.5 font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" />
                {saving ? 'Saving...' : 'Save Problem'}
              </button>
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="rounded border border-slate-700 px-2.5 py-1.5 text-slate-300 hover:bg-slate-800"
              >
                Cancel
              </button>
            </div>
          </form>
        ) : (
          <div className="space-y-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-100">{problemTitle}</h2>
              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                <span className="inline-block rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] uppercase text-indigo-300">
                  {defaultLanguage}
                </span>
                {difficulty && (
                  <span className="inline-block rounded border border-amber-500/40 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-amber-300">
                    {difficulty}
                  </span>
                )}
                {(executionTimeoutSeconds || memoryLimitMb) && (
                  <span className="inline-block rounded border border-slate-800 bg-slate-900 px-1.5 py-0.5 text-[10px] text-slate-400">
                    {executionTimeoutSeconds ?? 5}s / {memoryLimitMb ?? 256}MB
                  </span>
                )}
              </div>
              {allowedLanguages && allowedLanguages.length > 0 && (
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {allowedLanguages.map((lang) => (
                    <span
                      key={lang}
                      className="rounded border border-slate-800 bg-slate-900/70 px-1.5 py-0.5 text-[10px] text-slate-400"
                    >
                      {lang}
                    </span>
                  ))}
                </div>
              )}
            </div>
            <div className="whitespace-pre-wrap leading-relaxed text-slate-300">
              {problemDescription}
            </div>
          </div>
        )}
      </div>

      <div className="border-t border-slate-800 bg-slate-900/50 p-3">
        <div className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          <Users className="h-3.5 w-3.5 text-cyan-400" />
          Participants ({participants.length})
        </div>
        <ul className="space-y-1.5">
          {participants.map((p) => (
            <li key={p.userId} className="flex items-center justify-between text-xs">
              <div className="flex min-w-0 items-center gap-1.5">
                <span
                  className={`h-2 w-2 shrink-0 rounded-full ${
                    p.online ? 'bg-emerald-400' : 'bg-slate-600'
                  }`}
                />
                <span className="truncate font-medium text-slate-200">{p.fullName}</span>
              </div>
              <span
                className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${
                  p.role === 'INTERVIEWER'
                    ? 'border-indigo-500/40 bg-indigo-500/15 text-indigo-300'
                    : 'border-cyan-500/40 bg-cyan-500/15 text-cyan-300'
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
