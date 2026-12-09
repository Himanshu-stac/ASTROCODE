import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '../lib/api';
import { InterviewWorkspacePage } from '../pages/InterviewWorkspacePage';
import { useAuthStore } from '../store/useAuthStore';
import { useProjectStore } from '../store/useProjectStore';
import type { InterviewDetail, InterviewReport, ProjectDetail } from '../types/api';

vi.mock('../components/ide/CodeEditorPane', () => ({
  CodeEditorPane: ({
    value,
    onChange,
    readOnly,
  }: {
    value: string;
    onChange?: (val: string) => void;
    readOnly?: boolean;
  }) => (
    <textarea
      aria-label="Mock shared code editor"
      value={value}
      readOnly={readOnly}
      onChange={(e) => onChange?.(e.target.value)}
    />
  ),
}));

const baseProjectDetail: ProjectDetail = {
  project: {
    id: 'proj-int-1',
    name: 'Interview: Senior Backend',
    description: 'Interview workspace',
    defaultLanguage: 'java',
    ownerId: 'user-intv',
    ownerUsername: 'alice_intv',
    currentUserRole: 'OWNER',
    memberCount: 2,
    fileCount: 1,
    createdAt: '2026-12-02T10:00:00Z',
    updatedAt: '2026-12-02T10:00:00Z',
    lastOpenedAt: '2026-12-02T10:00:00Z',
  },
  members: [],
  files: [
    {
      id: 'file-sol-1',
      projectId: 'proj-int-1',
      parentId: null,
      name: 'Solution.java',
      nodeType: 'FILE',
      language: 'java',
      content: 'public class Solution { public static void main(String[] args) {} }',
      createdAt: '2026-12-02T10:00:00Z',
      updatedAt: '2026-12-02T10:00:00Z',
    },
  ],
};

function makeDetail(role: 'INTERVIEWER' | 'CANDIDATE'): InterviewDetail {
  return {
    id: 'int-1',
    projectId: 'proj-int-1',
    solutionFileId: 'file-sol-1',
    title: 'Senior Backend Interview',
    roomCode: 'INT-1234-ABCD',
    problemTitle: 'Two Sum Problem',
    problemDescription: 'Find indices of two numbers adding up to target.',
    defaultLanguage: 'java',
    status: 'ACTIVE',
    timerStatus: 'IDLE',
    durationSeconds: 2700,
    remainingSeconds: 2700,
    timerStartedAt: null,
    currentUserRole: role,
    recommendation: null,
    overallScore: null,
    summaryText: null,
    participants: [
      {
        userId: 'user-intv',
        username: 'alice_intv',
        fullName: 'Alice Interviewer',
        role: 'INTERVIEWER',
        online: true,
        joinedAt: '2026-12-02T10:00:00Z',
      },
      {
        userId: 'user-cand',
        username: 'bob_cand',
        fullName: 'Bob Candidate',
        role: 'CANDIDATE',
        online: true,
        joinedAt: '2026-12-02T10:02:00Z',
      },
    ],
    invitations:
      role === 'INTERVIEWER'
        ? [
            {
              id: 'inv-1',
              token: 'tok-abc',
              invitedEmail: null,
              revoked: false,
              usedAt: null,
              expiresAt: '2026-12-05T10:00:00Z',
              createdAt: '2026-12-02T10:00:00Z',
            },
          ]
        : [],
    submissions: [],
    notes:
      role === 'INTERVIEWER'
        ? [
            {
              id: 'note-1',
              authorId: 'user-intv',
              authorUsername: 'alice_intv',
              authorName: 'Alice Interviewer',
              category: 'PROBLEM_SOLVING',
              content: 'Secret interviewer observation',
              createdAt: '2026-12-02T10:05:00Z',
              updatedAt: '2026-12-02T10:05:00Z',
            },
          ]
        : [],
    startedAt: null,
    endedAt: null,
    createdAt: '2026-12-02T10:00:00Z',
  };
}

