import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { FileExplorer } from '../components/project/FileExplorer';
import * as api from '../lib/api';
import { useAppStore } from '../store/useAppStore';
import { useAuthStore } from '../store/useAuthStore';
import { useProjectStore } from '../store/useProjectStore';
import type { ProjectFileNode, ProjectMember, ProjectSummary } from '../types/api';

vi.mock('@monaco-editor/react', () => ({
  default: ({ value, options }: { value?: string; options?: { readOnly?: boolean } }) => (
    <pre data-testid="monaco-mock" data-readonly={String(Boolean(options?.readOnly))}>
      {value}
    </pre>
  ),
}));

const sampleUser = {
  id: '11111111-1111-1111-1111-111111111111',
  username: 'alice_dev',
  email: 'alice@devsync.dev',
  fullName: 'Alice Mercer',
  bio: 'Distributed systems engineer',
  avatarUrl: null,
  roles: ['USER'],
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-01T00:00:00Z',
};

const sampleProject: ProjectSummary = {
  id: 'aaaa1111-1111-1111-1111-111111111111',
  name: 'Realtime Sync Engine',
  description: 'CRDT document sync workspace',
  defaultLanguage: 'java',
  ownerId: sampleUser.id,
  ownerUsername: sampleUser.username,
  currentUserRole: 'OWNER',
  memberCount: 2,
  fileCount: 9,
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
  {
    id: 'm2',
    userId: '22222222-2222-2222-2222-222222222222',
    username: 'bob_dev',
    email: 'bob@devsync.dev',
    fullName: 'Bob Builder',
    role: 'EDITOR',
    joinedAt: '2026-12-01T01:00:00Z',
  },
];

const polyglotFiles: ProjectFileNode[] = [
  {
    id: 'f-src',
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
    id: 'f-nested',
    projectId: sampleProject.id,
    parentId: 'f-src',
    name: 'nested',
    nodeType: 'FOLDER',
    language: null,
    content: '',
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
  },
  {
    id: 'f-java',
    projectId: sampleProject.id,
    parentId: 'f-nested',
    name: 'Main.java',
    nodeType: 'FILE',
    language: 'java',
    content: 'class Main {}',
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
  },
  {
    id: 'f-py',
    projectId: sampleProject.id,
    parentId: 'f-src',
    name: 'worker.py',
    nodeType: 'FILE',
    language: 'python',
    content: 'print(1)',
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
  },
  {
    id: 'f-c',
    projectId: sampleProject.id,
    parentId: null,
    name: 'fast.c',
    nodeType: 'FILE',
    language: 'c',
    content: 'int main(){}',
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
  },
  {
    id: 'f-cpp',
    projectId: sampleProject.id,
    parentId: null,
    name: 'engine.cpp',
    nodeType: 'FILE',
    language: 'cpp',
    content: 'int main(){}',
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
  },
  {
    id: 'f-js',
    projectId: sampleProject.id,
    parentId: null,
    name: 'app.js',
    nodeType: 'FILE',
    language: 'javascript',
    content: 'console.log(1)',
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
  },
  {
    id: 'f-ts',
    projectId: sampleProject.id,
    parentId: null,
    name: 'types.ts',
    nodeType: 'FILE',
    language: 'typescript',
    content: 'export type ID = string;',
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
  },
  {
    id: 'f-json',
    projectId: sampleProject.id,
    parentId: null,
    name: 'package.json',
    nodeType: 'FILE',
    language: 'json',
    content: '{}',
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
  },
  {
    id: 'f-md',
    projectId: sampleProject.id,
    parentId: null,
    name: 'README.md',
    nodeType: 'FILE',
    language: 'markdown',
    content: '# Readme',
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
  },
];

