import { useState } from 'react';
import { Briefcase, X } from 'lucide-react';
import { createInterview, extractApiError } from '../../lib/api';
import type { InterviewDetail } from '../../types/api';
import { Button } from '../ui/Button';

interface CreateInterviewModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: (detail: InterviewDetail) => void;
}

export function CreateInterviewModal({ open, onClose, onCreated }: CreateInterviewModalProps) {
  const [title, setTitle] = useState('Full-Stack Technical Screen');
  const [problemTitle, setProblemTitle] = useState('Two Sum & Edge Cases');
  const [problemDescription, setProblemDescription] = useState(
    'Given an array of integers nums and an integer target, return indices of the two numbers such that they add up to target.\n\nConstraints:\n- Assume each input has exactly one solution.\n- Aim for O(n) time complexity.',
  );
  const [defaultLanguage, setDefaultLanguage] = useState('java');
  const [durationMinutes, setDurationMinutes] = useState(45);
  const [invitedEmail, setInvitedEmail] = useState('');
  const [starterCode, setStarterCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !problemTitle.trim() || !problemDescription.trim()) {
      setError('Session title, problem title, and problem description are required.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const detail = await createInterview({
        title: title.trim(),
        problemTitle: problemTitle.trim(),
        problemDescription: problemDescription.trim(),
        defaultLanguage,
        durationMinutes,
        invitedEmail: invitedEmail.trim() || undefined,
        starterCode: starterCode.trim() ? starterCode : undefined,
      });
      onCreated(detail);
      onClose();
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Create Technical Interview Room"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-xl rounded-xl border border-slate-800 bg-slate-900 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Briefcase className="h-4 w-4 text-indigo-400" />
            <h2 className="text-sm font-semibold text-slate-100">
              Create Technical Interview Room
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close create interview modal"
            className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5 p-5 text-xs">
          {error && (
            <div role="alert" className="rounded-md border border-rose-500/40 bg-rose-950/50 px-3 py-2 text-rose-200">
              {error}
            </div>
          )}

          <div>
            <label htmlFor="interview-title" className="mb-1 block font-medium text-slate-300">
              Session Title
            </label>
            <input
              id="interview-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="interview-language" className="mb-1 block font-medium text-slate-300">
                Primary Language
              </label>
              <select
                id="interview-language"
                value={defaultLanguage}
                onChange={(e) => setDefaultLanguage(e.target.value)}
                className="w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100 focus:border-indigo-500 focus:outline-none"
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
              <label htmlFor="interview-duration" className="mb-1 block font-medium text-slate-300">
                Duration (minutes)
              </label>
              <input
                id="interview-duration"
                type="number"
                min={5}
                max={240}
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(Number(e.target.value) || 45)}
                className="w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100 focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="interview-email" className="mb-1 block font-medium text-slate-300">
                Candidate Email (Optional)
              </label>
              <input
                id="interview-email"
                type="email"
                value={invitedEmail}
                onChange={(e) => setInvitedEmail(e.target.value)}
                placeholder="Open invite if blank"
                className="w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="interview-problem-title" className="mb-1 block font-medium text-slate-300">
              Problem Title
            </label>
            <input
              id="interview-problem-title"
              type="text"
              value={problemTitle}
              onChange={(e) => setProblemTitle(e.target.value)}
              className="w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="interview-problem-desc" className="mb-1 block font-medium text-slate-300">
              Problem Statement
            </label>
            <textarea
              id="interview-problem-desc"
              rows={4}
              value={problemDescription}
              onChange={(e) => setProblemDescription(e.target.value)}
              className="w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-slate-100 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="interview-starter" className="mb-1 block font-medium text-slate-300">
              Custom Starter Code (Optional)
            </label>
            <textarea
              id="interview-starter"
              rows={2}
              value={starterCode}
              onChange={(e) => setStarterCode(e.target.value)}
              placeholder="Leave blank for language default template"
              className="w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" size="sm" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" size="sm" loading={submitting}>
              Launch Interview Room
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
