import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GitHubImportModal } from '../components/github/GitHubImportModal';
import { GitHubSettingsCard } from '../components/github/GitHubSettingsCard';
import { SourceControlPanel } from '../components/github/SourceControlPanel';
import * as api from '../lib/api';
import { GitHubCallbackPage } from '../pages/GitHubCallbackPage';

describe('ASTROCODE GitHub Integration UI', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('displays GitHub OAuth settings, revoked state prompt, and disconnect action', async () => {
    vi.spyOn(api, 'fetchGitHubStatus')
      .mockResolvedValueOnce({
        oauthConfigured: true,
        connected: false,
        status: 'REVOKED',
        githubUsername: 'octo-dev',
        avatarUrl: null,
        profileUrl: null,
        scopes: 'repo',
        connectedAt: '2026-12-02T10:00:00Z',
      })
      .mockResolvedValueOnce({
        oauthConfigured: true,
        connected: true,
        status: 'CONNECTED',
        githubUsername: 'octo-dev',
        avatarUrl: null,
        profileUrl: 'https://github.com/octo-dev',
        scopes: 'repo',
        connectedAt: '2026-12-02T10:05:00Z',
      })
      .mockResolvedValueOnce({
        oauthConfigured: true,
        connected: false,
        status: 'DISCONNECTED',
        githubUsername: null,
        avatarUrl: null,
        profileUrl: null,
        scopes: null,
        connectedAt: null,
      });
    const disconnectSpy = vi.spyOn(api, 'disconnectGitHub').mockResolvedValue();

    const { unmount } = render(
      <MemoryRouter>
        <GitHubSettingsCard />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText(/authorization expired or was revoked/i)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Reconnect GitHub/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Refresh Status/i }));
    await waitFor(() => {
      expect(screen.getByText(/Connected as @octo-dev/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Disconnect GitHub/i }));
    await waitFor(() => {
      expect(disconnectSpy).toHaveBeenCalledTimes(1);
      expect(screen.getByRole('button', { name: /Connect GitHub/i })).toBeInTheDocument();
    });

    unmount();
    vi.spyOn(api, 'completeGitHubOAuthCallback').mockResolvedValue({
      oauthConfigured: true,
      connected: true,
      status: 'CONNECTED',
      githubUsername: 'octo-dev',
      avatarUrl: null,
      profileUrl: null,
      scopes: 'repo',
      connectedAt: '2026-12-02T10:00:00Z',
    });
    render(
      <MemoryRouter initialEntries={['/github/callback?code=abc&state=xyz']}>
        <Routes>
          <Route path="/github/callback" element={<GitHubCallbackPage />} />
          <Route path="/dashboard" element={<div>Dashboard Redirect</div>} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText(/Connected GitHub account @octo-dev/i)).toBeInTheDocument();
    });
  });

  it('completes OAuth callback route cleanly without exposing secrets', async () => {
    const callbackSpy = vi.spyOn(api, 'completeGitHubOAuthCallback').mockResolvedValue({
      oauthConfigured: true,
      connected: true,
      status: 'CONNECTED',
      githubUsername: 'octo-dev',
      avatarUrl: null,
      profileUrl: null,
      scopes: 'repo',
      connectedAt: '2026-12-02T10:00:00Z',
    });

    render(
      <MemoryRouter initialEntries={['/github/callback?code=gh_code_1&state=csrf_state_1']}>
        <Routes>
          <Route path="/github/callback" element={<GitHubCallbackPage />} />
          <Route path="/dashboard" element={<div>Dashboard Landing</div>} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(callbackSpy).toHaveBeenCalledWith('gh_code_1', 'csrf_state_1');
      expect(screen.getByText(/Connected GitHub account @octo-dev/i)).toBeInTheDocument();
    });
  });

  it('browses GitHub repository files, previews content, and imports into ASTROCODE', async () => {
    vi.spyOn(api, 'fetchGitHubRepositories').mockResolvedValue([
      {
        id: 77,
        name: 'algo-kit',
        fullName: 'octo-dev/algo-kit',
        owner: 'octo-dev',
        description: 'Algorithm helpers',
        isPrivate: false,
        defaultBranch: 'main',
        language: 'Java',
        htmlUrl: 'https://github.com/octo-dev/algo-kit',
        updatedAt: '2026-12-02T10:00:00Z',
      },
    ]);
    vi.spyOn(api, 'fetchGitHubBranches').mockResolvedValue([
      { name: 'main', commitSha: 'abc1234', isProtected: false },
    ]);
    vi.spyOn(api, 'fetchGitHubTree').mockResolvedValue([
      { path: 'src/Main.java', type: 'blob', size: 42, sha: 'blob1' },
    ]);
    vi.spyOn(api, 'previewGitHubFile').mockResolvedValue({
      path: 'src/Main.java',
      branch: 'main',
      sha: 'blob1',
      size: 42,
      content: 'class Main { int ok = 1; }',
      language: 'java',
    });
    const importSpy = vi.spyOn(api, 'importGitHubRepository').mockResolvedValue({
      project: {
        id: 'proj-gh-1',
        name: 'algo-kit',
        description: 'Algorithm helpers',
        defaultLanguage: 'java',
        ownerId: 'u1',
        ownerUsername: 'alice',
        currentUserRole: 'OWNER',
        memberCount: 1,
        fileCount: 2,
        lastOpenedAt: '2026-12-02T10:00:00Z',
        createdAt: '2026-12-02T10:00:00Z',
        updatedAt: '2026-12-02T10:00:00Z',
      },
      link: {
        projectId: 'proj-gh-1',
        repoFullName: 'octo-dev/algo-kit',
        repoOwner: 'octo-dev',
        repoName: 'algo-kit',
        defaultBranch: 'main',
        activeBranch: 'main',
        lastCommitSha: 'abc1234',
        lastSyncedAt: '2026-12-02T10:00:00Z',
      },
      importedFiles: 1,
    });
    const onImported = vi.fn();

    render(
      <MemoryRouter>
        <GitHubImportModal open onClose={vi.fn()} onImported={onImported} />
      </MemoryRouter>,
    );

    const repoBtn = await screen.findByRole('button', { name: /octo-dev\/algo-kit/i });
    fireEvent.click(repoBtn);

    const fileBtn = await screen.findByRole('button', { name: 'src/Main.java' });
    fireEvent.click(fileBtn);
    await waitFor(() => {
      expect(screen.getByText(/int ok = 1;/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Load into ASTROCODE/i }));
    await waitFor(() => {
      expect(importSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          owner: 'octo-dev',
          repo: 'algo-kit',
          branch: 'main',
        }),
      );
      expect(onImported).toHaveBeenCalled();
    });
  });

  it('renders source control panel with branch switch, commit history, and push action', async () => {
    vi.spyOn(api, 'fetchProjectGitHubState').mockResolvedValue({
      linked: true,
      connectionActive: true,
      link: {
        projectId: 'proj-gh-1',
        repoFullName: 'octo-dev/algo-kit',
        repoOwner: 'octo-dev',
        repoName: 'algo-kit',
        defaultBranch: 'main',
        activeBranch: 'main',
        lastCommitSha: 'abc123456789',
        lastSyncedAt: '2026-12-02T10:00:00Z',
      },
      branches: [
        { name: 'main', commitSha: 'abc123456789', isProtected: false },
        { name: 'dev', commitSha: 'def567890123', isProtected: false },
      ],
      commits: [
        {
          sha: 'abc123456789',
          shortSha: 'abc1234',
          message: 'Initial import commit',
          authorName: 'Octo Dev',
          authorLogin: 'octo-dev',
          authoredAt: '2026-12-02T10:00:00Z',
          htmlUrl: 'https://github.com/octo-dev/algo-kit/commit/abc1234',
        },
      ],
    });
    const branchSpy = vi.spyOn(api, 'switchProjectGitHubBranch').mockResolvedValue({
      linked: true,
      connectionActive: true,
      link: {
        projectId: 'proj-gh-1',
        repoFullName: 'octo-dev/algo-kit',
        repoOwner: 'octo-dev',
        repoName: 'algo-kit',
        defaultBranch: 'main',
        activeBranch: 'dev',
        lastCommitSha: 'def567890123',
        lastSyncedAt: '2026-12-02T10:02:00Z',
      },
      branches: [
        { name: 'main', commitSha: 'abc123456789', isProtected: false },
        { name: 'dev', commitSha: 'def567890123', isProtected: false },
      ],
      commits: [],
    });
    const pushSpy = vi.spyOn(api, 'pushProjectToGitHub').mockResolvedValue({
      commitSha: '999888777666',
      shortSha: '9998887',
      branch: 'dev',
      message: 'feat: push from source control',
      htmlUrl: 'https://github.com/octo-dev/algo-kit/commit/999888777666',
      filesCommitted: 1,
    });

    render(
      <MemoryRouter>
        <SourceControlPanel
          projectId="proj-gh-1"
          files={[
            {
              id: 'file-1',
              projectId: 'proj-gh-1',
              parentId: null,
              name: 'Main.java',
              nodeType: 'FILE',
              language: 'java',
              content: 'class Main {}',
              createdAt: '2026-12-02T10:00:00Z',
              updatedAt: '2026-12-02T10:00:00Z',
            },
          ]}
          draftContents={{ 'file-1': 'class Main { int x = 2; }' }}
          canEdit
        />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('octo-dev/algo-kit')).toBeInTheDocument();
      expect(screen.getByText('Initial import commit')).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/Active GitHub branch/i), {
      target: { value: 'dev' },
    });
    await waitFor(() => {
      expect(branchSpy).toHaveBeenCalledWith('proj-gh-1', 'dev');
    });

    fireEvent.change(screen.getByLabelText(/Commit message/i), {
      target: { value: 'feat: push from source control' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Commit & Push/i }));

    await waitFor(() => {
      expect(pushSpy).toHaveBeenCalledWith('proj-gh-1', {
        message: 'feat: push from source control',
        branch: 'dev',
        fileIds: ['file-1'],
      });
      expect(screen.getByText(/Pushed 9998887 to dev/i)).toBeInTheDocument();
    });
  });
});