describe('ASTROCODE Collaborative Technical Interview UI', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useAuthStore.setState({
      user: {
        id: 'user-intv',
        username: 'alice_intv',
        email: 'alice@devsync.dev',
        fullName: 'Alice Interviewer',
        bio: null,
        avatarUrl: null,
        roles: ['USER'],
        createdAt: '2026-12-02T09:00:00Z',
        updatedAt: '2026-12-02T09:00:00Z',
      },
      accessToken: 'jwt-test',
    });
    vi.spyOn(api, 'fetchProjectDetail').mockResolvedValue(baseProjectDetail);
    vi.spyOn(api, 'fetchExecutionHistory').mockResolvedValue([]);
    vi.spyOn(api, 'updateProjectFile').mockResolvedValue(baseProjectDetail.files[0]);
    vi.spyOn(api, 'fetchInterviewChat').mockResolvedValue([]);
    vi.spyOn(api, 'fetchInterviewRtcConfig').mockResolvedValue({
      mode: 'mesh',
      maxMeshParticipants: 4,
      sfuConfigured: false,
      livekitUrl: null,
      iceServers: [],
    });
    vi.spyOn(api, 'fetchInterviewCallParticipants').mockResolvedValue([]);
    useProjectStore.setState({
      activeProject: null,
      files: [],
      draftContents: {},
    });
  });

  it('gives interviewer controls, timer actions, private notes, and summary report', async () => {
    const initial = makeDetail('INTERVIEWER');
    const started = { ...initial, timerStatus: 'RUNNING' as const };
    const report: InterviewReport = {
      sessionId: 'int-1',
      title: 'Senior Backend Interview',
      roomCode: 'INT-1234-ABCD',
      problemTitle: 'Two Sum Problem',
      defaultLanguage: 'java',
      status: 'COMPLETED',
      viewerRole: 'INTERVIEWER',
      durationSeconds: 2700,
      elapsedSeconds: 300,
      submissionCount: 0,
      recommendation: 'STRONG_HIRE',
      overallScore: 9,
      summaryText: 'Strong algorithms skills.',
      participants: initial.participants,
      submissions: [],
      privateNotes: initial.notes,
      startedAt: '2026-12-02T10:00:00Z',
      endedAt: '2026-12-02T10:05:00Z',
      createdAt: '2026-12-02T10:00:00Z',
    };

    vi.spyOn(api, 'fetchInterviewDetail').mockResolvedValue(initial);
    const timerSpy = vi.spyOn(api, 'controlInterviewTimer').mockResolvedValue(started);
    const noteSpy = vi.spyOn(api, 'createInterviewNote').mockResolvedValue({
      id: 'note-2',
      authorId: 'user-intv',
      authorUsername: 'alice_intv',
      authorName: 'Alice Interviewer',
      category: 'PROBLEM_SOLVING',
      content: 'Great complexity explanation',
      createdAt: '2026-12-02T10:06:00Z',
      updatedAt: '2026-12-02T10:06:00Z',
    });
    const summarySpy = vi.spyOn(api, 'fetchInterviewSummary').mockResolvedValue(report);

    render(
      <MemoryRouter initialEntries={['/interviews/int-1']}>
        <Routes>
          <Route path="/interviews/:interviewId" element={<InterviewWorkspacePage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText('Senior Backend Interview')).toBeInTheDocument();
    expect(screen.getByText('Two Sum Problem')).toBeInTheDocument();
    expect(screen.getByText('Secret interviewer observation')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Invite Candidate/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /^Start$/i }));
    await waitFor(() => {
      expect(timerSpy).toHaveBeenCalledWith('int-1', 'START', undefined);
    });

    fireEvent.change(screen.getByLabelText('Private interviewer note'), {
      target: { value: 'Great complexity explanation' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Add Private Note/i }));
    await waitFor(() => {
      expect(noteSpy).toHaveBeenCalledWith('int-1', 'PROBLEM_SOLVING', 'Great complexity explanation');
    });
    expect(await screen.findByText('Great complexity explanation')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Summary/i }));
    await waitFor(() => {
      expect(summarySpy).toHaveBeenCalledWith('int-1');
    });
    expect(await screen.findByRole('dialog', { name: /Interview Session Summary/i })).toBeInTheDocument();
    expect(screen.getByText('STRONG_HIRE')).toBeInTheDocument();
    expect(screen.getByText('Score: 9/10')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Print/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Markdown/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /JSON/i })).toBeInTheDocument();
  });

  it('supports 7-category rubric evaluation, advisory Gemini feedback, and pause lifecycle for interviewer', async () => {
    const initial = makeDetail('INTERVIEWER');
    const paused = { ...initial, status: 'PAUSED' as const, timerStatus: 'PAUSED' as const };
    vi.spyOn(api, 'fetchInterviewDetail').mockResolvedValue(initial);
    const lifecycleSpy = vi.spyOn(api, 'controlInterviewLifecycle').mockResolvedValue(paused);
    const evalSpy = vi.spyOn(api, 'updateInterviewEvaluation').mockResolvedValue({
      problemSolvingScore: 8,
      codeCorrectnessScore: 9,
      codeQualityScore: 8,
      complexityScore: 7,
      communicationScore: 8,
      testingDebuggingScore: 8,
      technicalUnderstandingScore: 9,
      overallScore: 8,
      recommendation: 'HIRE',
      feedbackText: 'Solid algorithmic reasoning.',
      summaryText: 'Solid algorithmic reasoning.',
    });
    const aiSpy = vi.spyOn(api, 'requestInterviewAiEvaluation').mockResolvedValue({
      advisory: true,
      action: 'CODE_QUALITY',
      provider: 'gemini',
      model: 'gemini-3.5-flash-lite',
      content: 'Clear helper structure; consider null guard.',
      savedNoteId: 'note-ai-1',
      latencyMs: 110,
      fallbackUsed: false,
      totalTokens: 90,
    });

    render(
      <MemoryRouter initialEntries={['/interviews/int-1']}>
        <Routes>
          <Route path="/interviews/:interviewId" element={<InterviewWorkspacePage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText('Senior Backend Interview')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /^Pause$/i }));
    await waitFor(() => {
      expect(lifecycleSpy).toHaveBeenCalledWith('int-1', { action: 'PAUSE' });
    });

    fireEvent.click(screen.getByRole('button', { name: /Rubric/i }));
    fireEvent.change(screen.getByLabelText(/Final Evaluation Feedback/i), {
      target: { value: 'Solid algorithmic reasoning.' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Save Evaluation/i }));
    await waitFor(() => {
      expect(evalSpy).toHaveBeenCalledWith(
        'int-1',
        expect.objectContaining({
          recommendation: 'HIRE',
          feedbackText: 'Solid algorithmic reasoning.',
        }),
      );
    });

    fireEvent.click(screen.getByRole('button', { name: /Code Quality/i }));
    await waitFor(() => {
      expect(aiSpy).toHaveBeenCalledWith(
        'int-1',
        expect.objectContaining({
          action: 'CODE_QUALITY',
          language: 'java',
        }),
      );
    });
    expect(await screen.findByText(/Clear helper structure/i)).toBeInTheDocument();
  });

  it('redacts hidden test cases and restricts candidate AI assistant when disabled', async () => {
    useAuthStore.setState({
      user: {
        id: 'user-cand',
        username: 'bob_cand',
        email: 'bob@devsync.dev',
        fullName: 'Bob Candidate',
        bio: null,
        avatarUrl: null,
        roles: ['USER'],
        createdAt: '2026-12-02T09:00:00Z',
        updatedAt: '2026-12-02T09:00:00Z',
      },
      accessToken: 'jwt-cand',
    });

    const detailWithTests: InterviewDetail = {
      ...makeDetail('CANDIDATE'),
      allowCandidateAi: false,
      testCases: [
        {
          id: 'tc-pub',
          title: 'Public Case',
          input: '2 3',
          expectedOutput: '5',
          hidden: false,
          orderIndex: 0,
        },
        {
          id: 'tc-hid',
          title: 'Secret Overflow Case',
          input: null,
          expectedOutput: null,
          hidden: true,
          orderIndex: 1,
        },
      ],
    };

    vi.spyOn(api, 'fetchInterviewDetail').mockResolvedValue(detailWithTests);
    const runTestsSpy = vi.spyOn(api, 'runInterviewTests').mockResolvedValue({
      verdict: 'Accepted',
      passedTests: 1,
      totalTests: 1,
      executionTimeMs: 25,
      memoryUsageKb: 10240,
      compileOutput: null,
      stderr: null,
      results: [
        {
          testCaseId: 'tc-pub',
          title: 'Public Case',
          hidden: false,
          passed: true,
          verdict: 'Accepted',
          input: '2 3',
          expectedOutput: '5',
          actualOutput: '5',
          stderr: null,
          executionTimeMs: 25,
          memoryUsageKb: 10240,
        },
      ],
    });

    render(
      <MemoryRouter initialEntries={['/interviews/int-1']}>
        <Routes>
          <Route path="/interviews/:interviewId" element={<InterviewWorkspacePage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText('Senior Backend Interview')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Test Cases \(2\)/i }));
    expect(screen.getByText(/Hidden test case \(input and expected output protected\)/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Run All \(incl\. Hidden\)/i })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Run Public Tests/i }));
    await waitFor(() => {
      expect(runTestsSpy).toHaveBeenCalledWith(
        'int-1',
        expect.objectContaining({ publicOnly: true }),
      );
    });
    expect(await screen.findByText(/Accepted.*1\/1 passed/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /^AI$/i }));
    expect(screen.getByText(/AI Assistant Restricted/i)).toBeInTheDocument();
  });

  it('hides private interviewer controls and notes from candidate and allows solution submission', async () => {
    useAuthStore.setState({
      user: {
        id: 'user-cand',
        username: 'bob_cand',
        email: 'bob@devsync.dev',
        fullName: 'Bob Candidate',
        bio: null,
        avatarUrl: null,
        roles: ['USER'],
        createdAt: '2026-12-02T09:00:00Z',
        updatedAt: '2026-12-02T09:00:00Z',
      },
      accessToken: 'jwt-cand',
    });

    vi.spyOn(api, 'fetchInterviewDetail').mockResolvedValue(makeDetail('CANDIDATE'));
    const submitSpy = vi.spyOn(api, 'submitInterviewSolution').mockResolvedValue({
      id: 'sub-1',
      submittedById: 'user-cand',
      submittedByUsername: 'bob_cand',
      submittedByName: 'Bob Candidate',
      language: 'java',
      fileName: 'Solution.java',
      sourceCode: 'public class Solution { int ok = 1; }',
      stdin: null,
      executionStatus: null,
      stdout: null,
      stderr: null,
      compileOutput: null,
      executionTime: null,
      memoryUsageKb: null,
      elapsedSeconds: 42,
      submittedAt: '2026-12-02T10:05:00Z',
    });

    render(
      <MemoryRouter initialEntries={['/interviews/int-1']}>
        <Routes>
          <Route path="/interviews/:interviewId" element={<InterviewWorkspacePage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText('Senior Backend Interview')).toBeInTheDocument();
    expect(screen.getAllByText('CANDIDATE').length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText(/Private Notes/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Private Interviewer Notes/i)).not.toBeInTheDocument();
    expect(screen.queryByText('Secret interviewer observation')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Start$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /End Interview/i })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Submit Solution/i }));
    await waitFor(() => {
      expect(submitSpy).toHaveBeenCalledWith(
        'int-1',
        expect.objectContaining({
          language: 'java',
          fileName: 'Solution.java',
        }),
      );
    });
    expect(await screen.findByText('Solution submitted successfully.')).toBeInTheDocument();
  });
});
