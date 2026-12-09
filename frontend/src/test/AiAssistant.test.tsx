import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { AxiosError, AxiosHeaders } from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AiAssistantPanel } from '../components/ai/AiAssistantPanel';
import * as api from '../lib/api';

describe('ASTROCODE AI Assistant Panel', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(api, 'fetchAiStatus').mockResolvedValue({
      provider: 'openai',
      model: 'gpt-4o-mini',
      externalConfigured: true,
      rateLimitPerMinute: 15,
      maxCodeBytes: 32768,
      userMinuteRemaining: 14,
      userDailyRemaining: 99,
      userDailyLimit: 100,
    });
    vi.spyOn(api, 'fetchAiConversations').mockResolvedValue([
      {
        id: 'conv-prev',
        projectId: 'proj-1',
        title: 'Find bugs — Solver.java',
        provider: 'openai',
        model: 'gpt-4o-mini',
        createdAt: '2026-12-02T12:00:00Z',
        updatedAt: '2026-12-02T12:01:00Z',
      },
    ]);
  });

  it('displays code selection context, explains code, handles generate code, and renders loading/error states', async () => {
    let resolvePending: ((val: Awaited<ReturnType<typeof api.sendAiChat>>) => void) | null = null;
    const sendSpy = vi.spyOn(api, 'sendAiChat').mockImplementation(
      () =>
        new Promise((resolve) => {
          resolvePending = resolve;
        })
    );

    render(
      <AiAssistantPanel
        projectId="proj-1"
        fileName="Main.java"
        language="java"
        selectedCode="int fact(int n) { return n <= 1 ? 1 : n * fact(n - 1); }"
        fileContent="class Main { int fact(int n) { return n <= 1 ? 1 : n * fact(n - 1); } }"
        compilationError="Main.java:3: error: ';' expected"
      />
    );

    await waitFor(() => {
      expect(screen.getByText('ASTROCODE AI')).toBeInTheDocument();
      expect(screen.getByTestId('ai-selection-preview')).toHaveTextContent('int fact(int n)');
      expect(screen.getByText(/Compiler error attached/i)).toBeInTheDocument();
    });

    // Quick action: Explain selection -> shows loading indicator while awaiting backend LLM
    fireEvent.click(screen.getByRole('button', { name: 'Explain selection' }));
    expect(screen.getByTestId('ai-loading-indicator')).toBeInTheDocument();
    expect(sendSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        projectId: 'proj-1',
        actionType: 'EXPLAIN_CODE',
        language: 'java',
        fileName: 'Main.java',
        selectedCode: 'int fact(int n) { return n <= 1 ? 1 : n * fact(n - 1); }',
        compilationError: "Main.java:3: error: ';' expected",
      })
    );

    await act(async () => {
      resolvePending?.({
        conversationId: 'conv-new',
        title: 'Explain selected code — Main.java',
        userMessage: {
          id: 'u1',
          role: 'USER',
          actionType: 'EXPLAIN_CODE',
          content: 'Explain selected code',
          language: 'java',
          fileName: 'Main.java',
          selectionSnippet: 'int fact(int n)...',
          provider: null,
          model: null,
          latencyMs: null,
          createdAt: '2026-12-02T12:10:00Z',
        },
        assistantMessage: {
          id: 'a1',
          role: 'ASSISTANT',
          actionType: 'EXPLAIN_CODE',
          content: 'Computes factorial recursively in O(n) time.',
          language: 'java',
          fileName: 'Main.java',
          selectionSnippet: null,
          provider: 'openai',
          model: 'gpt-4o-mini',
          latencyMs: 120,
          createdAt: '2026-12-02T12:10:01Z',
        },
      });
    });

    expect(screen.getByText('Computes factorial recursively in O(n) time.')).toBeInTheDocument();
    expect(screen.queryByTestId('ai-loading-indicator')).not.toBeInTheDocument();

    // Error state when provider is unavailable or credentials fail
    sendSpy.mockRejectedValueOnce(new Error('OpenAI rejected the configured API credentials (HTTP 401).'));
    fireEvent.click(screen.getByRole('button', { name: 'Find bugs' }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/rejected the configured API credentials/i);
    });
  });

  it('loads previous conversation history and deletes conversations', async () => {
    vi.spyOn(api, 'fetchAiConversationDetail').mockResolvedValue({
      id: 'conv-prev',
      projectId: 'proj-1',
      title: 'Find bugs — Solver.java',
      provider: 'openai',
      model: 'gpt-4o-mini',
      createdAt: '2026-12-02T12:00:00Z',
      updatedAt: '2026-12-02T12:01:00Z',
      messages: [
        {
          id: 'pm-1',
          role: 'USER',
          actionType: 'FIND_BUGS',
          content: 'Find bugs',
          language: 'java',
          fileName: 'Solver.java',
          selectionSnippet: null,
          provider: null,
          model: null,
          latencyMs: null,
          createdAt: '2026-12-02T12:00:00Z',
        },
        {
          id: 'pm-2',
          role: 'ASSISTANT',
          actionType: 'FIND_BUGS',
          content: 'Check null boundary in Solver.java.',
          language: 'java',
          fileName: 'Solver.java',
          selectionSnippet: null,
          provider: 'openai',
          model: 'gpt-4o-mini',
          latencyMs: 95,
          createdAt: '2026-12-02T12:00:01Z',
        },
      ],
    });
    const deleteSpy = vi.spyOn(api, 'deleteAiConversation').mockResolvedValue();

    render(<AiAssistantPanel projectId="proj-1" fileName="Solver.java" language="java" />);

    const historyBtn = await screen.findByRole('button', { name: /Toggle AI history/i });
    fireEvent.click(historyBtn);

    fireEvent.click(screen.getByRole('button', { name: 'Find bugs — Solver.java' }));
    await waitFor(() => {
      expect(screen.getByText('Check null boundary in Solver.java.')).toBeInTheDocument();
    });

    fireEvent.click(historyBtn);
    fireEvent.click(screen.getByRole('button', { name: /Delete conversation Find bugs/i }));
    await waitFor(() => {
      expect(deleteSpy).toHaveBeenCalledWith('conv-prev');
    });
  });

  it('shows friendly HTTP 429/503 messages with Retry, prevents duplicates, and supports Cancel', async () => {
    const raw429 = new AxiosError(
      'Request failed with status code 429',
      'ERR_BAD_REQUEST',
      undefined,
      undefined,
      {
        status: 429,
        statusText: 'Too Many Requests',
        headers: { 'retry-after': '12' },
        config: { headers: new AxiosHeaders() },
        data: {},
      },
    );

    const sendSpy = vi
      .spyOn(api, 'sendAiChat')
      .mockRejectedValueOnce(raw429)
      .mockResolvedValueOnce({
        conversationId: 'conv-recovered',
        title: 'Explain code',
        fallbackUsed: true,
        retryCount: 1,
        userMinuteRemaining: 13,
        userDailyRemaining: 98,
        userDailyLimit: 100,
        userMessage: {
          id: 'u-rec',
          role: 'USER',
          actionType: 'CHAT',
          content: 'Why did this fail?',
          language: 'java',
          fileName: 'Main.java',
          selectionSnippet: null,
          provider: null,
          model: null,
          latencyMs: null,
          createdAt: '2026-12-09T10:00:00Z',
        },
        assistantMessage: {
          id: 'a-rec',
          role: 'ASSISTANT',
          actionType: 'CHAT',
          content: 'Recovered via free-tier fallback model.',
          language: 'java',
          fileName: 'Main.java',
          selectionSnippet: null,
          provider: 'gemini',
          model: 'gemini-3.1-flash-lite',
          latencyMs: 88,
          createdAt: '2026-12-09T10:00:01Z',
        },
      });

    render(<AiAssistantPanel projectId="proj-1" fileName="Main.java" language="java" />);

    await waitFor(() => {
      expect(screen.getByTestId('ai-quota-status')).toHaveTextContent('14/15');
    });

    // Trigger 429 -> displays human-readable message (no raw Axios status error) + Retry button
    fireEvent.change(screen.getByLabelText(/AI assistant prompt/i), {
      target: { value: 'Why did this fail?' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Send AI prompt/i }));

    await waitFor(() => {
      const alert = screen.getByRole('alert');
      expect(alert).toHaveTextContent(/wait 12 seconds before retrying/i);
      expect(alert).not.toHaveTextContent(/Request failed with status code/i);
      expect(screen.getByRole('button', { name: /Retry AI request/i })).toBeInTheDocument();
    });

    // Click Retry -> recovers via fallback model & updates remaining quota
    fireEvent.click(screen.getByRole('button', { name: /Retry AI request/i }));
    await waitFor(() => {
      expect(screen.getByText('Recovered via free-tier fallback model.')).toBeInTheDocument();
      expect(screen.getByText('fallback')).toBeInTheDocument();
      expect(screen.getByTestId('ai-quota-status')).toHaveTextContent('13/15');
    });

    // Rapid duplicate submit & Cancel flow
    sendSpy.mockImplementation(() => new Promise(() => undefined));
    const abortSpy = vi.spyOn(api, 'abortPendingAiChat').mockReturnValue(true);

    const input = screen.getByLabelText(/AI assistant prompt/i);
    fireEvent.change(input, { target: { value: 'Slow pending prompt' } });
    fireEvent.click(screen.getByRole('button', { name: /Send AI prompt/i }));
    // Second rapid click while loading must not invoke sendAiChat again
    fireEvent.click(screen.getByRole('button', { name: /Send AI prompt/i }));
    expect(sendSpy).toHaveBeenCalledTimes(3);

    fireEvent.click(screen.getByRole('button', { name: /Cancel AI request/i }));
    expect(abortSpy).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('ai-loading-indicator')).not.toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(/AI request cancelled/i);
  });
});
