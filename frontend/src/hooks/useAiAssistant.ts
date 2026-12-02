import { useCallback, useEffect, useState } from 'react';
import {
  deleteAiConversation,
  extractApiError,
  fetchAiConversationDetail,
  fetchAiConversations,
  fetchAiStatus,
  sendAiChat,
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
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadConversations = useCallback(async () => {
    try {
      setLoadingHistory(true);
      const list = await fetchAiConversations(projectId);
      setConversations(list);
    } catch {
      // Non-blocking on mount
    } finally {
      setLoadingHistory(false);
    }
  }, [projectId]);

  useEffect(() => {
    let cancelled = false;
    void fetchAiStatus()
      .then((res) => {
        if (!cancelled) setStatus(res);
      })
      .catch(() => undefined);
    void loadConversations();
    return () => {
      cancelled = true;
    };
  }, [loadConversations]);

  const selectConversation = useCallback(async (conversationId: string) => {
    setError(null);
    setLoadingHistory(true);
    try {
      const detail = await fetchAiConversationDetail(conversationId);
      setActiveConversationId(detail.id);
      setMessages(detail.messages);
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setLoadingHistory(false);
    }
  }, []);

  const startNewConversation = useCallback(() => {
    setActiveConversationId(null);
    setMessages([]);
    setError(null);
  }, []);

  const removeConversation = useCallback(
    async (conversationId: string) => {
      try {
        await deleteAiConversation(conversationId);
        setConversations((prev) => prev.filter((c) => c.id !== conversationId));
        if (activeConversationId === conversationId) {
          setActiveConversationId(null);
          setMessages([]);
        }
      } catch (err) {
        setError(extractApiError(err).message);
      }
    },
    [activeConversationId],
  );

  const sendPrompt = useCallback(
    async (actionType: AiActionType, customPrompt?: string) => {
      if (loading) return;
      setError(null);
      setLoading(true);
      try {
        const trimmedSelection = selectedCode?.trim() || undefined;
        const trimmedFileContent =
          !trimmedSelection && fileContent ? fileContent.slice(0, 12000) : undefined;
        const response = await sendAiChat({
          conversationId: activeConversationId,
          projectId,
          actionType,
          prompt: customPrompt?.trim() || undefined,
          language,
          fileName,
          selectedCode: trimmedSelection,
          fileContent: trimmedFileContent,
          compilationError: compilationError?.trim() || undefined,
        });
        setActiveConversationId(response.conversationId);
        setMessages((prev) => [...prev, response.userMessage, response.assistantMessage]);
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
        setError(extractApiError(err).message);
      } finally {
        setLoading(false);
      }
    },
    [
      activeConversationId,
      compilationError,
      fileContent,
      fileName,
      language,
      loading,
      projectId,
      selectedCode,
      status?.model,
      status?.provider,
    ],
  );

  return {
    status,
    conversations,
    activeConversationId,
    messages,
    loading,
    loadingHistory,
    error,
    clearError: () => setError(null),
    selectConversation,
    startNewConversation,
    removeConversation,
    sendPrompt,
  };
}
