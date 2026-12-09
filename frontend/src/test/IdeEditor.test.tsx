import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { formatCodeByLanguage } from '../lib/codeUtils';
import * as api from '../lib/api';
import { useAppStore } from '../store/useAppStore';
import { useAuthStore } from '../store/useAuthStore';
import { useProjectStore } from '../store/useProjectStore';
import type { ProjectFileNode, ProjectMember, ProjectSummary } from '../types/api';

vi.mock('@monaco-editor/react', () => ({
  default: ({
    path,
    value,
    language,
    theme,
    options,
    onChange,
  }: {
    path?: string;
    value?: string;
    language?: string;
    theme?: string;
    options?: { readOnly?: boolean; minimap?: { enabled?: boolean } };
    onChange?: (val: string) => void;
  }) => (
    <textarea
      data-testid="monaco-mock"
      data-path={path}
      data-language={language}
      data-theme={theme}
      data-readonly={String(Boolean(options?.readOnly))}
      data-minimap={String(Boolean(options?.minimap?.enabled))}
      value={value ?? ''}
      onChange={(e) => onChange?.(e.target.value)}
    />
  ),
}));

const sampleUser = {
  id: '11111111-1111-1111-1111-111111111111',
  username: 'alice_dev',
  email: 'alice@devsync.dev',
  fullName: 'Alice Mercer',
  bio: null,
  avatarUrl: null,
  roles: ['USER'],
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-01T00:00:00Z',
};

const sampleProject: ProjectSummary = {
  id: 'cccc3333-3333-3333-3333-333333333333',
  name: 'Polyglot IDE Lab',
  description: 'Multi-file Monaco test project',
  defaultLanguage: 'java',
  ownerId: sampleUser.id,
  ownerUsername: sampleUser.username,
  currentUserRole: 'OWNER',
  memberCount: 1,
  fileCount: 5,
  lastOpenedAt: '2026-12-02T01:00:00Z',
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-02T01:00:00Z',
};

const sampleMembers: ProjectMember[] = [
  {
    id: 'm1',
    userId: sampleUser.id,
    username: 'alice_dev',
    email: 'alice@devsync.dev',
    fullName: 'Alice Mercer',
    role: 'OWNER',
    joinedAt: '2026-12-01T00:00:00Z',
  },
];

const initialFiles: ProjectFileNode[] = [
  {
    id: 'dir-src',
    projectId: sampleProject.id,
    parentId: null,
    name: 'src',
    nodeType: 'FOLDER',
    language: null,
    content: '',
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
  },
  {
    id: 'file-java',
    projectId: sampleProject.id,
    parentId: 'dir-src',
    name: 'Main.java',
    nodeType: 'FILE',
    language: 'java',
    content: 'public class Main {\npublic static void main(String[] args) {\nSystem.out.println("Hi");\n}\n}',
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
  },
  {
    id: 'file-py',
    projectId: sampleProject.id,
    parentId: 'dir-src',
    name: 'solver.py',
    nodeType: 'FILE',
    language: 'python',
    content: 'def solve():\n    return 42\n',
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
  },
  {
    id: 'file-c',
    projectId: sampleProject.id,
    parentId: null,
    name: 'fast.c',
    nodeType: 'FILE',
    language: 'c',
    content: '#include <stdio.h>\nint main() { return 0; }\n',
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
  },
  {
    id: 'file-cpp',
    projectId: sampleProject.id,
    parentId: null,
    name: 'graph.cpp',
    nodeType: 'FILE',
    language: 'cpp',
    content: '#include <iostream>\nint main() { return 0; }\n',
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
  },
];

