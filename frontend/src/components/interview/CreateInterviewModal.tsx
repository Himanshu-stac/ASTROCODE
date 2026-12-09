import { useState } from 'react';
import { Briefcase, Plus, Trash2, X } from 'lucide-react';
import { createInterview, extractApiError } from '../../lib/api';
import type {
  InterviewDetail,
  InterviewDifficulty,
  InterviewTestCaseInput,
} from '../../types/api';
import { Button } from '../ui/Button';

interface CreateInterviewModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: (detail: InterviewDetail) => void;
}

const ALL_LANGUAGES = [
  { id: 'java', label: 'Java' },
  { id: 'python', label: 'Python' },
  { id: 'cpp', label: 'C++' },
  { id: 'c', label: 'C' },
  { id: 'javascript', label: 'JavaScript' },
  { id: 'typescript', label: 'TypeScript' },
];

export function CreateInterviewModal({ open, onClose, onCreated }: CreateInterviewModalProps) {
  const [title, setTitle] = useState('Full-Stack Technical Screen');
  const [description, setDescription] = useState('');
  const [difficulty, setDifficulty] = useState<InterviewDifficulty>('MEDIUM');
  const [problemTitle, setProblemTitle] = useState('Two Sum & Edge Cases');
  const [problemDescription, setProblemDescription] = useState(
    'Given an array of integers nums and an integer target, return indices of the two numbers such that they add up to target.\n\nConstraints:\n- Assume each input has exactly one solution.\n- Aim for O(n) time complexity.',
  );
  const [defaultLanguage, setDefaultLanguage] = useState('java');
  const [allowedLanguages, setAllowedLanguages] = useState<string[]>([
    'java',
    'python',
    'cpp',
    'c',
    'javascript',
    'typescript',
  ]);
  const [durationMinutes, setDurationMinutes] = useState(45);
  const [invitedEmail, setInvitedEmail] = useState('');
  const [starterCode, setStarterCode] = useState('');
  const [startImmediately, setStartImmediately] = useState(true);
  const [scheduledFor, setScheduledFor] = useState('');
  const [allowCandidateAi, setAllowCandidateAi] = useState(false);
  const [executionTimeoutSeconds, setExecutionTimeoutSeconds] = useState(5);
  const [memoryLimitMb, setMemoryLimitMb] = useState(256);
  const [testCases, setTestCases] = useState<InterviewTestCaseInput[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const toggleAllowedLanguage = (lang: string) => {
    setAllowedLanguages((prev) => {
      if (prev.includes(lang)) {
        if (prev.length === 1 || lang === defaultLanguage) return prev;
        return prev.filter((item) => item !== lang);
      }
      return [...prev, lang];
    });
  };

  const handleDefaultLangChange = (lang: string) => {
    setDefaultLanguage(lang);
    setAllowedLanguages((prev) => (prev.includes(lang) ? prev : [...prev, lang]));
  };

  const addTestCaseRow = (hidden: boolean) => {
    setTestCases((prev) => [
      ...prev,
      {
        title: `${hidden ? 'Hidden' : 'Public'} Case #${prev.length + 1}`,
        input: '',
        expectedOutput: '',
        hidden,
      },
    ]);
  };

  const updateTestCaseRow = (idx: number, patch: Partial<InterviewTestCaseInput>) => {
    setTestCases((prev) => prev.map((tc, i) => (i === idx ? { ...tc, ...patch } : tc)));
  };

  const removeTestCaseRow = (idx: number) => {
    setTestCases((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !problemTitle.trim() || !problemDescription.trim()) {
      setError('Session title, problem title, and problem description are required.');
      return;
    }
    if (!startImmediately && !scheduledFor) {
      setError('Please select a scheduled date/time or choose "Start Immediately".');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const cleanedTests = testCases.filter((tc) => tc.title.trim() && tc.expectedOutput !== undefined);
      const detail = await createInterview({
        title: title.trim(),
        description: description.trim() || undefined,
        difficulty,
        problemTitle: problemTitle.trim(),
        problemDescription: problemDescription.trim(),
        defaultLanguage,
        allowedLanguages,
        durationMinutes,
        invitedEmail: invitedEmail.trim() || undefined,
        starterCode: starterCode.trim() ? starterCode : undefined,
        startImmediately,
        scheduledAt: !startImmediately && scheduledFor ? new Date(scheduledFor).toISOString() : undefined,
        allowCandidateAi,
        executionTimeLimitMs: executionTimeoutSeconds * 1000,
        memoryLimitKb: memoryLimitMb * 1024,
        testCases: cleanedTests.length > 0 ? cleanedTests : undefined,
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-border-subtle bg-surface shadow-2xl">
        <div className="flex items-center justify-between border-b border-border-subtle px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Briefcase className="h-4 w-4 text-accent-primary" />
            <h2 className="text-sm font-semibold text-content-primary">
              Create Technical Interview Room
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close create interview modal"
            className="rounded p-1 text-content-muted hover:bg-panel hover:text-content-primary"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 space-y-3.5 overflow-y-auto p-5 text-xs">
          {error && (
            <div role="alert" className="rounded-md border border-status-error/40 bg-status-error/10 px-3 py-2 text-status-error">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label htmlFor="interview-title" className="mb-1 block font-medium text-content-secondary">
                Session Title
              </label>
              <input
                id="interview-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full rounded-md border border-border-subtle bg-canvas px-3 py-2 text-content-primary focus:border-accent-primary focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="interview-difficulty" className="mb-1 block font-medium text-content-secondary">
                Difficulty
              </label>
              <select
                id="interview-difficulty"
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value as InterviewDifficulty)}
                className="w-full rounded-md border border-border-subtle bg-canvas px-3 py-2 text-content-primary focus:border-accent-primary focus:outline-none"
              >
                <option value="EASY">Easy</option>
                <option value="MEDIUM">Medium</option>
                <option value="HARD">Hard</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="interview-desc" className="mb-1 block font-medium text-content-secondary">
              Session Context / Notes (Optional)
            </label>
            <input
              id="interview-desc"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g. Backend SWE II — Algorithms & Clean Coding"
              className="w-full rounded-md border border-border-subtle bg-canvas px-3 py-2 text-content-primary placeholder:text-content-muted focus:border-accent-primary focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="interview-language" className="mb-1 block font-medium text-content-secondary">
                Primary Language
              </label>
              <select
                id="interview-language"
                value={defaultLanguage}
                onChange={(e) => handleDefaultLangChange(e.target.value)}
                className="w-full rounded-md border border-border-subtle bg-canvas px-3 py-2 text-content-primary focus:border-accent-primary focus:outline-none"
              >
                {ALL_LANGUAGES.map((lang) => (
                  <option key={lang.id} value={lang.id}>
                    {lang.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="interview-duration" className="mb-1 block font-medium text-content-secondary">
                Duration (minutes)
              </label>
              <input
                id="interview-duration"
                type="number"
                min={5}
                max={240}
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(Number(e.target.value) || 45)}
                className="w-full rounded-md border border-border-subtle bg-canvas px-3 py-2 text-content-primary focus:border-accent-primary focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="interview-email" className="mb-1 block font-medium text-content-secondary">
                Candidate Email (Optional)
              </label>
              <input
                id="interview-email"
                type="email"
                value={invitedEmail}
                onChange={(e) => setInvitedEmail(e.target.value)}
                placeholder="Open invite if blank"
                className="w-full rounded-md border border-border-subtle bg-canvas px-3 py-2 text-content-primary placeholder:text-content-muted focus:border-accent-primary focus:outline-none"
              />
            </div>
          </div>

          <div>
            <span className="mb-1.5 block font-medium text-content-secondary">Allowed Languages</span>
            <div className="flex flex-wrap gap-1.5">
              {ALL_LANGUAGES.map((lang) => {
                const active = allowedLanguages.includes(lang.id);
                return (
                  <button
                    key={lang.id}
                    type="button"
                    onClick={() => toggleAllowedLanguage(lang.id)}
                    className={`rounded border px-2 py-1 text-[11px] font-medium transition ${
                      active
                        ? 'border-accent-primary/60 bg-accent-primary/15 text-accent-primary'
                        : 'border-border-subtle bg-canvas text-content-muted hover:border-border-strong'
                    }`}
                  >
                    {lang.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 rounded-lg border border-border-subtle bg-panel p-3 sm:grid-cols-2">
            <label className="flex cursor-pointer items-center gap-2 text-content-primary">
              <input
                type="checkbox"
                checked={startImmediately}
                onChange={(e) => setStartImmediately(e.target.checked)}
                className="rounded border-border-subtle bg-canvas text-accent-primary"
              />
              Start timer immediately
            </label>

            <label className="flex cursor-pointer items-center gap-2 text-content-primary">
              <input
                type="checkbox"
                checked={allowCandidateAi}
                onChange={(e) => setAllowCandidateAi(e.target.checked)}
                className="rounded border-border-subtle bg-canvas text-accent-primary"
              />
              Allow Candidate AI Assistant (restricted if off)
            </label>

            {!startImmediately && (
              <div className="sm:col-span-2">
                <label htmlFor="interview-scheduled-for" className="mb-1 block text-[11px] font-medium text-content-muted">
                  Scheduled Start Time
                </label>
                <input
                  id="interview-scheduled-for"
                  type="datetime-local"
                  value={scheduledFor}
                  onChange={(e) => setScheduledFor(e.target.value)}
                  className="w-full rounded-md border border-border-subtle bg-canvas px-3 py-1.5 text-content-primary focus:border-accent-primary focus:outline-none"
                />
              </div>
            )}

            <div>
              <label htmlFor="interview-exec-timeout" className="mb-1 block text-[11px] font-medium text-content-muted">
                Execution Time Limit (seconds)
              </label>
              <input
                id="interview-exec-timeout"
                type="number"
                min={1}
                max={30}
                value={executionTimeoutSeconds}
                onChange={(e) => setExecutionTimeoutSeconds(Number(e.target.value) || 5)}
                className="w-full rounded-md border border-border-subtle bg-canvas px-2.5 py-1 text-content-primary focus:border-accent-primary focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="interview-mem-limit" className="mb-1 block text-[11px] font-medium text-content-muted">
                Memory Limit (MB)
              </label>
              <input
                id="interview-mem-limit"
                type="number"
                min={32}
                max={1024}
                value={memoryLimitMb}
                onChange={(e) => setMemoryLimitMb(Number(e.target.value) || 256)}
                className="w-full rounded-md border border-border-subtle bg-canvas px-2.5 py-1 text-content-primary focus:border-accent-primary focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="interview-problem-title" className="mb-1 block font-medium text-content-secondary">
              Problem Title
            </label>
            <input
              id="interview-problem-title"
              type="text"
              value={problemTitle}
              onChange={(e) => setProblemTitle(e.target.value)}
              className="w-full rounded-md border border-border-subtle bg-canvas px-3 py-2 text-content-primary focus:border-accent-primary focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="interview-problem-desc" className="mb-1 block font-medium text-content-secondary">
              Problem Statement
            </label>
            <textarea
              id="interview-problem-desc"
              rows={4}
              value={problemDescription}
              onChange={(e) => setProblemDescription(e.target.value)}
              className="w-full rounded-md border border-border-subtle bg-canvas px-3 py-2 font-mono text-content-primary focus:border-accent-primary focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="interview-starter" className="mb-1 block font-medium text-content-secondary">
              Custom Starter Code (Optional)
            </label>
            <textarea
              id="interview-starter"
              rows={2}
              value={starterCode}
              onChange={(e) => setStarterCode(e.target.value)}
              placeholder="Leave blank for language default template"
              className="w-full rounded-md border border-border-subtle bg-canvas px-3 py-2 font-mono text-content-primary placeholder:text-content-muted focus:border-accent-primary focus:outline-none"
            />
          </div>

          <div className="space-y-2 rounded-lg border border-border-subtle bg-panel p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-content-primary">
                Coding Test Cases ({testCases.length})
              </span>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => addTestCaseRow(false)}
                  className="inline-flex items-center gap-1 rounded border border-status-success/40 bg-status-success/10 px-2 py-1 text-[11px] text-status-success hover:bg-status-success/20"
                >
                  <Plus className="h-3 w-3" /> Public Case
                </button>
                <button
                  type="button"
                  onClick={() => addTestCaseRow(true)}
                  className="inline-flex items-center gap-1 rounded border border-status-warning/40 bg-status-warning/10 px-2 py-1 text-[11px] text-status-warning hover:bg-status-warning/20"
                >
                  <Plus className="h-3 w-3" /> Hidden Case
                </button>
              </div>
            </div>

            {testCases.length === 0 ? (
              <p className="text-[11px] text-content-muted">
                Optional: add public/hidden stdin &amp; expected stdout test cases for automatic grading. You can also manage them inside the room.
              </p>
            ) : (
              <div className="space-y-2">
                {testCases.map((tc, idx) => (
                  <div
                    key={idx}
                    className="space-y-2 rounded border border-border-subtle bg-surface p-2.5"
                  >
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={tc.title}
                        onChange={(e) => updateTestCaseRow(idx, { title: e.target.value })}
                        placeholder="Case title"
                        className="flex-1 rounded border border-border-subtle bg-canvas px-2 py-1 text-content-primary"
                      />
                      <label className="flex items-center gap-1 text-[11px] text-content-secondary">
                        <input
                          type="checkbox"
                          checked={Boolean(tc.hidden)}
                          onChange={(e) => updateTestCaseRow(idx, { hidden: e.target.checked })}
                        />
                        Hidden
                      </label>
                      <button
                        type="button"
                        onClick={() => removeTestCaseRow(idx)}
                        aria-label="Remove test case"
                        className="rounded p-1 text-content-muted hover:bg-panel hover:text-status-error"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <textarea
                        rows={2}
                        value={tc.input ?? ''}
                        onChange={(e) => updateTestCaseRow(idx, { input: e.target.value })}
                        placeholder="stdin (optional)"
                        className="w-full rounded border border-border-subtle bg-canvas px-2 py-1 font-mono text-[11px] text-content-primary"
                      />
                      <textarea
                        rows={2}
                        value={tc.expectedOutput}
                        onChange={(e) => updateTestCaseRow(idx, { expectedOutput: e.target.value })}
                        placeholder="Expected stdout"
                        className="w-full rounded border border-border-subtle bg-canvas px-2 py-1 font-mono text-[11px] text-content-primary"
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" size="sm" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" size="sm" loading={submitting}>
              {startImmediately ? 'Launch Interview Room' : 'Schedule Interview'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
