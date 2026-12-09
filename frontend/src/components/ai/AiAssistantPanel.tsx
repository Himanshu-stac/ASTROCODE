import { useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Bot,
  Check,
  Copy,
  History,
  Loader2,
  Plus,
  RotateCcw,
  Send,
  Sparkles,
  Trash2,
  XCircle,
} from 'lucide-react';
import { useAiAssistant } from '../../hooks/useAiAssistant';
import type { AiActionType } from '../../types/api';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';

interface AiAssistantPanelProps {
  projectId?: string;
  fileName?: string;
  language?: string;
  selectedCode?: string;
  fileContent?: string;
  compilationError?: string;
}

const AI_QUICK_ACTIONS: Array<{ action: AiActionType; label: string; promptHint?: string }> = [
  { action: 'EXPLAIN_CODE', label: 'Explain selection' },
  { action: 'FIND_BUGS', label: 'Find bugs' },
  { action: 'SUGGEST_FIX', label: 'Suggest fix' },
  { action: 'GENERATE_CODE', label: 'Generate code', promptHint: 'Generate a helper function for this file' },
  { action: 'OPTIMIZE_CODE', label: 'Optimize' },
  { action: 'TIME_COMPLEXITY', label: 'Time complexity' },
  { action: 'SPACE_COMPLEXITY', label: 'Space complexity' },
  { action: 'GENERATE_TESTS', label: 'Generate tests' },
  { action: 'EXPLAIN_ERROR', label: 'Explain error' },
  { action: 'REVIEW_QUALITY', label: 'Review quality' },
];

