import { useState } from 'react';
import { Lock, Plus, Trash2 } from 'lucide-react';
import type { InterviewNote } from '../../types/api';

interface InterviewNotesPanelProps {
  notes: InterviewNote[];
  onAddNote: (category: string, content: string) => Promise<void>;
  onDeleteNote: (noteId: string) => Promise<void>;
}

const NOTE_CATEGORIES = [
  'GENERAL',
  'PROBLEM_SOLVING',
  'CODE_QUALITY',
  'COMMUNICATION',
  'COMPLEXITY',
];

export function InterviewNotesPanel({
  notes,
  onAddNote,
  onDeleteNote,
}: InterviewNotesPanelProps) {
  const [category, setCategory] = useState('PROBLEM_SOLVING');
  const [content, setContent] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!content.trim() || saving) return;
    setSaving(true);
    try {
      await onAddNote(category, content.trim());
      setContent('');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex h-full flex-col overflow-hidden bg-surface text-xs">
      <div className="flex items-center justify-between border-b border-border-subtle px-3 py-2.5">
        <div className="flex items-center gap-1.5 text-status-warning">
          <Lock className="h-3.5 w-3.5" />
          <span className="font-semibold uppercase tracking-wider">Private Interviewer Notes</span>
        </div>
        <span className="rounded border border-status-warning/30 bg-status-warning/10 px-1.5 py-0.5 text-[10px] text-status-warning">
          Hidden from Candidate
        </span>
      </div>

      <form onSubmit={handleSubmit} className="space-y-2 border-b border-border-subtle p-3">
        <select
          aria-label="Note category"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="w-full rounded border border-border-subtle bg-canvas px-2.5 py-1.5 text-content-primary focus:border-status-warning focus:outline-none"
        >
          {NOTE_CATEGORIES.map((cat) => (
            <option key={cat} value={cat}>
              {cat.replace('_', ' ')}
            </option>
          ))}
        </select>
        <textarea
          rows={3}
          aria-label="Private interviewer note"
          value={content}
          onChange={(e) => setContent(e.target.value)}
          placeholder="Add private observations, hints given, complexity analysis..."
          className="w-full rounded border border-border-subtle bg-canvas px-2.5 py-1.5 text-content-primary placeholder:text-content-muted focus:border-status-warning focus:outline-none"
        />
        <button
          type="submit"
          disabled={saving || !content.trim()}
          className="flex w-full items-center justify-center gap-1.5 rounded bg-status-warning px-3 py-1.5 font-medium text-white hover:opacity-90 disabled:opacity-50"
        >
          <Plus className="h-3.5 w-3.5" />
          {saving ? 'Saving Note...' : 'Add Private Note'}
        </button>
      </form>

      <div className="flex-1 space-y-2.5 overflow-y-auto p-3">
        {notes.length === 0 ? (
          <div className="rounded border border-dashed border-border-subtle p-4 text-center text-content-muted">
            No private notes yet. Only interviewers can view these notes.
          </div>
        ) : (
          notes.map((note) => (
            <div key={note.id} className="rounded-lg border border-border-subtle bg-panel p-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="rounded border border-status-warning/30 bg-status-warning/10 px-1.5 py-0.5 text-[10px] font-medium text-status-warning">
                  {note.category}
                </span>
                <button
                  type="button"
                  onClick={() => void onDeleteNote(note.id)}
                  title="Delete note"
                  aria-label="Delete note"
                  className="rounded p-1 text-content-muted hover:bg-surface hover:text-status-error"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
              <p className="mt-1.5 whitespace-pre-wrap text-content-primary">{note.content}</p>
              <p className="mt-1 text-[10px] text-content-muted">
                @{note.authorUsername} &bull; {new Date(note.createdAt).toLocaleTimeString()}
              </p>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