describe('ASTROCODE Dashboard & File Explorer', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.history.pushState({}, '', '/dashboard');
    vi.spyOn(api, 'fetchBackendHealth').mockResolvedValue({
      status: 'UP',
      service: 'astrocode-backend',
      version: '0.1.0',
      database: 'UP',
      timestamp: '2026-12-02T00:00:00Z',
    });
    vi.spyOn(api, 'refreshSession').mockRejectedValue(new Error('No session'));
    vi.spyOn(api, 'fetchRooms').mockResolvedValue([]);
    vi.spyOn(api, 'fetchInterviews').mockResolvedValue([]);
    vi.spyOn(api, 'fetchNotifications').mockResolvedValue({
      items: [],
      unreadCount: 0,
      page: 0,
      size: 15,
      totalItems: 0,
      totalPages: 0,
    });
    vi.spyOn(api, 'fetchExecutionHistory').mockResolvedValue([]);
    vi.spyOn(api, 'fetchAiStatus').mockResolvedValue({
      provider: 'mock',
      model: 'astrocode-local-advisor',
      externalConfigured: false,
      rateLimitPerMinute: 10,
      maxCodeBytes: 32768,
    });
    vi.spyOn(api, 'fetchAiConversations').mockResolvedValue([]);
    vi.spyOn(api, 'fetchGitHubStatus').mockResolvedValue({
      oauthConfigured: true,
      connected: false,
      status: 'DISCONNECTED',
      githubUsername: null,
      avatarUrl: null,
      profileUrl: null,
      scopes: null,
      connectedAt: null,
    });

    useAppStore.setState({
      sidebarCollapsed: false,
      editorTheme: 'vs-dark',
      editorFontSize: 13,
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

  it('renders dashboard sections, searches projects, creates, renames, and deletes projects via real APIs', async () => {
    const fetchSpy = vi.spyOn(api, 'fetchProjects').mockResolvedValue([sampleProject]);
    const createSpy = vi.spyOn(api, 'createProject').mockResolvedValue({
      ...sampleProject,
      id: 'bbbb2222-2222-2222-2222-222222222222',
      name: 'New Python Lab',
      defaultLanguage: 'python',
    });
    const detailSpy = vi.spyOn(api, 'fetchProjectDetail').mockResolvedValue({
      project: {
        ...sampleProject,
        id: 'bbbb2222-2222-2222-2222-222222222222',
        name: 'New Python Lab',
        defaultLanguage: 'python',
      },
      members: sampleMembers,
      files: polyglotFiles,
    });
    const renameSpy = vi.spyOn(api, 'updateProject').mockResolvedValue({
      ...sampleProject,
      name: 'Renamed Engine',
    });
    const deleteSpy = vi.spyOn(api, 'deleteProject').mockResolvedValue();

    render(<App />);

    // Welcome, Recent Projects, Project Directory, Search, Profile & Settings nav
    await waitFor(() => {
      expect(screen.getByText(/Welcome back, Alice Mercer/i)).toBeInTheDocument();
      expect(screen.getAllByText('Realtime Sync Engine').length).toBeGreaterThanOrEqual(1);
    });
    expect(screen.getAllByRole('button', { name: /Join Coding Room/i }).length).toBeGreaterThanOrEqual(1);

    // Search invokes backend GET /api/projects?search=...
    fireEvent.change(screen.getByLabelText(/Search projects/i), {
      target: { value: 'Sync' },
    });
    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith('Sync');
    });

    // Rename project via modal
    fireEvent.click(screen.getAllByRole('button', { name: /Rename Realtime Sync Engine/i })[0]);
    const renameInput = screen.getByLabelText(/Project Name/i);
    fireEvent.change(renameInput, { target: { value: 'Renamed Engine' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));

    await waitFor(() => {
      expect(renameSpy).toHaveBeenCalledWith(sampleProject.id, {
        name: 'Renamed Engine',
        description: 'CRDT document sync workspace',
        defaultLanguage: 'java',
      });
    });

    // Delete project via confirmation modal
    fireEvent.click(screen.getAllByRole('button', { name: /Delete Renamed Engine/i })[0]);
    fireEvent.click(screen.getAllByRole('button', { name: /^Delete Project$/i }).at(-1)!);
    await waitFor(() => {
      expect(deleteSpy).toHaveBeenCalledWith(sampleProject.id);
    });

    // Switch to User Profile & Settings tabs in sidebar
    fireEvent.click(screen.getByRole('button', { name: /User Profile/i }));
    expect(screen.getByText(/Distributed systems engineer/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Settings/i }));
    expect(screen.getByText(/Workspace Settings/i)).toBeInTheDocument();

    // Create Project flow navigates to /projects/:id
    fireEvent.click(screen.getAllByRole('button', { name: /Create Project/i })[0]);
    fireEvent.change(screen.getByLabelText(/Project Name/i), {
      target: { value: 'New Python Lab' },
    });
    fireEvent.change(screen.getByLabelText(/Default Language/i), {
      target: { value: 'python' },
    });
    fireEvent.click(screen.getAllByRole('button', { name: /^Create Project$/i }).at(-1)!);

    await waitFor(
      () => {
        expect(createSpy).toHaveBeenCalledWith({
          name: 'New Python Lab',
          description: undefined,
          defaultLanguage: 'python',
        });
        expect(detailSpy).toHaveBeenCalledWith('bbbb2222-2222-2222-2222-222222222222');
      },
      { timeout: 4000 },
    );
  });

  it('renders collapsible nested tree file explorer with icons for all 8 languages and file/folder CRUD', async () => {
    const onSelectFile = vi.fn();
    const onCreateNode = vi.fn().mockResolvedValue(undefined);
    const onRenameNode = vi.fn().mockResolvedValue(undefined);
    const onDeleteNode = vi.fn().mockResolvedValue(undefined);

    render(
      <FileExplorer
        files={polyglotFiles}
        selectedFileId="f-java"
        canEdit={true}
        onSelectFile={onSelectFile}
        onCreateNode={onCreateNode}
        onRenameNode={onRenameNode}
        onDeleteNode={onDeleteNode}
      />,
    );

    // Top-level 'src' is auto-expanded -> shows 'nested' and 'worker.py'
    expect(screen.getByText('src')).toBeInTheDocument();
    expect(screen.getByText('nested')).toBeInTheDocument();
    expect(screen.getByText('worker.py')).toBeInTheDocument();

    // Expand 'nested' folder to reveal Main.java
    expect(screen.queryByText('Main.java')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^nested$/i }));
    expect(screen.getByText('Main.java')).toBeInTheDocument();

    // Verify all 8 language icons render
    expect(screen.getByTestId('icon-java')).toBeInTheDocument();
    expect(screen.getByTestId('icon-python')).toBeInTheDocument();
    expect(screen.getByTestId('icon-c')).toBeInTheDocument();
    expect(screen.getByTestId('icon-cpp')).toBeInTheDocument();
    expect(screen.getByTestId('icon-javascript')).toBeInTheDocument();
    expect(screen.getByTestId('icon-typescript')).toBeInTheDocument();
    expect(screen.getByTestId('icon-json')).toBeInTheDocument();
    expect(screen.getByTestId('icon-markdown')).toBeInTheDocument();

    // Collapse 'src' hides 'nested'
    fireEvent.click(screen.getByRole('button', { name: /^src$/i }));
    expect(screen.queryByText('nested')).not.toBeInTheDocument();

    // Create nested folder inside 'src'
    fireEvent.click(screen.getByRole('button', { name: /New folder in src/i }));
    fireEvent.change(screen.getByLabelText(/New folder name/i), {
      target: { value: 'helpers' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^Add$/i }));

    await waitFor(() => {
      expect(onCreateNode).toHaveBeenCalledWith('f-src', 'FOLDER', 'helpers');
    });

    // Rename README.md
    fireEvent.click(screen.getByRole('button', { name: /Rename README\.md/i }));
    fireEvent.change(screen.getByLabelText(/Rename input for README\.md/i), {
      target: { value: 'DOCS.md' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));

    await waitFor(() => {
      expect(onRenameNode).toHaveBeenCalledWith('f-md', 'DOCS.md');
    });

    // Delete fast.c
    fireEvent.click(screen.getByRole('button', { name: /Delete fast\.c/i }));
    await waitFor(() => {
      expect(onDeleteNode).toHaveBeenCalledWith(expect.objectContaining({ id: 'f-c' }));
    });
  });

  it('enforces viewer read-only permissions and supports owner collaborator management', async () => {
    const viewerProject: ProjectSummary = {
      ...sampleProject,
      currentUserRole: 'VIEWER',
    };
    vi.spyOn(api, 'fetchProjectDetail').mockResolvedValueOnce({
      project: viewerProject,
      members: sampleMembers,
      files: polyglotFiles,
    });

    window.history.pushState({}, '', `/projects/${sampleProject.id}`);
    const { unmount } = render(<App />);

    await waitFor(() => {
      expect(screen.getByText(/Read-only \(Viewer\)/i)).toBeInTheDocument();
    });
    expect(screen.queryByRole('button', { name: /New root file/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Rename$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Delete$/i })).not.toBeInTheDocument();
    expect(screen.getByTestId('monaco-mock')).toHaveAttribute('data-readonly', 'true');

    unmount();

    // Now open as OWNER and send consent-based collaboration invitation
    useProjectStore.getState().resetProjectState();
    vi.spyOn(api, 'fetchProjectDetail').mockResolvedValueOnce({
      project: sampleProject,
      members: sampleMembers,
      files: polyglotFiles,
    });
    vi.spyOn(api, 'fetchProjectInvitations').mockResolvedValue({
      items: [],
      page: 0,
      size: 25,
      totalItems: 0,
      totalPages: 0,
    });
    const inviteSpy = vi.spyOn(api, 'createProjectInvitation').mockResolvedValue({
      id: 'inv-1',
      projectId: sampleProject.id,
      projectName: sampleProject.name,
      projectDescription: sampleProject.description,
      inviterUserId: '11111111-1111-1111-1111-111111111111',
      inviterUsername: 'alex_dev',
      inviterFullName: 'Alex Mercer',
      recipientUserId: '33333333-3333-3333-3333-333333333333',
      recipientUsername: 'carol_dev',
      recipientEmail: 'carol@astrocode.dev',
      requestedRole: 'VIEWER',
      status: 'PENDING',
      message: 'Review code',
      lastSentAt: '2026-12-02T01:30:00Z',
      createdAt: '2026-12-02T01:30:00Z',
      expiresAt: '2026-12-09T01:30:00Z',
      respondedAt: null,
      cancelledAt: null,
    });

    window.history.pushState({}, '', `/projects/${sampleProject.id}`);
    render(<App />);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Collaborators \(2\)/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Collaborators \(2\)/i }));
    fireEvent.change(screen.getByLabelText(/Collaborator email or username/i), {
      target: { value: 'carol_dev' },
    });
    fireEvent.change(screen.getByLabelText(/Collaborator role/i), {
      target: { value: 'VIEWER' },
    });
    fireEvent.change(screen.getByLabelText(/Optional invitation message/i), {
      target: { value: 'Review code' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Send Invitation/i }));

    await waitFor(() => {
      expect(inviteSpy).toHaveBeenCalledWith(sampleProject.id, {
        recipient: 'carol_dev',
        requestedRole: 'VIEWER',
        message: 'Review code',
      });
      expect(screen.getByText(/Pending Invitations \(1\)/i)).toBeInTheDocument();
      expect(screen.getByText('@carol_dev')).toBeInTheDocument();
      expect(screen.getByText(/Active Collaborators \(2\)/i)).toBeInTheDocument();
    });
  });
});
