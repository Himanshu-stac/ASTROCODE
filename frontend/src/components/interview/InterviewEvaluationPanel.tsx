import { useEffect, useState } from 'react';
import { Award, Bot, Check, Lock, Sparkles } from 'lucide-react';
import { extractApiError } from '../../lib/api';
import type {
  EvaluationRubric,
  InterviewAiAdvisorResponse,
  InterviewRecommendation,
} from '../../types/api';

type AiEvaluationAction =
  | 'CODE_QUALITY'
  | 'COMPLEXITY_ANALYSIS'
  | 'IMPROVEMENTS'
  | 'PERFORMANCE_SUMMARY'
  | 'FOLLOW_UP_QUESTIONS';

interface InterviewEvaluationPanelProps {
  rubric: EvaluationRubric | null;
  recommendation: InterviewRecommendation | null;
  overallScore: number | null;
  summaryText: string | null;
  activeCode: string;
  activeLanguage: string;
  onSaveEvaluation: (payload: {
    problemSolvingScore?: number;
    codeCorrectnessScore?: number;
    codeQualityScore?: number;
    complexityScore?: number;
    communicationScore?: number;
    testingDebuggingScore?: number;
    technicalUnderstandingScore?: number;
    overallScore?: number;
    recommendation?: InterviewRecommendation;
    feedbackText?: string;
    summaryText?: string;
  }) => Promise<void>;
  onRequestAiEvaluation: (payload: {
    action: AiEvaluationAction;
    sourceCode?: string;
    language?: string;
    saveAsNote?: boolean;
  }) => Promise<InterviewAiAdvisorResponse>;
}

type ScoreKey =
  | 'problemSolvingScore'
  | 'codeCorrectnessScore'
  | 'codeQualityScore'
  | 'complexityScore'
  | 'communicationScore'
  | 'testingDebuggingScore'
  | 'technicalUnderstandingScore';

const RUBRIC_FIELDS: Array<{ key: ScoreKey; label: string }> = [
  { key: 'problemSolvingScore', label: 'Problem Solving' },
  { key: 'codeCorrectnessScore', label: 'Code Correctness' },
  { key: 'codeQualityScore', label: 'Code Quality' },
  { key: 'complexityScore', label: 'Time & Space Complexity' },
  { key: 'communicationScore', label: 'Communication' },
  { key: 'testingDebuggingScore', label: 'Testing & Debugging' },
  { key: 'technicalUnderstandingScore', label: 'Technical Understanding' },
];

const AI_ACTIONS: Array<{ id: AiEvaluationAction; label: string }> = [
  { id: 'CODE_QUALITY', label: 'Code Quality' },
  { id: 'COMPLEXITY_ANALYSIS', label: 'Complexity' },
  { id: 'IMPROVEMENTS', label: 'Improvements' },
  { id: 'PERFORMANCE_SUMMARY', label: 'Performance Summary' },
  { id: 'FOLLOW_UP_QUESTIONS', label: 'Follow-Up Qs' },
];

