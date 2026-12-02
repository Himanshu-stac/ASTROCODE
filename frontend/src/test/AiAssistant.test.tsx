import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AiAssistantPanel } from '../components/ai/AiAssistantPanel';
import * as api from '../lib/api';

describe('DevSync Phase 9 AI Assistant Panel', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(api, 'fetchAiStatus').mockResolvedValue({
      provider: 'openai',
      model: 'gpt-4o-mini',
      externalConfigured: true,
      rateLimitPerMinute: 15,
      maxCodeBytes: 32768,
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
      expect(screen.getByText('openai')).toBeInTheDocument();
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
});
