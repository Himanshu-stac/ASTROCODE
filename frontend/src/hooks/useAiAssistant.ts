import { useCallback, useEffect, useRef, useState } from 'react';
import {
  abortPendingAiChat,
  classifyAiError,
  deleteAiConversation,
  extractApiError,
  fetchAiConversationDetail,
  fetchAiConversations,
  fetchAiStatus,
  sendAiChat,
  type AiErrorDetails,
} from '../lib/api';
import type {
  AiActionType,
  AiConversationSummary,
  AiMessage,
  AiProviderStatus,
} from '../types/api';

interface UseAiAssistantArgs {
  projectId?: string;
  fileName?: string;
  language?: string;
  selectedCode?: string;
  fileContent?: string;
  compilationError?: string;
}

interface PendingAttempt {
  actionType: AiActionType;
  customPrompt?: string;
}

const DEFAULT_MAX_PROMPT_BYTES = 8192;
const DEFAULT_MAX_CONTEXT_BYTES = 32768;

export function useAiAssistant({
  projectId,
  fileName,
  language,
  selectedCode,
  fileContent,
  compilationError,
}: UseAiAssistantArgs) {
  const [status, setStatus] = useState<AiProviderStatus | null>(null);
  const [conversations, setConversations] = useState<AiConversationSummary[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<AiMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingPhase, setLoadingPhase] = useState<'idle' | 'submitting' | 'generating'>('idle');
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorDetails, setErrorDetails] = useState<AiErrorDetails | null>(null);
  const [canRetry, setCanRetry] = useState(false);
  const [lastResponseMeta, setLastResponseMeta] = useState<{
    fallbackUsed?: boolean;
    retryCount?: number;
    totalTokens?: number | null;
  } | null>(null);

  const mountedRef = useRef(true);
  const submittingRef = useRef(false);
  const activeRequestIdRef = useRef(0);
  const lastAttemptRef = useRef<PendingAttempt | null>(null);
  const phaseTimerRef = useRef<number | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (phaseTimerRef.current !== null) {
        window.clearTimeout(phaseTimerRef.current);
      }
      abortPendingAiChat();
    };
  }, []);

  const loadConversations = useCallback(async () => {
    try {
      setLoadingHistory(true);
      const list = await fetchAiConversations(projectId);
      if (mountedRef.current) {
        setConversations(list);
      }
    } catch {
      // Non-blocking on mount
    } finally {
      if (mountedRef.current) {
        setLoadingHistory(false);
      }
    }
  }, [projectId]);

  useEffect(() => {
    let cancelled = false;
    void fetchAiStatus()
      .then((res) => {
        if (!cancelled && mountedRef.current) {
          setStatus(res);
        }
      })
      .catch(() => undefined);
    void loadConversations();
    return () => {
      cancelled = true;
    };
  }, [loadConversations]);

  const clearError = useCallback(() => {
    setError(null);
    setErrorDetails(null);
    setCanRetry(false);
  }, []);

  const selectConversation = useCallback(async (conversationId: string) => {
    clearError();
    setLoadingHistory(true);
    try {
      const detail = await fetchAiConversationDetail(conversationId);
      if (mountedRef.current) {
        setActiveConversationId(detail.id);
        setMessages(detail.messages);
      }
    } catch (err) {
      if (mountedRef.current) {
        setError(extractApiError(err).message);
      }
    } finally {
      if (mountedRef.current) {
        setLoadingHistory(false);
      }
    }
  }, [clearError]);

  const startNewConversation = useCallback(() => {
    setActiveConversationId(null);
    setMessages([]);
    setLastResponseMeta(null);
    clearError();
  }, [clearError]);

  const removeConversation = useCallback(
    async (conversationId: string) => {
      try {
        await deleteAiConversation(conversationId);
        if (!mountedRef.current) return;
        setConversations((prev) => prev.filter((c) => c.id !== conversationId));
        if (activeConversationId === conversationId) {
          setActiveConversationId(null);
          setMessages([]);
        }
      } catch (err) {
        if (mountedRef.current) {
          setError(extractApiError(err).message);
        }
      }
    },
    [activeConversationId],
  );

  const cancelRequest = useCallback(() => {
    if (!submittingRef.current) return;
    activeRequestIdRef.current += 1;
    submittingRef.current = false;
    if (phaseTimerRef.current !== null) {
      window.clearTimeout(phaseTimerRef.current);
      phaseTimerRef.current = null;
    }
    abortPendingAiChat();
    setLoading(false);
    setLoadingPhase('idle');
    setError('AI request cancelled.');
    setErrorDetails({
      message: 'AI request cancelled.',
      retryable: lastAttemptRef.current !== null,
      cancelled: true,
      kind: 'cancelled',
    });
    setCanRetry(lastAttemptRef.current !== null);
  }, []);

  const sendPrompt = useCallback(
    async (actionType: AiActionType, customPrompt?: string) => {
      if (submittingRef.current || loading) return;

      const trimmedPrompt = customPrompt?.trim() || undefined;
      const trimmedSelection = selectedCode?.trim() || undefined;
      const maxContextBytes = status?.maxContextBytes ?? status?.maxCodeBytes ?? DEFAULT_MAX_CONTEXT_BYTES;
      const maxPromptBytes = status?.maxPromptBytes ?? DEFAULT_MAX_PROMPT_BYTES;

      if (trimmedPrompt && new TextEncoder().encode(trimmedPrompt).length > maxPromptBytes) {
        const msg = `Prompt is too long (limit ${maxPromptBytes.toLocaleString()} bytes). Please shorten it.`;
        setError(msg);
        setErrorDetails({ message: msg, retryable: false, cancelled: false, kind: 'validation' });
        setCanRetry(false);
        return;
      }

      const trimmedFileContent =
        !trimmedSelection && fileContent ? fileContent.slice(0, Math.min(12000, maxContextBytes)) : undefined;
      if (trimmedSelection && new TextEncoder().encode(trimmedSelection).length > maxContextBytes) {
        const msg = `Selected code exceeds the ${maxContextBytes.toLocaleString()} byte free-tier context limit. Select a smaller block.`;
        setError(msg);
        setErrorDetails({ message: msg, retryable: false, cancelled: false, kind: 'validation' });
        setCanRetry(false);
        return;
      }

      lastAttemptRef.current = { actionType, customPrompt: trimmedPrompt };
      const reqId = ++activeRequestIdRef.current;
      submittingRef.current = true;
      clearError();
      setLoading(true);
      setLoadingPhase('submitting');
      phaseTimerRef.current = window.setTimeout(() => {
        if (mountedRef.current && activeRequestIdRef.current === reqId) {
          setLoadingPhase('generating');
        }
      }, 300);

      try {
        const response = await sendAiChat({
          conversationId: activeConversationId,
          projectId,
          actionType,
          prompt: trimmedPrompt,
          language,
          fileName,
          selectedCode: trimmedSelection,
          fileContent: trimmedFileContent,
          compilationError: compilationError?.trim() || undefined,
        });

        if (!mountedRef.current || activeRequestIdRef.current !== reqId) {
          return;
        }

        setActiveConversationId(response.conversationId);
        setMessages((prev) => [...prev, response.userMessage, response.assistantMessage]);
        setLastResponseMeta({
          fallbackUsed: response.fallbackUsed,
          retryCount: response.retryCount,
          totalTokens: response.totalTokens,
        });

        if (
          response.userMinuteRemaining !== undefined ||
          response.userDailyRemaining !== undefined ||
          response.userDailyLimit !== undefined
        ) {
          setStatus((prev) =>
            prev
              ? {
                  ...prev,
                  userMinuteRemaining: response.userMinuteRemaining ?? prev.userMinuteRemaining,
                  userDailyRemaining: response.userDailyRemaining ?? prev.userDailyRemaining,
                  userDailyLimit: response.userDailyLimit ?? prev.userDailyLimit,
                }
              : prev,
          );
        }

        setConversations((prev) => {
          const summary: AiConversationSummary = {
            id: response.conversationId,
            projectId: projectId ?? null,
            title: response.title,
            provider: response.assistantMessage.provider ?? status?.provider ?? 'mock',
            model: response.assistantMessage.model ?? status?.model ?? '',
            createdAt: response.userMessage.createdAt,
            updatedAt: response.assistantMessage.createdAt,
          };
          return [summary, ...prev.filter((c) => c.id !== response.conversationId)];
        });
      } catch (err) {
        if (!mountedRef.current || activeRequestIdRef.current !== reqId) {
          return;
        }
        const details = classifyAiError(err);
        setError(details.message);
        setErrorDetails(details);
        setCanRetry(details.retryable);
      } finally {
        if (phaseTimerRef.current !== null) {
          window.clearTimeout(phaseTimerRef.current);
          phaseTimerRef.current = null;
        }
        if (activeRequestIdRef.current === reqId) {
          submittingRef.current = false;
          if (mountedRef.current) {
            setLoading(false);
            setLoadingPhase('idle');
          }
        }
      }
    },
    [
      activeConversationId,
      clearError,
      compilationError,
      fileContent,
      fileName,
      language,
      loading,
      projectId,
      selectedCode,
      status?.maxCodeBytes,
      status?.maxContextBytes,
      status?.maxPromptBytes,
      status?.model,
      status?.provider,
    ],
  );

  const retryLastRequest = useCallback(async () => {
    const attempt = lastAttemptRef.current;
    if (!attempt || loading) return;
    await sendPrompt(attempt.actionType, attempt.customPrompt);
  }, [loading, sendPrompt]);

  return {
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
  };
}