export function AiAssistantPanel({
  projectId,
  fileName,
  language,
  selectedCode,
  fileContent,
  compilationError,
}: AiAssistantPanelProps) {
  const [prompt, setPrompt] = useState('');
  const [selectedAction, setSelectedAction] = useState<AiActionType>('CHAT');
  const [showHistory, setShowHistory] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const {
    status,
    conversations,
    activeConversationId,
    messages,
    loading,
    loadingPhase,
    loadingHistory,
    error,
    errorDetails,
    canRetry,
    lastResponseMeta,
    clearError,
    selectConversation,
    startNewConversation,
    removeConversation,
    sendPrompt,
    cancelRequest,
    retryLastRequest,
  } = useAiAssistant({
    projectId,
    fileName,
    language,
    selectedCode,
    fileContent,
    compilationError,
  });

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (loading) return;
    const trimmed = prompt.trim();
    if (!trimmed && selectedAction === 'CHAT') return;
    setPrompt('');
    await sendPrompt(selectedAction, trimmed || undefined);
    setSelectedAction('CHAT');
  };

  const handleQuickAction = async (action: AiActionType, promptHint?: string) => {
    if (loading) return;
    if (action === 'GENERATE_CODE' && !prompt.trim()) {
      setSelectedAction('GENERATE_CODE');
      setPrompt(promptHint ?? 'Generate code for...');
      return;
    }
    const trimmed = prompt.trim();
    if (trimmed) setPrompt('');
    await sendPrompt(action, trimmed || promptHint);
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Optional in headless contexts
    }
    setCopiedId(id);
    window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1500);
  };

  const selectionLength = selectedCode?.trim().length ?? 0;

  return (
    <div className="flex h-full flex-col overflow-hidden p-3">
      {/* Header + Provider & History Controls */}
      <div className="flex items-center justify-between gap-2 pb-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <Sparkles className="h-3.5 w-3.5 shrink-0 text-accent-primary" />
          <span className="truncate text-xs font-semibold text-content-primary">
            ASTROCODE AI
          </span>
          <Badge variant="default" className="font-mono text-[10px]">
            {status?.provider ?? 'llm'}
          </Badge>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setShowHistory((v) => !v)}
            aria-label="Toggle AI history"
            className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] transition-colors ${
              showHistory
                ? 'border-accent-primary text-accent-primary'
                : 'border-border-subtle text-content-secondary hover:text-content-primary'
            }`}
          >
            <History className="h-3 w-3" />
            <span>History ({conversations.length})</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setShowHistory(false);
              startNewConversation();
            }}
            aria-label="New AI chat"
            title="New conversation"
            className="rounded border border-border-subtle p-1 text-content-secondary hover:text-content-primary"
          >
            <Plus className="h-3 w-3" />
          </button>
        </div>
      </div>

      {/* Active Code Context Summary */}
      <div className="mb-2.5 rounded-md border border-border-subtle bg-canvas px-2.5 py-2 text-[11px]">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-content-muted">Context:</span>
          <span className="font-mono font-medium text-content-primary">
            {fileName || 'No file selected'}
          </span>
          {language && (
            <Badge variant="default" className="font-mono text-[10px]">
              {language}
            </Badge>
          )}
          {selectionLength > 0 ? (
            <Badge variant="accent" className="font-mono text-[10px]">
              Selection ({selectionLength} chars)
            </Badge>
          ) : (
            fileContent && (
              <Badge variant="default" className="font-mono text-[10px]">
                Active file
              </Badge>
            )
          )}
          {compilationError && (
            <Badge variant="warning" className="font-mono text-[10px]">
              Compiler error attached
            </Badge>
          )}
        </div>
        {selectionLength > 0 && selectedCode && (
          <pre
            data-testid="ai-selection-preview"
            className="mt-1.5 max-h-14 overflow-hidden rounded border border-border-subtle bg-surface px-2 py-1 font-mono text-[10px] text-content-secondary"
          >
            {selectedCode.trim().slice(0, 220)}
          </pre>
        )}
        {(status?.userMinuteRemaining !== undefined && status?.userMinuteRemaining !== null) ||
        (status?.userDailyRemaining !== undefined && status?.userDailyRemaining !== null) ? (
          <div
            data-testid="ai-quota-status"
            className="mt-1.5 flex flex-wrap items-center justify-between gap-1 border-t border-border-subtle/60 pt-1 text-[10px] text-content-muted"
          >
            <span>
              Quota:{' '}
              <strong className="font-mono text-content-secondary">
                {status?.userMinuteRemaining ?? status?.rateLimitPerMinute}/{status?.rateLimitPerMinute}
              </strong>
              {' '}rpm
              {status?.userDailyRemaining !== undefined &&
              status?.userDailyRemaining !== null &&
              status?.userDailyLimit
                ? ` • ${status.userDailyRemaining}/${status.userDailyLimit} today`
                : ''}
            </span>
            {status?.circuitState && status.circuitState !== 'CLOSED' && (
              <Badge variant="warning" className="font-mono text-[9px]">
                Cooldown ({status.circuitState})
              </Badge>
            )}
          </div>
        ) : null}
      </div>

      {/* Collapsible Conversation History Drawer */}
      {showHistory && (
        <div
          aria-label="AI Conversation History"
          className="mb-2.5 max-h-36 space-y-1 overflow-y-auto rounded-md border border-border-subtle bg-canvas p-2 text-[11px]"
        >
          {loadingHistory && (
            <p className="text-content-muted">Loading conversations...</p>
          )}
          {!loadingHistory && conversations.length === 0 && (
            <p className="text-content-muted">No saved AI conversations yet.</p>
          )}
          {conversations.map((conv) => (
            <div
              key={conv.id}
              className={`flex items-center justify-between gap-1.5 rounded px-2 py-1 ${
                conv.id === activeConversationId
                  ? 'bg-accent-primary/15 text-content-primary'
                  : 'text-content-secondary hover:bg-surface'
              }`}
            >
              <button
                type="button"
                onClick={() => {
                  setShowHistory(false);
                  void selectConversation(conv.id);
                }}
                className="min-w-0 flex-1 truncate text-left font-medium"
              >
                {conv.title}
              </button>
              <button
                type="button"
                aria-label={`Delete conversation ${conv.title}`}
                onClick={() => void removeConversation(conv.id)}
                className="shrink-0 text-content-muted hover:text-status-error"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* 10 Core Actions Grid */}
      <div className="mb-2.5">
        <p className="mb-1 text-[10px] font-medium uppercase tracking-wider text-content-muted">
          Quick Coding Actions
        </p>
        <div className="flex flex-wrap gap-1">
          {AI_QUICK_ACTIONS.map((item) => (
            <button
              key={item.action}
              type="button"
              disabled={loading}
              onClick={() => void handleQuickAction(item.action, item.promptHint)}
              className={`rounded border px-2 py-1 text-[10px] font-medium transition-colors disabled:opacity-50 ${
                selectedAction === item.action
                  ? 'border-accent-primary bg-accent-primary/15 text-accent-primary'
                  : 'border-border-subtle bg-canvas text-content-secondary hover:border-accent-primary/50 hover:text-content-primary'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Error Alert */}
      {error && (
        <div
          role="alert"
          className={`mb-2 flex items-start justify-between gap-2 rounded-md border p-2 text-[11px] ${
            errorDetails?.kind === 'cancelled'
              ? 'border-border-subtle bg-canvas text-content-secondary'
              : 'border-status-error/40 bg-status-error/10 text-status-error'
          }`}
        >
          <span className="flex items-start gap-1.5">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{error}</span>
          </span>
          <div className="flex shrink-0 items-center gap-2">
            {canRetry && (
              <button
                type="button"
                onClick={() => void retryLastRequest()}
                aria-label="Retry AI request"
                className="inline-flex items-center gap-1 font-medium underline hover:opacity-80"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Retry</span>
              </button>
            )}
            <button type="button" onClick={clearError} className="underline hover:opacity-80">
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Scrollable Chat History */}
      <div
        aria-label="AI Chat Messages"
        className="flex-1 space-y-2 overflow-y-auto pr-1"
      >
        {messages.length === 0 && !loading && (
          <div className="flex flex-col items-center justify-center rounded-md border border-dashed border-border-subtle p-4 text-center text-[11px] text-content-muted">
            <Bot className="mb-1.5 h-5 w-5 text-accent-primary/70" />
            <p>
              Highlight code in the editor or pick an action above to explain, debug, analyze complexity, generate tests, or review quality.
            </p>
          </div>
        )}

        {messages.map((msg) => {
          const isUser = msg.role === 'USER';
          return (
            <div
              key={msg.id}
              data-testid={`ai-message-${msg.role.toLowerCase()}`}
              className={`space-y-1.5 rounded-md border p-2.5 text-[11px] ${
                isUser
                  ? 'border-accent-primary/30 bg-accent-primary/5'
                  : 'border-border-subtle bg-canvas'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-content-primary">
                  {isUser ? 'You' : 'ASTROCODE AI'}
                </span>
                <div className="flex items-center gap-1.5">
                  {!isUser && msg.provider && (
                    <span className="font-mono text-[10px] text-content-muted">
                      {msg.provider}
                      {msg.model ? ` • ${msg.model}` : ''}
                      {msg.latencyMs ? ` • ${msg.latencyMs}ms` : ''}
                    </span>
                  )}
                  {!isUser && lastResponseMeta?.fallbackUsed && messages[messages.length - 1]?.id === msg.id && (
                    <Badge variant="warning" className="font-mono text-[9px]">
                      fallback
                    </Badge>
                  )}
                  {!isUser && (
                    <button
                      type="button"
                      onClick={() => void handleCopy(msg.id, msg.content)}
                      aria-label="Copy AI response"
                      className="text-content-muted hover:text-content-primary"
                    >
                      {copiedId === msg.id ? (
                        <Check className="h-3 w-3 text-status-success" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                    </button>
                  )}
                </div>
              </div>
              <pre className="whitespace-pre-wrap break-words font-sans leading-relaxed text-content-secondary">
                {msg.content}
              </pre>
            </div>
          );
        })}

        {loading && (
          <div
            data-testid="ai-loading-indicator"
            className="flex items-center justify-between gap-2 rounded-md border border-border-subtle bg-canvas px-3 py-2 text-[11px] text-content-secondary"
          >
            <span className="flex items-center gap-2">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-accent-primary" />
              <span>
                {loadingPhase === 'generating'
                  ? 'Generating AI response...'
                  : 'Analyzing code context...'}
              </span>
            </span>
            <button
              type="button"
              onClick={cancelRequest}
              aria-label="Cancel AI request"
              className="inline-flex shrink-0 items-center gap-1 rounded border border-border-subtle px-1.5 py-0.5 text-[10px] text-content-secondary hover:border-status-error/50 hover:text-status-error"
            >
              <XCircle className="h-3 w-3" />
              <span>Cancel</span>
            </button>
          </div>
        )}
      </div>

      {/* Message Input */}
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="mt-2.5 flex items-center gap-1.5 border-t border-border-subtle pt-2.5"
      >
        <input
          type="text"
          value={prompt}
          disabled={loading}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder={
            selectedAction === 'GENERATE_CODE'
              ? 'Describe code to generate...'
              : 'Ask AI about this file or selection...'
          }
          aria-label="AI assistant prompt"
          className="h-8 min-w-0 flex-1 rounded-md border border-border-subtle bg-canvas px-2.5 text-xs text-content-primary placeholder:text-content-muted focus:border-accent-primary focus:outline-none disabled:opacity-60"
        />
        <Button
          type="submit"
          size="sm"
          disabled={loading || (!prompt.trim() && selectedAction === 'CHAT')}
          aria-label="Send AI prompt"
          className="h-8 px-2.5"
        >
          <Send className="h-3.5 w-3.5" />
        </Button>
      </form>
    </div>
  );
}
