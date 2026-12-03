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
    <div className="flex h-full flex-col overflow-hidden bg-slate-950/50 text-xs">
      <div className="flex items-center justify-between border-b border-slate-800 px-3 py-2.5">
        <div className="flex items-center gap-1.5 text-amber-300">
          <Lock className="h-3.5 w-3.5" />
          <span className="font-semibold uppercase tracking-wider">Private Interviewer Notes</span>
        </div>
        <span className="rounded border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[10px] text-amber-200">
          Hidden from Candidate
        </span>
      </div>

      <form onSubmit={handleSubmit} className="space-y-2 border-b border-slate-800 p-3">
        <select
          aria-label="Note category"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="w-full rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-slate-100 focus:border-amber-500 focus:outline-none"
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
          className="w-full rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-slate-100 placeholder:text-slate-500 focus:border-amber-500 focus:outline-none"
        />
        <button
          type="submit"
          disabled={saving || !content.trim()}
          className="flex w-full items-center justify-center gap-1.5 rounded bg-amber-600 px-3 py-1.5 font-medium text-white hover:bg-amber-500 disabled:opacity-50"
        >
          <Plus className="h-3.5 w-3.5" />
          {saving ? 'Saving Note...' : 'Add Private Note'}
        </button>
      </form>

      <div className="flex-1 space-y-2.5 overflow-y-auto p-3">
        {notes.length === 0 ? (
          <div className="rounded border border-dashed border-slate-800 p-4 text-center text-slate-500">
            No private notes yet. Only interviewers can view these notes.
          </div>
        ) : (
          notes.map((note) => (
            <div key={note.id} className="rounded-lg border border-slate-800 bg-slate-900/70 p-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="rounded border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-medium text-amber-200">
                  {note.category}
                </span>
                <button
                  type="button"
                  onClick={() => void onDeleteNote(note.id)}
                  title="Delete note"
                  aria-label="Delete note"
                  className="rounded p-1 text-slate-500 hover:bg-slate-800 hover:text-rose-400"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
              <p className="mt-1.5 whitespace-pre-wrap text-slate-200">{note.content}</p>
              <p className="mt-1 text-[10px] text-slate-500">
                @{note.authorUsername} &bull; {new Date(note.createdAt).toLocaleTimeString()}
              </p>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
