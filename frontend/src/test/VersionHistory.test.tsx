import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { VersionHistoryPanel } from '../components/version/VersionHistoryPanel';
import * as api from '../lib/api';
import type { VersionComparison, VersionSummary } from '../types/api';

const sampleVersions: VersionSummary[] = [
  {
    id: 'ver-2',
    projectId: 'proj-1',
    versionNumber: 2,
    description: 'Updated greeting',
    snapshotType: 'MANUAL',
    fullSnapshot: false,
    changedFilesCount: 1,
    contributorId: 'user-2',
    contributorUsername: 'bob',
    contributorName: 'Bob Dev',
    createdAt: '2026-12-02T11:30:00Z',
    changedFiles: [
      {
        fileId: 'file-1',
        filePath: 'src/Main.java',
        language: 'java',
        changeType: 'MODIFIED',
        additions: 1,
        deletions: 1,
      },
    ],
  },
  {
    id: 'ver-1',
    projectId: 'proj-1',
    versionNumber: 1,
    description: 'Initial baseline',
    snapshotType: 'MANUAL',
    fullSnapshot: true,
    changedFilesCount: 1,
    contributorId: 'user-1',
    contributorUsername: 'alice',
    contributorName: 'Alice Owner',
    createdAt: '2026-12-02T10:00:00Z',
    changedFiles: [
      {
        fileId: 'file-1',
        filePath: 'src/Main.java',
        language: 'java',
        changeType: 'ADDED',
        additions: 3,
        deletions: 0,
      },
    ],
  },
];

const sampleComparison: VersionComparison = {
  projectId: 'proj-1',
  baseVersionNumber: 1,
  baseLabel: 'v1 (Initial baseline)',
  targetVersionNumber: 2,
  targetLabel: 'v2 (Updated greeting)',
  totalAdditions: 1,
  totalDeletions: 1,
  files: [
    {
      filePath: 'src/Main.java',
      language: 'java',
      changeType: 'MODIFIED',
      additions: 1,
      deletions: 1,
      baseContent: 'System.out.println("Hello");\n',
      targetContent: 'System.out.println("Hello DevSync");\n',
      lines: [
        {
          kind: 'REMOVED',
          oldLineNumber: 1,
          newLineNumber: null,
          text: 'System.out.println("Hello");',
        },
        {
          kind: 'ADDED',
          oldLineNumber: null,
          newLineNumber: 1,
          text: 'System.out.println("Hello DevSync");',
        },
      ],
    },
  ],
};

describe('DevSync Phase 11 Version History UI', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('renders timeline details, creates a checkpoint, compares two versions, and restores', async () => {
    const newSnapshot: VersionSummary = {
      id: 'ver-3',
      projectId: 'proj-1',
      versionNumber: 3,
      description: 'Before refactor',
      snapshotType: 'MANUAL',
      fullSnapshot: false,
      changedFilesCount: 1,
      contributorId: 'user-1',
      contributorUsername: 'alice',
      contributorName: 'Alice Owner',
      createdAt: '2026-12-02T12:00:00Z',
      changedFiles: [
        {
          fileId: 'file-1',
          filePath: 'src/Main.java',
          language: 'java',
          changeType: 'MODIFIED',
          additions: 2,
          deletions: 0,
        },
      ],
    };

    const restoredAuditSnapshot: VersionSummary = {
      ...newSnapshot,
      id: 'ver-4',
      versionNumber: 4,
      description: 'Restored to v1',
      snapshotType: 'RESTORE',
    };

    const fetchSpy = vi
      .spyOn(api, 'fetchProjectVersions')
      .mockResolvedValueOnce(sampleVersions)
      .mockResolvedValueOnce([newSnapshot, ...sampleVersions])
      .mockResolvedValueOnce([restoredAuditSnapshot, newSnapshot, ...sampleVersions]);

    const createSpy = vi.spyOn(api, 'createProjectVersion').mockResolvedValue({
      created: true,
      version: newSnapshot,
    });

    const compareSpy = vi.spyOn(api, 'compareProjectVersions').mockResolvedValue(sampleComparison);

    const restoreSpy = vi.spyOn(api, 'restoreProjectVersion').mockResolvedValue({
      projectId: 'proj-1',
      restoredToVersionNumber: 1,
      restoredFilesCount: 1,
      deletedFilesCount: 0,
      restoreSnapshot: restoredAuditSnapshot,
      preRestoreSnapshot: null,
    });

    const onVersionRestored = vi.fn();

    render(
      <VersionHistoryPanel
        projectId="proj-1"
        canEdit
        onVersionRestored={onVersionRestored}
      />,
    );

    expect(await screen.findByText('v2')).toBeInTheDocument();
    expect(screen.getByText('Updated greeting')).toBeInTheDocument();
    expect(screen.getByText('@bob')).toBeInTheDocument();
    expect(screen.getByText('Delta')).toBeInTheDocument();
    expect(screen.getByText('Full')).toBeInTheDocument();
    expect(screen.getByText('src/Main.java')).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText(/Checkpoint description/i), {
      target: { value: 'Before refactor' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Create Snapshot/i }));

    await waitFor(() => {
      expect(createSpy).toHaveBeenCalledWith('proj-1', 'Before refactor', false);
    });
    expect(await screen.findByText('v3')).toBeInTheDocument();
    expect(screen.getByText(/Saved checkpoint v3/i)).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText('Select version v1 for comparison'));
    fireEvent.click(screen.getByLabelText('Select version v2 for comparison'));
    fireEvent.click(screen.getByRole('button', { name: /Compare Selected/i }));

    await waitFor(() => {
      expect(compareSpy).toHaveBeenCalledWith('proj-1', 'ver-1', 'ver-2');
    });

    expect(await screen.findByRole('dialog', { name: /Version comparison diff/i })).toBeInTheDocument();
    expect(screen.getByText('System.out.println("Hello DevSync");')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Close diff modal/i }));

    const restoreButtons = screen.getAllByRole('button', { name: /^Restore$/i });
    fireEvent.click(restoreButtons[restoreButtons.length - 1]);

    await waitFor(() => {
      expect(restoreSpy).toHaveBeenCalledWith('proj-1', 'ver-1');
      expect(onVersionRestored).toHaveBeenCalledWith(1);
    });
    expect(fetchSpy).toHaveBeenCalledTimes(3);
  });

  it('blocks checkpoint creation and restore actions for read-only viewers while keeping diff enabled', async () => {
    vi.spyOn(api, 'fetchProjectVersions').mockResolvedValueOnce(sampleVersions);

    render(<VersionHistoryPanel projectId="proj-1" canEdit={false} />);

    expect(await screen.findByText('v2')).toBeInTheDocument();
    expect(screen.getByText(/Read-only access/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Create Snapshot/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Restore$/i })).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /Compare vs Live/i }).length).toBe(2);
  });
});