describe('ASTROCODE Phase 4 Monaco IDE Environment', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.sessionStorage.clear();
    window.history.pushState({}, '', `/projects/${sampleProject.id}`);

    vi.spyOn(api, 'fetchBackendHealth').mockResolvedValue({
      status: 'UP',
      service: 'astrocode-backend',
      version: '0.1.0',
      database: 'UP',
      timestamp: '2026-12-02T00:00:00Z',
    });
    vi.spyOn(api, 'refreshSession').mockRejectedValue(new Error('No session'));
    vi.spyOn(api, 'fetchExecutionHistory').mockResolvedValue([]);
    vi.spyOn(api, 'fetchAiStatus').mockResolvedValue({
      provider: 'mock',
      model: 'astrocode-local-advisor',
      externalConfigured: false,
      rateLimitPerMinute: 10,
      maxCodeBytes: 32768,
    });
    vi.spyOn(api, 'fetchAiConversations').mockResolvedValue([]);

    useAppStore.setState({
      sidebarCollapsed: false,
      editorTheme: 'vs-dark',
      editorFontSize: 13,
      minimapEnabled: true,
      autoSaveEnabled: true,
      health: null,
      healthLoading: false,
      healthError: null,
    });
    useAuthStore.setState({
      user: sampleUser,
      accessToken: 'jwt-token-123',
      isAuthenticated: true,
      isInitializing: false,
      loading: false,
      error: null,
      fieldErrors: {},
    });
    useProjectStore.getState().resetProjectState();
  });

  it('supports multiple tabs, preserves edits across tab switches, saves to backend, and restores after browser reload', async () => {
    // Simulated backend persistence store
    const serverFiles = initialFiles.map((f) => ({ ...f }));
    vi.spyOn(api, 'fetchProjectDetail').mockImplementation(async () => ({
      project: sampleProject,
      members: sampleMembers,
      files: serverFiles.map((f) => ({ ...f })),
    }));
    const updateFileSpy = vi.spyOn(api, 'updateProjectFile').mockImplementation(async (fileId, payload) => {
      const target = serverFiles.find((f) => f.id === fileId)!;
      if (payload.content !== undefined) target.content = payload.content;
      if (payload.language !== undefined) target.language = payload.language;
      if (payload.name !== undefined) target.name = payload.name;
      target.updatedAt = '2026-12-02T02:00:00Z';
      return { ...target };
    });

    const { unmount } = render(<App />);

    await waitFor(() => {
      expect(screen.getByTestId('monaco-mock')).toHaveValue(initialFiles[1].content);
    });

    // Open solver.py and fast.c as additional tabs
    fireEvent.click(screen.getByText('solver.py'));
    expect(screen.getByTestId('monaco-mock')).toHaveValue('def solve():\n    return 42\n');

    fireEvent.click(screen.getByText('fast.c'));
    expect(screen.getByTestId('monaco-mock')).toHaveValue(
      '#include <stdio.h>\nint main() { return 0; }\n',
    );

    // Edit fast.c and switch back to Main.java (auto-save flushes dirty tab on switch)
    fireEvent.change(screen.getByTestId('monaco-mock'), {
      target: { value: '#include <stdio.h>\nint main() { return 7; }\n' },
    });

    // Switch to Main.java tab, format it, and save via Ctrl+S
    const tablist = screen.getByRole('tablist', { name: /Open file tabs/i });
    expect(tablist).toHaveTextContent('Main.java');
    expect(tablist).toHaveTextContent('solver.py');
    expect(tablist).toHaveTextContent('fast.c');

    fireEvent.click(screen.getAllByText('Main.java')[0]);
    await waitFor(() => {
      expect(updateFileSpy).toHaveBeenCalledWith('file-c', {
        content: '#include <stdio.h>\nint main() { return 7; }\n',
      });
    });

    // Format Main.java and trigger Ctrl+S
    fireEvent.click(screen.getByRole('button', { name: /Format/i }));
    fireEvent.keyDown(window, { key: 's', ctrlKey: true });

    await waitFor(() => {
      expect(updateFileSpy).toHaveBeenCalledWith(
        'file-java',
        expect.objectContaining({
          content: expect.stringContaining('    public static void main'),
        }),
      );
    });

    // Close solver.py tab
    fireEvent.click(screen.getByRole('button', { name: /Close solver\.py/i }));
    expect(screen.getByRole('tablist', { name: /Open file tabs/i })).not.toHaveTextContent('solver.py');

    // Simulate browser refresh: unmount + reset store + re-render at same URL
    unmount();
    useProjectStore.getState().resetProjectState();
    render(<App />);

    await waitFor(() => {
      expect((screen.getByTestId('monaco-mock') as HTMLTextAreaElement).value).toContain(
        '    public static void main',
      );
    });
    // Both remaining open tabs (Main.java and fast.c) are restored from sessionStorage & backend
    expect(screen.getByRole('tablist', { name: /Open file tabs/i })).toHaveTextContent('fast.c');
    fireEvent.click(screen.getAllByText('fast.c')[0]);
    expect(screen.getByTestId('monaco-mock')).toHaveValue(
      '#include <stdio.h>\nint main() { return 7; }\n',
    );
  });

  it('renders top toolbar, sidebars, search, problems diagnostics, output, and theme/minimap controls', async () => {
    vi.spyOn(api, 'fetchProjectDetail').mockResolvedValue({
      project: sampleProject,
      members: sampleMembers,
      files: initialFiles,
    });
    vi.spyOn(api, 'fetchExecutionHistory').mockResolvedValue([]);
    vi.spyOn(api, 'executeCode').mockResolvedValue({
      id: 'exec-ide-1',
      projectId: sampleProject.id,
      fileId: 'file-java',
      language: 'java',
      statusId: 3,
      status: 'Accepted',
      stdout: 'Hi\n',
      stderr: '',
      compileOutput: '',
      executionTime: '0.020',
      memoryUsageKb: 10240,
      timedOut: false,
      createdAt: '2026-12-02T01:00:00Z',
    });

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('Polyglot IDE Lab')).toBeInTheDocument();
      expect(screen.getByText('ASTROCODE AI')).toBeInTheDocument();
    });

    // Theme & minimap toggles
    const editor = screen.getByTestId('monaco-mock');
    expect(editor).toHaveAttribute('data-theme', 'vs-dark');
    expect(editor).toHaveAttribute('data-minimap', 'true');

    fireEvent.click(screen.getByRole('button', { name: /Dark/i }));
    expect(screen.getByTestId('monaco-mock')).toHaveAttribute('data-theme', 'light');

    fireEvent.click(screen.getByRole('button', { name: /Minimap/i }));
    expect(screen.getByTestId('monaco-mock')).toHaveAttribute('data-minimap', 'false');

    // Left sidebar: Search across files
    fireEvent.click(screen.getByRole('button', { name: /^Search$/i }));
    fireEvent.change(screen.getByLabelText(/Search in project files/i), {
      target: { value: 'return 42' },
    });
    expect(screen.getByText(/src \/ solver\.py/i)).toBeInTheDocument();

    vi.spyOn(api, 'sendAiChat').mockResolvedValue({
      conversationId: 'conv-1',
      title: 'Explain this class',
      userMessage: {
        id: 'm1',
        role: 'USER',
        actionType: 'CHAT',
        content: 'Explain this class',
        language: 'java',
        fileName: 'Main.java',
        selectionSnippet: null,
        provider: null,
        model: null,
        latencyMs: null,
        createdAt: '2026-12-02T17:00:00Z',
      },
      assistantMessage: {
        id: 'm2',
        role: 'ASSISTANT',
        actionType: 'CHAT',
        content: 'Main class prints Hello World.',
        language: 'java',
        fileName: 'Main.java',
        selectionSnippet: null,
        provider: 'mock',
        model: 'astrocode-local-advisor',
        latencyMs: 5,
        createdAt: '2026-12-02T17:00:01Z',
      },
    });

    // Right sidebar: AI Assistant & Team info
    fireEvent.change(screen.getByLabelText(/AI assistant prompt/i), {
      target: { value: 'Explain this class' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Send AI prompt/i }));
    await waitFor(() => {
      expect(screen.getByText('Main class prints Hello World.')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Team \(1\)/i }));
    expect(screen.getByText(/Alice Mercer \(You\)/i)).toBeInTheDocument();

    // Run button switches bottom panel to Output
    fireEvent.click(screen.getByRole('button', { name: /^Run$/i }));
    await waitFor(() => {
      expect(screen.getByText('Accepted')).toBeInTheDocument();
    });
    expect(screen.getAllByText(/Execution Output/i).length).toBeGreaterThanOrEqual(1);

    // Problems detection on unmatched brace
    fireEvent.change(screen.getByTestId('monaco-mock'), {
      target: { value: 'public class Main { {' },
    });
    expect(screen.getByText(/Problems: 1/i)).toBeInTheDocument();
    fireEvent.click(screen.getByText(/Problems: 1/i));
    expect(screen.getByText(/Unclosed '\{'/i)).toBeInTheDocument();

    // Resizable separators present
    expect(screen.getByRole('separator', { name: /Resize left sidebar/i })).toBeInTheDocument();
    expect(screen.getByRole('separator', { name: /Resize right sidebar/i })).toBeInTheDocument();
    expect(screen.getByRole('separator', { name: /Resize bottom panel/i })).toBeInTheDocument();
  });

  it('formats Java and JSON code cleanly with formatCodeByLanguage', () => {
    const rawJava = 'public class Demo{\nint x=1;\n}';
    expect(formatCodeByLanguage(rawJava, 'java')).toBe(
      'public class Demo{\n    int x=1;\n}\n',
    );
    expect(formatCodeByLanguage('{"a":1,"b":[2]}', 'json')).toBe(
      '{\n  "a": 1,\n  "b": [\n    2\n  ]\n}\n',
    );
  });
});