export function InterviewEvaluationPanel({
  rubric,
  recommendation,
  overallScore,
  summaryText,
  activeCode,
  activeLanguage,
  onSaveEvaluation,
  onRequestAiEvaluation,
}: InterviewEvaluationPanelProps) {
  const [scores, setScores] = useState<Record<ScoreKey, number>>({
    problemSolvingScore: rubric?.problemSolvingScore ?? 7,
    codeCorrectnessScore: rubric?.codeCorrectnessScore ?? 7,
    codeQualityScore: rubric?.codeQualityScore ?? 7,
    complexityScore: rubric?.complexityScore ?? 7,
    communicationScore: rubric?.communicationScore ?? 7,
    testingDebuggingScore: rubric?.testingDebuggingScore ?? 7,
    technicalUnderstandingScore: rubric?.technicalUnderstandingScore ?? 7,
  });
  const [rec, setRec] = useState<InterviewRecommendation>(recommendation ?? 'HIRE');
  const [manualScore, setManualScore] = useState<number>(overallScore ?? 7);
  const [feedback, setFeedback] = useState(rubric?.feedbackText ?? summaryText ?? '');
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiResult, setAiResult] = useState<InterviewAiAdvisorResponse | null>(null);
  const [saveAiAsNote, setSaveAiAsNote] = useState(true);

  useEffect(() => {
    if (rubric) {
      setScores({
        problemSolvingScore: rubric.problemSolvingScore ?? 7,
        codeCorrectnessScore: rubric.codeCorrectnessScore ?? 7,
        codeQualityScore: rubric.codeQualityScore ?? 7,
        complexityScore: rubric.complexityScore ?? 7,
        communicationScore: rubric.communicationScore ?? 7,
        testingDebuggingScore: rubric.testingDebuggingScore ?? 7,
        technicalUnderstandingScore: rubric.technicalUnderstandingScore ?? 7,
      });
      if (rubric.feedbackText) setFeedback(rubric.feedbackText);
    }
    if (recommendation) setRec(recommendation);
    if (overallScore !== null && overallScore !== undefined) setManualScore(overallScore);
    if (summaryText !== null && summaryText !== undefined && !rubric?.feedbackText) {
      setFeedback(summaryText);
    }
  }, [rubric, recommendation, overallScore, summaryText]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedNotice(false);
    try {
      await onSaveEvaluation({
        ...scores,
        recommendation: rec,
        overallScore: manualScore,
        feedbackText: feedback.trim() || undefined,
        summaryText: feedback.trim() || undefined,
      });
      setSavedNotice(true);
    } finally {
      setSaving(false);
    }
  };

  const handleRunAi = async (action: AiEvaluationAction) => {
    setAiLoading(true);
    setAiError(null);
    try {
      const response = await onRequestAiEvaluation({
        action,
        sourceCode: activeCode,
        language: activeLanguage,
        saveAsNote: saveAiAsNote,
      });
      setAiResult(response);
    } catch (err) {
      setAiError(extractApiError(err).message);
    } finally {
      setAiLoading(false);
    }
  };

  return (
    <div className="flex h-full flex-col overflow-y-auto bg-surface p-3.5 text-xs">
      <div className="mb-3 flex items-center justify-between border-b border-border-subtle pb-2">
        <div className="flex items-center gap-1.5 font-semibold text-accent-primary">
          <Award className="h-4 w-4 text-accent-primary" />
          Rubric Evaluation
        </div>
        <span className="inline-flex items-center gap-1 rounded border border-status-warning/30 bg-status-warning/10 px-1.5 py-0.5 text-[10px] text-status-warning">
          <Lock className="h-2.5 w-2.5" /> Private
        </span>
      </div>

      <form onSubmit={handleSave} className="space-y-3">
        <div className="space-y-2">
          {RUBRIC_FIELDS.map((field) => {
            const val = scores[field.key];
            return (
              <div key={field.key} className="space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <label htmlFor={`rubric-${field.key}`} className="text-content-secondary">
                    {field.label}
                  </label>
                  <span className="font-mono font-semibold text-accent-primary">{val}/10</span>
                </div>
                <input
                  id={`rubric-${field.key}`}
                  type="range"
                  min={1}
                  max={10}
                  value={val}
                  onChange={(e) =>
                    setScores((prev) => ({ ...prev, [field.key]: Number(e.target.value) }))
                  }
                  className="h-1.5 w-full cursor-pointer accent-accent-primary"
                />
              </div>
            );
          })}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label htmlFor="eval-rec" className="mb-1 block text-[11px] font-medium text-content-muted">
              Recommendation
            </label>
            <select
              id="eval-rec"
              value={rec}
              onChange={(e) => setRec(e.target.value as InterviewRecommendation)}
              className="w-full rounded border border-border-subtle bg-canvas px-2 py-1.5 text-content-primary"
            >
              <option value="STRONG_HIRE">Strong Hire</option>
              <option value="HIRE">Hire</option>
              <option value="LEAN_HIRE">Lean Hire</option>
              <option value="NO_HIRE">No Hire</option>
              <option value="PENDING">Pending</option>
            </select>
          </div>
          <div>
            <label htmlFor="eval-score" className="mb-1 block text-[11px] font-medium text-content-muted">
              Overall (1-10)
            </label>
            <input
              id="eval-score"
              type="number"
              min={1}
              max={10}
              value={manualScore}
              onChange={(e) => setManualScore(Number(e.target.value) || 7)}
              className="w-full rounded border border-border-subtle bg-canvas px-2 py-1.5 text-content-primary"
            />
          </div>
        </div>

        <div>
          <label htmlFor="eval-feedback" className="mb-1 block text-[11px] font-medium text-content-muted">
            Final Evaluation Feedback
          </label>
          <textarea
            id="eval-feedback"
            rows={3}
            value={feedback}
            onChange={(e) => setFeedback(e.target.value)}
            placeholder="Summary of strengths, edge cases, and hiring rationale..."
            className="w-full rounded border border-border-subtle bg-canvas px-2.5 py-1.5 text-content-primary focus:border-accent-primary focus:outline-none"
          />
        </div>

        <button
          type="submit"
          disabled={saving}
          className="inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-accent-primary px-3 py-1.5 font-medium text-white hover:bg-accent-primaryHover disabled:opacity-50"
        >
          {savedNotice ? <Check className="h-3.5 w-3.5" /> : <Award className="h-3.5 w-3.5" />}
          {saving ? 'Saving Evaluation...' : savedNotice ? 'Evaluation Saved' : 'Save Evaluation'}
        </button>
      </form>

      <div className="mt-4 space-y-2.5 border-t border-border-subtle pt-3">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 font-semibold text-accent-secondary">
            <Bot className="h-3.5 w-3.5" />
            AI Advisory Evaluator
          </span>
          <span className="rounded border border-accent-secondary/30 bg-accent-secondary/10 px-1.5 py-0.5 text-[10px] text-accent-secondary">
            Advisory Only
          </span>
        </div>
        <p className="text-[11px] text-content-muted">
          Advisory evaluation assistant to review the active solution. Final hiring decisions remain solely with the interviewer.
        </p>

        <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-content-secondary">
          <input
            type="checkbox"
            checked={saveAiAsNote}
            onChange={(e) => setSaveAiAsNote(e.target.checked)}
          />
          Save AI analysis to private interviewer notes
        </label>

        <div className="flex flex-wrap gap-1.5">
          {AI_ACTIONS.map((act) => (
            <button
              key={act.id}
              type="button"
              disabled={aiLoading}
              onClick={() => void handleRunAi(act.id)}
              className="inline-flex items-center gap-1 rounded border border-border-subtle bg-panel px-2 py-1 text-[11px] text-content-primary hover:border-accent-secondary/50 hover:text-accent-secondary disabled:opacity-50"
            >
              <Sparkles className="h-3 w-3 text-accent-secondary" />
              {act.label}
            </button>
          ))}
        </div>

        {aiLoading && (
          <div className="rounded border border-accent-secondary/30 bg-accent-secondary/10 p-2 text-[11px] text-accent-secondary">
            Generating advisory analysis...
          </div>
        )}

        {aiError && (
          <div role="alert" className="rounded border border-status-error/40 bg-status-error/10 p-2 text-[11px] text-status-error">
            {aiError}
          </div>
        )}

        {aiResult && (
          <div className="space-y-1.5 rounded-lg border border-accent-secondary/30 bg-panel p-2.5">
            <div className="flex items-center justify-between text-[10px] text-accent-secondary">
              <span>{aiResult.action.replace(/_/g, ' ')}</span>
              <span>{aiResult.savedNoteId ? 'Saved to Notes' : 'Session View'}</span>
            </div>
            <div className="max-h-48 overflow-y-auto whitespace-pre-wrap text-[11px] leading-relaxed text-content-primary">
              {aiResult.content}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
