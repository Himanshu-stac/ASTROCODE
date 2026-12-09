import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import * as api from '../lib/api';
import { useAppStore } from '../store/useAppStore';
import { useAuthStore } from '../store/useAuthStore';
import { useProjectStore } from '../store/useProjectStore';
import type { ExecutionResult, ProjectFileNode, ProjectMember, ProjectSummary } from '../types/api';

vi.mock('@monaco-editor/react', () => ({
  default: ({ value, options, onChange }: { value?: string; options?: { readOnly?: boolean }; onChange?: (v: string) => void }) => (
    <textarea
      data-testid="monaco-mock"
      data-readonly={String(Boolean(options?.readOnly))}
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
  id: 'dddd4444-4444-4444-4444-444444444444',
  name: 'OnlineCompiler Runner Lab',
  description: 'Execution testing',
  defaultLanguage: 'java',
  ownerId: sampleUser.id,
  ownerUsername: sampleUser.username,
  currentUserRole: 'OWNER',
  memberCount: 1,
  fileCount: 2,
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

const javaFile: ProjectFileNode = {
  id: 'exec-java-1',
  projectId: sampleProject.id,
  parentId: null,
  name: 'Main.java',
  nodeType: 'FILE',
  language: 'java',
  content: 'public class Main { public static void main(String[] a) { System.out.println("OK"); } }',
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-01T00:00:00Z',
};

const pythonFile: ProjectFileNode = {
  id: 'exec-py-1',
  projectId: sampleProject.id,
  parentId: null,
  name: 'loop.py',
  nodeType: 'FILE',
  language: 'python',
  content: 'while True:\n    pass\n',
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-01T00:00:00Z',
};

describe('ASTROCODE OnlineCompiler.io Code Execution UI', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.history.pushState({}, '', `/projects/${sampleProject.id}`);

    vi.spyOn(api, 'fetchBackendHealth').mockResolvedValue({
      status: 'UP',
      service: 'astrocode-backend',
      version: '0.1.0',
      database: 'UP',
      timestamp: '2026-12-02T00:00:00Z',
    });
    vi.spyOn(api, 'refreshSession').mockRejectedValue(new Error('No session'));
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
      autoSaveEnabled: false,
    });
    useAuthStore.setState({
      user: sampleUser,
      accessToken: 'jwt-exec-123',
      isAuthenticated: true,
      isInitializing: false,
      loading: false,
      error: null,
      fieldErrors: {},
    });
    useProjectStore.getState().resetProjectState();
  });

  it('submits code with custom stdin, displays OnlineCompiler.io metrics/stdout, loads history, and clears output', async () => {
    const pastRun: ExecutionResult = {
      id: 'hist-1',
      projectId: sampleProject.id,
      fileId: javaFile.id,
      language: 'java',
      statusId: 6,
      status: 'Compilation Error',
      stdout: null,
      stderr: null,
      compileOutput: "Main.java:1: error: ';' expected",
      executionTime: '0.011',
      memoryUsageKb: 9200,
      timedOut: false,
      createdAt: '2026-12-02T00:30:00Z',
    };

    vi.spyOn(api, 'fetchProjectDetail').mockResolvedValue({
      project: sampleProject,
      members: sampleMembers,
      files: [javaFile, pythonFile],
    });
    vi.spyOn(api, 'fetchExecutionHistory').mockResolvedValue([pastRun]);

    const execSpy = vi.spyOn(api, 'executeCode').mockResolvedValue({
      id: 'run-new-1',
      projectId: sampleProject.id,
      fileId: javaFile.id,
      language: 'java',
      statusId: 3,
      status: 'Accepted',
      stdout: 'Hello ASTROCODE\n',
      stderr: '',
      compileOutput: '',
      executionTime: '0.038',
      memoryUsageKb: 16200,
      timedOut: false,
      createdAt: '2026-12-02T01:00:00Z',
    });

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('OnlineCompiler Runner Lab')).toBeInTheDocument();
    });

    // Switch bottom panel to Output and enter custom stdin
    fireEvent.click(screen.getByRole('button', { name: /^Output$/i }));
    fireEvent.change(screen.getByLabelText(/Custom Input \(stdin\)/i), {
      target: { value: 'ASTROCODE' },
    });

    // Click Run button in toolbar
    fireEvent.click(screen.getByRole('button', { name: /^Run$/i }));

    await waitFor(() => {
      expect(execSpy).toHaveBeenCalledWith({
        projectId: sampleProject.id,
        fileId: javaFile.id,
        language: 'java',
        sourceCode: javaFile.content,
        stdin: 'ASTROCODE',
      });
      expect(screen.getByText('Accepted')).toBeInTheDocument();
      expect(screen.getByText('Hello ASTROCODE')).toBeInTheDocument();
      expect(screen.getByText('0.038s')).toBeInTheDocument();
      expect(screen.getByText('16200 KB')).toBeInTheDocument();
    });

    // Open Execution History and inspect prior compilation error record
    fireEvent.click(screen.getByRole('button', { name: /History \(2\)/i }));
    fireEvent.click(screen.getByText('Compilation Error'));
    expect(screen.getByText(/Main\.java:1: error: ';' expected/i)).toBeInTheDocument();

    // Clear Output
    fireEvent.click(screen.getByRole('button', { name: /Clear output/i }));
    expect(screen.queryByText(/Main\.java:1: error/i)).not.toBeInTheDocument();
  });

  it('displays timeout feedback on infinite loop and prevents empty source submission', async () => {
    vi.spyOn(api, 'fetchProjectDetail').mockResolvedValue({
      project: sampleProject,
      members: sampleMembers,
      files: [javaFile, pythonFile],
    });
    vi.spyOn(api, 'fetchExecutionHistory').mockResolvedValue([]);

    const execSpy = vi.spyOn(api, 'executeCode').mockResolvedValue({
      id: 'run-timeout-1',
      projectId: sampleProject.id,
      fileId: pythonFile.id,
      language: 'python',
      statusId: 5,
      status: 'Time Limit Exceeded',
      stdout: '',
      stderr: 'Time limit exceeded',
      compileOutput: '',
      executionTime: '5.002',
      memoryUsageKb: 14000,
      timedOut: true,
      createdAt: '2026-12-02T01:05:00Z',
    });

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('loop.py')).toBeInTheDocument();
    });

    // Select Python infinite-loop file and Run
    fireEvent.click(screen.getByText('loop.py'));
    fireEvent.click(screen.getByRole('button', { name: /^Run$/i }));

    await waitFor(() => {
      expect(screen.getByText(/Execution timed out/i)).toBeInTheDocument();
      expect(screen.getByText('Time Limit Exceeded')).toBeInTheDocument();
    });

    // Empty source guard prevents API call
    fireEvent.change(screen.getByTestId('monaco-mock'), { target: { value: '   ' } });
    fireEvent.click(screen.getByRole('button', { name: /^Run$/i }));

    expect(screen.getByText(/Source code must not be empty/i)).toBeInTheDocument();
    expect(execSpy).toHaveBeenCalledTimes(1);
  });
});
