package com.devsync.interview.service;

import com.devsync.auth.model.User;
import com.devsync.auth.repository.UserRepository;
import com.devsync.common.exception.BadRequestException;
import com.devsync.common.exception.ResourceNotFoundException;
import com.devsync.execution.exception.ExecutionTimeoutException;
import com.devsync.execution.exception.ExecutionUnavailableException;
import com.devsync.interview.dto.CreateInterviewInvitationRequest;
import com.devsync.interview.dto.CreateInterviewRequest;
import com.devsync.interview.dto.EndInterviewRequest;
import com.devsync.interview.dto.EvaluationRubricDto;
import com.devsync.interview.dto.EvaluationRubricRequest;
import com.devsync.interview.dto.InterviewChatMessageDto;
import com.devsync.interview.dto.InterviewChatRequest;
import com.devsync.interview.dto.InterviewDetailDto;
import com.devsync.interview.dto.InterviewInvitationDto;
import com.devsync.interview.dto.InterviewLifecycleRequest;
import com.devsync.interview.dto.InterviewNoteDto;
import com.devsync.interview.dto.InterviewNoteRequest;
import com.devsync.interview.dto.InterviewParticipantDto;
import com.devsync.interview.dto.InterviewReportDto;
import com.devsync.interview.dto.InterviewRunTestsRequest;
import com.devsync.interview.dto.InterviewSettingsRequest;
import com.devsync.interview.dto.InterviewSubmissionDto;
import com.devsync.interview.dto.InterviewSummaryListDto;
import com.devsync.interview.dto.InterviewTestCaseDto;
import com.devsync.interview.dto.InterviewTestCaseRequest;
import com.devsync.interview.dto.InterviewTestCaseResultDto;
import com.devsync.interview.dto.InterviewTestSuiteRunDto;
import com.devsync.interview.dto.JoinInterviewRequest;
import com.devsync.interview.dto.SubmitSolutionRequest;
import com.devsync.interview.dto.TimerActionRequest;
import com.devsync.interview.dto.UpdateProblemRequest;
import com.devsync.interview.model.InterviewChatMessage;
import com.devsync.interview.model.InterviewDifficulty;
import com.devsync.interview.model.InterviewInvitation;
import com.devsync.interview.model.InterviewNote;
import com.devsync.interview.model.InterviewParticipant;
import com.devsync.interview.model.InterviewRecommendation;
import com.devsync.interview.model.InterviewRole;
import com.devsync.interview.model.InterviewSession;
import com.devsync.interview.model.InterviewStatus;
import com.devsync.interview.model.InterviewSubmission;
import com.devsync.interview.model.InterviewTestCase;
import com.devsync.interview.model.TimerStatus;
import com.devsync.interview.repository.InterviewChatMessageRepository;
import com.devsync.interview.repository.InterviewInvitationRepository;
import com.devsync.interview.repository.InterviewNoteRepository;
import com.devsync.interview.repository.InterviewParticipantRepository;
import com.devsync.interview.repository.InterviewSessionRepository;
import com.devsync.interview.repository.InterviewSubmissionRepository;
import com.devsync.interview.repository.InterviewTestCaseRepository;
import com.devsync.project.model.FileNodeType;
import com.devsync.project.model.Project;
import com.devsync.project.model.ProjectFile;
import com.devsync.project.model.ProjectMember;
import com.devsync.project.model.ProjectRole;
import com.devsync.project.repository.ProjectFileRepository;
import com.devsync.project.repository.ProjectMemberRepository;
import com.devsync.project.repository.ProjectRepository;
import com.devsync.rtc.dto.CallParticipantDto;
import com.devsync.rtc.dto.RtcConfigResponse;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Base64;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Stream;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

@Service
public class InterviewService {

    private static final String CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    private static final SecureRandom RANDOM = new SecureRandom();
    private static final List<String> DEFAULT_ALLOWED_LANGUAGES =
        List.of("java", "python", "cpp", "c", "javascript", "typescript");

    private final InterviewSessionRepository sessionRepository;
    private final InterviewParticipantRepository participantRepository;
    private final InterviewInvitationRepository invitationRepository;
    private final InterviewSubmissionRepository submissionRepository;
    private final InterviewNoteRepository noteRepository;
    private final InterviewTestCaseRepository testCaseRepository;
    private final InterviewChatMessageRepository chatMessageRepository;
    private final ProjectRepository projectRepository;
    private final ProjectMemberRepository projectMemberRepository;
    private final ProjectFileRepository fileRepository;
    private final UserRepository userRepository;
    private final InterviewRealtimeService realtimeService;
    private final InterviewAssessmentService assessmentService;

    public InterviewService(
        InterviewSessionRepository sessionRepository,
        InterviewParticipantRepository participantRepository,
        InterviewInvitationRepository invitationRepository,
        InterviewSubmissionRepository submissionRepository,
        InterviewNoteRepository noteRepository,
        InterviewTestCaseRepository testCaseRepository,
        InterviewChatMessageRepository chatMessageRepository,
        ProjectRepository projectRepository,
        ProjectMemberRepository projectMemberRepository,
        ProjectFileRepository fileRepository,
        UserRepository userRepository,
        InterviewRealtimeService realtimeService,
        InterviewAssessmentService assessmentService
    ) {
        this.sessionRepository = sessionRepository;
        this.participantRepository = participantRepository;
        this.invitationRepository = invitationRepository;
        this.submissionRepository = submissionRepository;
        this.noteRepository = noteRepository;
        this.testCaseRepository = testCaseRepository;
        this.chatMessageRepository = chatMessageRepository;
        this.projectRepository = projectRepository;
        this.projectMemberRepository = projectMemberRepository;
        this.fileRepository = fileRepository;
        this.userRepository = userRepository;
        this.realtimeService = realtimeService;
        this.assessmentService = assessmentService;
    }

    @Transactional
    public InterviewDetailDto createSession(UUID actorId, CreateInterviewRequest request) {
        User interviewer = userRepository.findById(actorId)
            .orElseThrow(() -> new ResourceNotFoundException("User not found"));

        String lang = normalizeLanguage(request.defaultLanguage());
        List<String> allowedLangs = normalizeAllowedLanguages(request.allowedLanguages(), lang);
        int durationMinutes = request.durationMinutes() != null ? request.durationMinutes() : 45;
        int durationSeconds = durationMinutes * 60;

        String title = request.title().trim();
        Project project = projectRepository.save(new Project(
            "Interview: " + title,
            "Collaborative technical interview workspace",
            lang,
            interviewer
        ));
        projectMemberRepository.save(new ProjectMember(project, interviewer, ProjectRole.OWNER));

        String fileName = defaultFileNameForLanguage(lang);
        String starterContent = (request.starterCode() != null && !request.starterCode().isBlank())
            ? request.starterCode()
            : defaultStarterCodeForLanguage(lang, request.problemTitle().trim());

        ProjectFile solutionFile = fileRepository.save(new ProjectFile(
            project,
            null,
            fileName,
            FileNodeType.FILE,
            lang,
            starterContent,
            interviewer
        ));

        boolean startNow = !Boolean.FALSE.equals(request.startImmediately());
        InterviewStatus initialStatus = startNow ? InterviewStatus.ACTIVE : InterviewStatus.SCHEDULED;

        InterviewSession session = new InterviewSession();
        session.setProject(project);
        session.setSolutionFileId(solutionFile.getId());
        session.setTitle(title);
        session.setRoomCode(generateUniqueRoomCode());
        session.setProblemTitle(request.problemTitle().trim());
        session.setProblemDescription(request.problemDescription().trim());
        session.setDefaultLanguage(lang);
        session.setDescription(trimToNull(request.description()));
        session.setDifficulty(request.difficulty() != null ? request.difficulty() : InterviewDifficulty.MEDIUM);
        session.setAllowedLanguages(String.join(",", allowedLangs));
        session.setScheduledAt(request.scheduledAt());
        session.setAllowCandidateAi(Boolean.TRUE.equals(request.allowCandidateAi()));
        session.setExecutionTimeLimitMs(
            request.executionTimeLimitMs() != null ? request.executionTimeLimitMs() : 5000
        );
        session.setMemoryLimitKb(
            request.memoryLimitKb() != null ? request.memoryLimitKb() : 262144
        );
        session.setStatus(initialStatus);
        session.setTimerStatus(TimerStatus.IDLE);
        session.setDurationSeconds(durationSeconds);
        session.setRemainingSecondsSnapshot(durationSeconds);
        session.setCreatedBy(interviewer);
        session = sessionRepository.save(session);

        participantRepository.save(new InterviewParticipant(session, interviewer, InterviewRole.INTERVIEWER));

        if (request.testCases() != null && !request.testCases().isEmpty()) {
            saveTestCaseList(session, request.testCases());
        }

        InterviewInvitation initialInvite = new InterviewInvitation();
        initialInvite.setSession(session);
        initialInvite.setToken(generateInviteToken());
        initialInvite.setInvitedEmail(trimToNull(request.invitedEmail()));
        initialInvite.setCreatedBy(interviewer);
        initialInvite.setExpiresAt(Instant.now().plus(72, ChronoUnit.HOURS));
        invitationRepository.save(initialInvite);

        return buildDetailDto(session, InterviewRole.INTERVIEWER);
    }

    @Transactional(readOnly = true)
    public List<InterviewSummaryListDto> listSessions(UUID actorId) {
        Instant now = Instant.now();
        return sessionRepository.findAllByParticipantUserId(actorId).stream()
            .map(session -> {
                InterviewParticipant me = participantRepository
                    .findBySessionIdAndUserId(session.getId(), actorId)
                    .orElseThrow(() -> new AccessDeniedException("Not a participant in this interview session"));
                int participantsCount = participantRepository.findAllBySessionIdWithUser(session.getId()).size();
                int submissionCount = submissionRepository.findAllBySessionIdWithUser(session.getId()).size();
                return new InterviewSummaryListDto(
                    session.getId(),
                    session.getProject().getId(),
                    session.getTitle(),
                    session.getRoomCode(),
                    session.getProblemTitle(),
                    session.getDefaultLanguage(),
                    session.getStatus(),
                    session.getTimerStatus(),
                    session.getDurationSeconds(),
                    computeRemainingSeconds(session, now),
                    me.getRole(),
                    participantsCount,
                    submissionCount,
                    session.getCreatedAt(),
                    session.getEndedAt(),
                    session.getDifficulty(),
                    session.getScheduledAt(),
                    parseAllowedLanguages(session.getAllowedLanguages()),
                    session.isAllowCandidateAi()
                );
            })
            .toList();
    }

    @Transactional(readOnly = true)
    public InterviewDetailDto getSessionDetail(UUID sessionId, UUID actorId) {
        InterviewParticipant participant = requireParticipant(sessionId, actorId);
        return buildDetailDto(participant.getSession(), participant.getRole());
    }

    @Transactional(readOnly = true)
    public List<InterviewInvitationDto> listInvitations(UUID sessionId, UUID actorId) {
        requireInterviewer(sessionId, actorId);
        return invitationRepository.findAllBySessionIdOrderByCreatedAtDesc(sessionId).stream()
            .map(this::toInvitationDto)
            .toList();
    }

    @Transactional
    public InterviewInvitationDto createInvitation(
        UUID sessionId,
        UUID actorId,
        CreateInterviewInvitationRequest request
    ) {
        InterviewParticipant interviewer = requireInterviewer(sessionId, actorId);
        InterviewSession session = interviewer.getSession();
        if (isTerminal(session.getStatus())) {
            throw new BadRequestException("Cannot create invitations for a completed or cancelled interview session");
        }

        int hours = (request != null && request.expiresInHours() != null) ? request.expiresInHours() : 72;
        InterviewInvitation invite = new InterviewInvitation();
        invite.setSession(session);
        invite.setToken(generateInviteToken());
        invite.setInvitedEmail(request != null ? trimToNull(request.invitedEmail()) : null);
        invite.setCreatedBy(interviewer.getUser());
        invite.setExpiresAt(Instant.now().plus(hours, ChronoUnit.HOURS));
        invite = invitationRepository.save(invite);

        return toInvitationDto(invite);
    }

    @Transactional
    public void revokeInvitation(UUID sessionId, UUID invitationId, UUID actorId) {
        requireInterviewer(sessionId, actorId);
        InterviewInvitation invite = invitationRepository.findById(invitationId)
            .orElseThrow(() -> new ResourceNotFoundException("Interview invitation not found"));
        if (!invite.getSession().getId().equals(sessionId)) {
            throw new ResourceNotFoundException("Interview invitation not found");
        }
        invite.setRevoked(true);
        invitationRepository.save(invite);
    }

    @Transactional
    public InterviewDetailDto joinSession(UUID actorId, JoinInterviewRequest request) {
        if (request == null || (isBlank(request.token()) && isBlank(request.roomCode()))) {
            throw new BadRequestException("Provide an interview invitation token or room code");
        }

        User user = userRepository.findById(actorId)
            .orElseThrow(() -> new ResourceNotFoundException("User not found"));

        InterviewSession session;
        InterviewInvitation claimedInvite = null;
        if (!isBlank(request.token())) {
            InterviewInvitation invite = invitationRepository.findByToken(request.token().trim())
                .orElseThrow(() -> new ResourceNotFoundException("Interview invitation not found"));
            if (invite.isRevoked()) {
                throw new BadRequestException("This interview invitation has been revoked");
            }
            if (invite.getExpiresAt().isBefore(Instant.now())) {
                throw new BadRequestException("This interview invitation has expired");
            }
            if (!isBlank(invite.getInvitedEmail())
                && !invite.getInvitedEmail().equalsIgnoreCase(user.getEmail())) {
                throw new AccessDeniedException("This interview invitation is issued to a different email address");
            }
            session = invite.getSession();
            claimedInvite = invite;
        } else {
            session = sessionRepository.findByRoomCodeIgnoreCase(request.roomCode().trim())
                .orElseThrow(() -> new ResourceNotFoundException("Interview room code not found"));
        }

        if (isTerminal(session.getStatus())) {
            throw new BadRequestException("This interview session has already ended or been cancelled");
        }

        InterviewParticipant existing = participantRepository
            .findBySessionIdAndUserId(session.getId(), actorId)
            .orElse(null);
        if (existing != null) {
            return buildDetailDto(session, existing.getRole());
        }

        InterviewParticipant candidate = participantRepository.save(
            new InterviewParticipant(session, user, InterviewRole.CANDIDATE)
        );
        ProjectRole projectRole = session.getStatus() == InterviewStatus.ACTIVE
            ? ProjectRole.EDITOR
            : ProjectRole.VIEWER;
        ensureProjectAccess(session.getProject(), user, projectRole);

        if (claimedInvite != null && claimedInvite.getUsedAt() == null) {
            claimedInvite.setUsedAt(Instant.now());
            invitationRepository.save(claimedInvite);
        }

        InterviewParticipantDto joinedDto = toParticipantDto(candidate, true);
        UUID sessionId = session.getId();
        runAfterCommit(() -> realtimeService.broadcastParticipantJoined(sessionId, joinedDto));

        return buildDetailDto(session, InterviewRole.CANDIDATE);
    }

    @Transactional
    public InterviewDetailDto controlLifecycle(
        UUID sessionId,
        UUID actorId,
        InterviewLifecycleRequest request
    ) {
        InterviewParticipant interviewer = requireInterviewer(sessionId, actorId);
        InterviewSession session = interviewer.getSession();
        String action = request.action().trim().toUpperCase(Locale.ROOT);
        Instant now = Instant.now();

        switch (action) {
            case "START" -> {
                if (session.getStatus() != InterviewStatus.SCHEDULED) {
                    throw new BadRequestException("Only SCHEDULED interviews can be started (current: " + session.getStatus() + ")");
                }
                session.setStatus(InterviewStatus.ACTIVE);
                if (session.getStartedAt() == null) {
                    session.setStartedAt(now);
                }
                session.setPausedAt(null);
                syncCandidateProjectRoles(session, ProjectRole.EDITOR);
            }
            case "PAUSE" -> {
                if (session.getStatus() != InterviewStatus.ACTIVE) {
                    throw new BadRequestException("Only ACTIVE interviews can be paused");
                }
                int remaining = computeRemainingSeconds(session, now);
                session.setRemainingSecondsSnapshot(remaining);
                session.setTimerStartedAt(null);
                if (session.getTimerStatus() == TimerStatus.RUNNING) {
                    session.setTimerStatus(TimerStatus.PAUSED);
                }
                session.setStatus(InterviewStatus.PAUSED);
                session.setPausedAt(now);
                syncCandidateProjectRoles(session, ProjectRole.VIEWER);
            }
            case "RESUME" -> {
                if (session.getStatus() != InterviewStatus.PAUSED) {
                    throw new BadRequestException("Only PAUSED interviews can be resumed");
                }
                session.setStatus(InterviewStatus.ACTIVE);
                session.setPausedAt(null);
                if (session.getTimerStatus() == TimerStatus.PAUSED && session.getRemainingSecondsSnapshot() > 0) {
                    session.setTimerStartedAt(now);
                    session.setTimerStatus(TimerStatus.RUNNING);
                }
                syncCandidateProjectRoles(session, ProjectRole.EDITOR);
            }
            case "CANCEL" -> {
                if (isTerminal(session.getStatus())) {
                    throw new BadRequestException("Cannot cancel an already completed or cancelled interview");
                }
                session.setRemainingSecondsSnapshot(computeRemainingSeconds(session, now));
                session.setTimerStartedAt(null);
                session.setTimerStatus(TimerStatus.ENDED);
                session.setStatus(InterviewStatus.CANCELLED);
                session.setCancelledAt(now);
                session.setCancelReason(trimToNull(request.cancelReason()));
                syncCandidateProjectRoles(session, ProjectRole.VIEWER);
            }
            case "RESCHEDULE" -> {
                if (isTerminal(session.getStatus())) {
                    throw new BadRequestException("Cannot reschedule a completed or cancelled interview");
                }
                if (request.scheduledAt() == null) {
                    throw new BadRequestException("Provide a new scheduledAt timestamp to reschedule");
                }
                session.setRemainingSecondsSnapshot(computeRemainingSeconds(session, now));
                session.setTimerStartedAt(null);
                if (session.getTimerStatus() == TimerStatus.RUNNING) {
                    session.setTimerStatus(TimerStatus.PAUSED);
                }
                session.setStatus(InterviewStatus.SCHEDULED);
                session.setScheduledAt(request.scheduledAt());
                if (request.durationMinutes() != null) {
                    int sec = request.durationMinutes() * 60;
                    session.setDurationSeconds(sec);
                    session.setRemainingSecondsSnapshot(sec);
                    session.setTimerStatus(TimerStatus.IDLE);
                }
                syncCandidateProjectRoles(session, ProjectRole.VIEWER);
            }
            default -> throw new BadRequestException("Unsupported lifecycle action: " + action);
        }

        session = sessionRepository.save(session);
        InterviewSession saved = session;
        int remaining = computeRemainingSeconds(saved, now);
        runAfterCommit(() -> realtimeService.broadcastLifecycleUpdate(
            sessionId,
            saved.getStatus(),
            saved.getTimerStatus(),
            saved.getDurationSeconds(),
            remaining,
            saved.getTimerStartedAt(),
            saved.getScheduledAt(),
            saved.getEndedAt(),
            saved.getCancelledAt(),
            saved.getCancelReason()
        ));

        return buildDetailDto(saved, InterviewRole.INTERVIEWER);
    }

    @Transactional
    public InterviewDetailDto updateSettings(
        UUID sessionId,
        UUID actorId,
        InterviewSettingsRequest request
    ) {
        InterviewParticipant interviewer = requireInterviewer(sessionId, actorId);
        InterviewSession session = interviewer.getSession();
        if (isTerminal(session.getStatus())) {
            throw new BadRequestException("Cannot modify settings after interview completion");
        }

        if (request.allowCandidateAi() != null) {
            session.setAllowCandidateAi(request.allowCandidateAi());
        }
        if (request.executionTimeLimitMs() != null) {
            session.setExecutionTimeLimitMs(request.executionTimeLimitMs());
        }
        if (request.memoryLimitKb() != null) {
            session.setMemoryLimitKb(request.memoryLimitKb());
        }
        if (request.difficulty() != null) {
            session.setDifficulty(request.difficulty());
        }
        if (request.allowedLanguages() != null && !request.allowedLanguages().isEmpty()) {
            List<String> normalized = normalizeAllowedLanguages(request.allowedLanguages(), session.getDefaultLanguage());
            session.setAllowedLanguages(String.join(",", normalized));
        }

        session = sessionRepository.save(session);
        InterviewSession saved = session;
        List<String> langs = parseAllowedLanguages(saved.getAllowedLanguages());
        runAfterCommit(() -> realtimeService.broadcastSettingsUpdate(
            sessionId,
            saved.isAllowCandidateAi(),
            saved.getExecutionTimeLimitMs(),
            saved.getMemoryLimitKb(),
            langs,
            saved.getDifficulty()
        ));

        return buildDetailDto(saved, InterviewRole.INTERVIEWER);
    }

    @Transactional
    public InterviewDetailDto updateProblem(
        UUID sessionId,
        UUID actorId,
        UpdateProblemRequest request
    ) {
        InterviewParticipant interviewer = requireInterviewer(sessionId, actorId);
        InterviewSession session = interviewer.getSession();
        if (isTerminal(session.getStatus())) {
            throw new BadRequestException("Cannot edit problem statement after interview completion");
        }

        session.setProblemTitle(request.problemTitle().trim());
        session.setProblemDescription(request.problemDescription().trim());
        if (!isBlank(request.defaultLanguage())) {
            String lang = normalizeLanguage(request.defaultLanguage());
            session.setDefaultLanguage(lang);
            List<String> langs = normalizeAllowedLanguages(parseAllowedLanguages(session.getAllowedLanguages()), lang);
            session.setAllowedLanguages(String.join(",", langs));
        }
        session = sessionRepository.save(session);

        String pTitle = session.getProblemTitle();
        String pDesc = session.getProblemDescription();
        String pLang = session.getDefaultLanguage();
        runAfterCommit(() -> realtimeService.broadcastProblemUpdate(sessionId, pTitle, pDesc, pLang));

        return buildDetailDto(session, InterviewRole.INTERVIEWER);
    }

    @Transactional
    public List<InterviewTestCaseDto> replaceTestCases(
        UUID sessionId,
        UUID actorId,
        List<InterviewTestCaseRequest> requests
    ) {
        InterviewParticipant interviewer = requireInterviewer(sessionId, actorId);
        InterviewSession session = interviewer.getSession();
        if (isTerminal(session.getStatus())) {
            throw new BadRequestException("Cannot modify test cases after interview completion");
        }

        testCaseRepository.deleteAllBySessionId(sessionId);
        testCaseRepository.flush();
        List<InterviewTestCase> saved = saveTestCaseList(session, requests);

        runAfterCommit(() -> realtimeService.broadcastTestCasesUpdated(
            sessionId,
            role -> saved.stream().map(tc -> assessmentService.toTestCaseDto(tc, role)).toList()
        ));

        return saved.stream().map(tc -> assessmentService.toTestCaseDto(tc, InterviewRole.INTERVIEWER)).toList();
    }

    @Transactional
    public InterviewTestCaseDto addTestCase(UUID sessionId, UUID actorId, InterviewTestCaseRequest request) {
        InterviewParticipant interviewer = requireInterviewer(sessionId, actorId);
        InterviewSession session = interviewer.getSession();
        if (isTerminal(session.getStatus())) {
            throw new BadRequestException("Cannot add test cases after interview completion");
        }

        List<InterviewTestCase> existing = testCaseRepository.findAllBySessionIdOrderByOrderIndexAscCreatedAtAsc(sessionId);
        InterviewTestCase tc = new InterviewTestCase();
        tc.setSession(session);
        tc.setTitle(request.title().trim());
        tc.setInput(request.input());
        tc.setExpectedOutput(request.expectedOutput());
        tc.setHidden(request.hidden());
        tc.setOrderIndex(existing.size());
        InterviewTestCase saved = testCaseRepository.save(tc);

        List<InterviewTestCase> updated = testCaseRepository.findAllBySessionIdOrderByOrderIndexAscCreatedAtAsc(sessionId);
        runAfterCommit(() -> realtimeService.broadcastTestCasesUpdated(
            sessionId,
            role -> updated.stream().map(item -> assessmentService.toTestCaseDto(item, role)).toList()
        ));

        return assessmentService.toTestCaseDto(saved, InterviewRole.INTERVIEWER);
    }

    @Transactional
    public void deleteTestCase(UUID sessionId, UUID testCaseId, UUID actorId) {
        requireInterviewer(sessionId, actorId);
        InterviewTestCase tc = testCaseRepository.findById(testCaseId)
            .orElseThrow(() -> new ResourceNotFoundException("Interview test case not found"));
        if (!tc.getSession().getId().equals(sessionId)) {
            throw new ResourceNotFoundException("Interview test case not found");
        }
        testCaseRepository.delete(tc);

        List<InterviewTestCase> updated = testCaseRepository.findAllBySessionIdOrderByOrderIndexAscCreatedAtAsc(sessionId);
        runAfterCommit(() -> realtimeService.broadcastTestCasesUpdated(
            sessionId,
            role -> updated.stream().map(item -> assessmentService.toTestCaseDto(item, role)).toList()
        ));
    }

    @Transactional(readOnly = true)
    public InterviewTestSuiteRunDto runTests(
        UUID sessionId,
        UUID actorId,
        InterviewRunTestsRequest request
    ) {
        InterviewParticipant participant = requireParticipant(sessionId, actorId);
        InterviewSession session = participant.getSession();
        if (session.getStatus() != InterviewStatus.ACTIVE && participant.getRole() != InterviewRole.INTERVIEWER) {
            throw new BadRequestException("Test execution is only allowed while the interview is ACTIVE");
        }
        if (isTerminal(session.getStatus())) {
            throw new BadRequestException("Cannot execute tests after interview completion or cancellation");
        }

        String lang = normalizeLanguage(request.language());
        validateAllowedLanguage(session, lang);

        boolean publicOnly = participant.getRole() != InterviewRole.INTERVIEWER
            || !Boolean.FALSE.equals(request.publicOnly());

        List<InterviewTestCase> testCases = testCaseRepository.findAllBySessionIdOrderByOrderIndexAscCreatedAtAsc(sessionId);
        return assessmentService.evaluateTestCases(
            session,
            lang,
            request.sourceCode(),
            testCases,
            publicOnly,
            participant.getRole()
        );
    }

    @Transactional
    public InterviewDetailDto controlTimer(
        UUID sessionId,
        UUID actorId,
        TimerActionRequest request
    ) {
        InterviewParticipant interviewer = requireInterviewer(sessionId, actorId);
        InterviewSession session = interviewer.getSession();
        if (isTerminal(session.getStatus())) {
            throw new BadRequestException("Cannot modify timer for a completed or cancelled interview session");
        }

        String action = request.action().trim().toUpperCase(Locale.ROOT);
        Instant now = Instant.now();

        switch (action) {
            case "START" -> {
                if (session.getStatus() == InterviewStatus.SCHEDULED) {
                    session.setStatus(InterviewStatus.ACTIVE);
                    syncCandidateProjectRoles(session, ProjectRole.EDITOR);
                }
                if (session.getTimerStatus() != TimerStatus.RUNNING) {
                    int remaining = computeRemainingSeconds(session, now);
                    if (remaining <= 0) {
                        remaining = session.getDurationSeconds();
                    }
                    session.setRemainingSecondsSnapshot(remaining);
                    session.setTimerStartedAt(now);
                    session.setTimerStatus(TimerStatus.RUNNING);
                    if (session.getStartedAt() == null) {
                        session.setStartedAt(now);
                    }
                }
            }
            case "PAUSE" -> {
                if (session.getTimerStatus() == TimerStatus.RUNNING) {
                    int remaining = computeRemainingSeconds(session, now);
                    session.setRemainingSecondsSnapshot(remaining);
                    session.setTimerStartedAt(null);
                    session.setTimerStatus(TimerStatus.PAUSED);
                }
            }
            case "RESET" -> {
                session.setRemainingSecondsSnapshot(session.getDurationSeconds());
                session.setTimerStartedAt(null);
                session.setTimerStatus(TimerStatus.IDLE);
            }
            case "ADD_TIME" -> {
                int extraSeconds = (request.extraMinutes() != null ? request.extraMinutes() : 5) * 60;
                int currentRemaining = computeRemainingSeconds(session, now);
                session.setDurationSeconds(session.getDurationSeconds() + extraSeconds);
                session.setRemainingSecondsSnapshot(currentRemaining + extraSeconds);
                if (session.getTimerStatus() == TimerStatus.RUNNING) {
                    session.setTimerStartedAt(now);
                }
            }
            default -> throw new BadRequestException("Unsupported timer action: " + action);
        }

        session = sessionRepository.save(session);
        TimerStatus timerStatus = session.getTimerStatus();
        int durationSec = session.getDurationSeconds();
        int remainingSec = computeRemainingSeconds(session, now);
        Instant startedAt = session.getTimerStartedAt();

        runAfterCommit(() -> realtimeService.broadcastTimerUpdate(
            sessionId,
            timerStatus,
            durationSec,
            remainingSec,
            startedAt
        ));

        return buildDetailDto(session, InterviewRole.INTERVIEWER);
    }

    @Transactional
    public InterviewSubmissionDto submitSolution(
        UUID sessionId,
        UUID actorId,
        SubmitSolutionRequest request
    ) {
        InterviewParticipant participant = requireParticipant(sessionId, actorId);
        InterviewSession session = participant.getSession();
        if (isTerminal(session.getStatus())) {
            throw new BadRequestException("Interview session has ended; new submissions are closed");
        }
        if (session.getStatus() == InterviewStatus.PAUSED || session.getStatus() == InterviewStatus.SCHEDULED) {
            throw new BadRequestException("Interview session is currently " + session.getStatus() + "; resume before submitting");
        }

        Instant now = Instant.now();
        String lang = normalizeLanguage(request.language());
        validateAllowedLanguage(session, lang);

        String hash = assessmentService.hashSubmission(lang, request.sourceCode());
        List<InterviewSubmission> previousSubs = submissionRepository.findAllBySessionIdWithUser(sessionId);
        if (!previousSubs.isEmpty()) {
            InterviewSubmission latest = previousSubs.get(0);
            if (latest.getSubmittedBy().getId().equals(actorId)
                && hash.equals(latest.getSubmissionHash())
                && Duration.between(latest.getSubmittedAt(), now).getSeconds() < 3) {
                throw new BadRequestException("Duplicate submission ignored; wait a moment before re-submitting identical code.");
            }
        }

        int remaining = computeRemainingSeconds(session, now);
        int elapsed = Math.max(0, session.getDurationSeconds() - remaining);

        String fileName = !isBlank(request.fileName())
            ? request.fileName().trim()
            : defaultFileNameForLanguage(lang);

        if (session.getSolutionFileId() != null) {
            fileRepository.findById(session.getSolutionFileId()).ifPresent(file -> {
                file.setContent(request.sourceCode());
                file.setLanguage(lang);
                file.setUpdatedBy(participant.getUser());
                fileRepository.save(file);
            });
        }

        InterviewSubmission submission = new InterviewSubmission();
        submission.setSession(session);
        submission.setSubmittedBy(participant.getUser());
        submission.setLanguage(lang);
        submission.setFileName(fileName);
        submission.setSourceCode(request.sourceCode());
        submission.setStdin(request.stdin());
        submission.setSubmissionHash(hash);
        submission.setElapsedSeconds(elapsed);

        List<InterviewTestCase> configuredTests = testCaseRepository.findAllBySessionIdOrderByOrderIndexAscCreatedAtAsc(sessionId);
        if (!configuredTests.isEmpty()) {
            try {
                InterviewTestSuiteRunDto suiteResult = assessmentService.evaluateTestCases(
                    session,
                    lang,
                    request.sourceCode(),
                    configuredTests,
                    false,
                    InterviewRole.INTERVIEWER
                );
                submission.setExecutionStatus(suiteResult.verdict());
                submission.setPassedTests(suiteResult.passedTests());
                submission.setTotalTests(suiteResult.totalTests());
                submission.setExecutionTimeMs(suiteResult.executionTimeMs());
                submission.setExecutionTime(
                    suiteResult.executionTimeMs() != null
                        ? String.format(Locale.ROOT, "%.3f", suiteResult.executionTimeMs() / 1000.0)
                        : null
                );
                submission.setMemoryUsageKb(suiteResult.memoryUsageKb());
                submission.setCompileOutput(suiteResult.compileOutput());
                submission.setStderr(suiteResult.stderr());
                submission.setTestResultsJson(assessmentService.serializeResults(suiteResult.results()));
            } catch (ExecutionUnavailableException | ExecutionTimeoutException ex) {
                submission.setExecutionStatus(trimToNull(request.executionStatus()) != null
                    ? trimToNull(request.executionStatus())
                    : "Pending Execution");
                submission.setStdout(request.stdout());
                submission.setStderr(trimToNull(ex.getMessage()) != null ? ex.getMessage() : request.stderr());
                submission.setCompileOutput(request.compileOutput());
                submission.setExecutionTime(trimToNull(request.executionTime()));
                submission.setMemoryUsageKb(request.memoryUsageKb());
            }
        } else {
            submission.setExecutionStatus(trimToNull(request.executionStatus()));
            submission.setStdout(request.stdout());
            submission.setStderr(request.stderr());
            submission.setCompileOutput(request.compileOutput());
            submission.setExecutionTime(trimToNull(request.executionTime()));
            submission.setMemoryUsageKb(request.memoryUsageKb());
        }

        submission = submissionRepository.save(submission);

        InterviewSubmission saved = submission;
        runAfterCommit(() -> realtimeService.broadcastSubmissionCreated(
            sessionId,
            role -> toSubmissionDto(saved, role)
        ));

        return toSubmissionDto(saved, participant.getRole());
    }

    @Transactional(readOnly = true)
    public List<InterviewChatMessageDto> listChatMessages(UUID sessionId, UUID actorId) {
        requireParticipant(sessionId, actorId);
        return chatMessageRepository.findAllBySessionIdWithSender(sessionId).stream()
            .map(this::toChatDto)
            .toList();
    }

    @Transactional
    public InterviewChatMessageDto sendChatMessage(UUID sessionId, UUID actorId, InterviewChatRequest request) {
        InterviewParticipant participant = requireParticipant(sessionId, actorId);
        InterviewSession session = participant.getSession();
        if (isTerminal(session.getStatus())) {
            throw new BadRequestException("Cannot send chat messages after interview session has ended");
        }

        InterviewChatMessage msg = new InterviewChatMessage();
        msg.setSession(session);
        msg.setSender(participant.getUser());
        msg.setContent(request.content().trim());
        msg = chatMessageRepository.save(msg);

        InterviewChatMessageDto dto = toChatDto(msg);
        runAfterCommit(() -> realtimeService.broadcastChatMessage(sessionId, dto));
        return dto;
    }

    @Transactional(readOnly = true)
    public RtcConfigResponse getRtcConfig(UUID sessionId, UUID actorId) {
        requireParticipant(sessionId, actorId);
        return realtimeService.buildRtcConfig();
    }

    @Transactional(readOnly = true)
    public List<CallParticipantDto> getCallParticipants(UUID sessionId, UUID actorId) {
        requireParticipant(sessionId, actorId);
        return realtimeService.getCallParticipants(sessionId);
    }

    @Transactional(readOnly = true)
    public List<InterviewNoteDto> listNotes(UUID sessionId, UUID actorId) {
        requireInterviewer(sessionId, actorId);
        return noteRepository.findAllBySessionIdWithAuthor(sessionId).stream()
            .map(this::toNoteDto)
            .toList();
    }

    @Transactional
    public InterviewNoteDto createNote(UUID sessionId, UUID actorId, InterviewNoteRequest request) {
        InterviewParticipant interviewer = requireInterviewer(sessionId, actorId);
        InterviewNote note = new InterviewNote();
        note.setSession(interviewer.getSession());
        note.setAuthor(interviewer.getUser());
        note.setCategory(normalizeNoteCategory(request.category()));
        note.setContent(request.content().trim());
        note = noteRepository.save(note);
        return toNoteDto(note);
    }

    @Transactional
    public InterviewNoteDto updateNote(
        UUID sessionId,
        UUID noteId,
        UUID actorId,
        InterviewNoteRequest request
    ) {
        requireInterviewer(sessionId, actorId);
        InterviewNote note = noteRepository.findByIdAndSessionId(noteId, sessionId)
            .orElseThrow(() -> new ResourceNotFoundException("Interview note not found"));
        note.setCategory(normalizeNoteCategory(request.category()));
        note.setContent(request.content().trim());
        note = noteRepository.save(note);
        return toNoteDto(note);
    }

    @Transactional
    public void deleteNote(UUID sessionId, UUID noteId, UUID actorId) {
        requireInterviewer(sessionId, actorId);
        InterviewNote note = noteRepository.findByIdAndSessionId(noteId, sessionId)
            .orElseThrow(() -> new ResourceNotFoundException("Interview note not found"));
        noteRepository.delete(note);
    }

    @Transactional
    public EvaluationRubricDto updateEvaluation(
        UUID sessionId,
        UUID actorId,
        EvaluationRubricRequest request
    ) {
        InterviewParticipant interviewer = requireInterviewer(sessionId, actorId);
        InterviewSession session = interviewer.getSession();
        applyRubricFields(
            session,
            request.problemSolvingScore(),
            request.codeCorrectnessScore(),
            request.codeQualityScore(),
            request.complexityScore(),
            request.communicationScore(),
            request.testingDebuggingScore(),
            request.technicalUnderstandingScore(),
            request.overallScore(),
            request.recommendation(),
            request.feedbackText(),
            request.summaryText()
        );
        session = sessionRepository.save(session);
        return toRubricDto(session);
    }

    @Transactional
    public InterviewReportDto endSession(UUID sessionId, UUID actorId, EndInterviewRequest request) {
        InterviewParticipant interviewer = requireInterviewer(sessionId, actorId);
        InterviewSession session = interviewer.getSession();

        Instant now = Instant.now();
        int remaining = computeRemainingSeconds(session, now);
        session.setRemainingSecondsSnapshot(remaining);
        session.setTimerStartedAt(null);
        session.setTimerStatus(TimerStatus.ENDED);
        session.setStatus(InterviewStatus.COMPLETED);
        session.setPausedAt(null);
        if (session.getEndedAt() == null) {
            session.setEndedAt(now);
        }

        if (request != null) {
            applyRubricFields(
                session,
                request.problemSolvingScore(),
                request.codeCorrectnessScore(),
                request.codeQualityScore(),
                request.complexityScore(),
                request.communicationScore(),
                request.testingDebuggingScore(),
                request.technicalUnderstandingScore(),
                request.overallScore(),
                request.recommendation(),
                request.feedbackText(),
                request.summaryText()
            );
        }
        if (session.getRecommendation() == null) {
            session.setRecommendation(InterviewRecommendation.PENDING);
        }

        session = sessionRepository.save(session);
        syncCandidateProjectRoles(session, ProjectRole.VIEWER);

        Instant endedAt = session.getEndedAt();
        runAfterCommit(() -> realtimeService.broadcastSessionEnded(sessionId, endedAt));

        return buildReportDto(session, InterviewRole.INTERVIEWER);
    }

    @Transactional(readOnly = true)
    public InterviewReportDto getSummaryReport(UUID sessionId, UUID actorId) {
        InterviewParticipant participant = requireParticipant(sessionId, actorId);
        return buildReportDto(participant.getSession(), participant.getRole());
    }

    private void applyRubricFields(
        InterviewSession session,
        Integer problemSolvingScore,
        Integer codeCorrectnessScore,
        Integer codeQualityScore,
        Integer complexityScore,
        Integer communicationScore,
        Integer testingDebuggingScore,
        Integer technicalUnderstandingScore,
        Integer overallScore,
        InterviewRecommendation recommendation,
        String feedbackText,
        String summaryText
    ) {
        if (problemSolvingScore != null) session.setProblemSolvingScore(problemSolvingScore);
        if (codeCorrectnessScore != null) session.setCodeCorrectnessScore(codeCorrectnessScore);
        if (codeQualityScore != null) session.setCodeQualityScore(codeQualityScore);
        if (complexityScore != null) session.setComplexityScore(complexityScore);
        if (communicationScore != null) session.setCommunicationScore(communicationScore);
        if (testingDebuggingScore != null) session.setTestingDebuggingScore(testingDebuggingScore);
        if (technicalUnderstandingScore != null) session.setTechnicalUnderstandingScore(technicalUnderstandingScore);
        if (recommendation != null) session.setRecommendation(recommendation);
        if (feedbackText != null) session.setFeedbackText(trimToNull(feedbackText));
        if (summaryText != null) session.setSummaryText(trimToNull(summaryText));

        if (overallScore != null) {
            session.setOverallScore(overallScore);
        } else {
            List<Integer> scores = Stream.of(
                session.getProblemSolvingScore(),
                session.getCodeCorrectnessScore(),
                session.getCodeQualityScore(),
                session.getComplexityScore(),
                session.getCommunicationScore(),
                session.getTestingDebuggingScore(),
                session.getTechnicalUnderstandingScore()
            ).filter(Objects::nonNull).toList();
            if (!scores.isEmpty() && session.getOverallScore() == null) {
                int avg = (int) Math.round(scores.stream().mapToInt(Integer::intValue).average().orElse(0.0));
                session.setOverallScore(Math.max(1, Math.min(10, avg)));
            }
        }
    }

    private List<InterviewTestCase> saveTestCaseList(
        InterviewSession session,
        List<InterviewTestCaseRequest> requests
    ) {
        if (requests == null || requests.isEmpty()) {
            return List.of();
        }
        List<InterviewTestCase> items = new ArrayList<>();
        for (int i = 0; i < requests.size(); i++) {
            InterviewTestCaseRequest req = requests.get(i);
            InterviewTestCase tc = new InterviewTestCase();
            tc.setSession(session);
            tc.setTitle(req.title().trim());
            tc.setInput(req.input());
            tc.setExpectedOutput(req.expectedOutput());
            tc.setHidden(req.hidden());
            tc.setOrderIndex(i);
            items.add(tc);
        }
        return testCaseRepository.saveAll(items);
    }

    private void validateAllowedLanguage(InterviewSession session, String normalizedLang) {
        List<String> allowed = parseAllowedLanguages(session.getAllowedLanguages());
        if (!allowed.isEmpty() && !allowed.contains(normalizedLang)) {
            throw new BadRequestException(
                "Language '" + normalizedLang + "' is not enabled for this interview. Allowed: " + String.join(", ", allowed)
            );
        }
    }

    private void syncCandidateProjectRoles(InterviewSession session, ProjectRole role) {
        List<InterviewParticipant> participants = participantRepository.findAllBySessionIdWithUser(session.getId());
        for (InterviewParticipant participant : participants) {
            if (participant.getRole() == InterviewRole.CANDIDATE) {
                projectMemberRepository.findByProjectIdAndUserId(
                    session.getProject().getId(),
                    participant.getUser().getId()
                ).ifPresent(pm -> {
                    pm.setRole(role);
                    projectMemberRepository.save(pm);
                });
            }
        }
    }

    private InterviewParticipant requireParticipant(UUID sessionId, UUID userId) {
        if (!sessionRepository.existsById(sessionId)) {
            throw new ResourceNotFoundException("Interview session not found");
        }
        return participantRepository.findBySessionIdAndUserId(sessionId, userId)
            .orElseThrow(() -> new AccessDeniedException("You do not have access to this interview session"));
    }

    private InterviewParticipant requireInterviewer(UUID sessionId, UUID userId) {
        InterviewParticipant participant = requireParticipant(sessionId, userId);
        if (participant.getRole() != InterviewRole.INTERVIEWER) {
            throw new AccessDeniedException("Only the interviewer can perform this action");
        }
        return participant;
    }

    private InterviewDetailDto buildDetailDto(InterviewSession session, InterviewRole viewerRole) {
        Instant now = Instant.now();
        boolean isInterviewer = viewerRole == InterviewRole.INTERVIEWER;
        Set<UUID> onlineIds = realtimeService.getOnlineUserIds(session.getId());

        List<InterviewParticipantDto> participants = participantRepository
            .findAllBySessionIdWithUser(session.getId())
            .stream()
            .map(p -> toParticipantDto(p, onlineIds.contains(p.getUser().getId())))
            .toList();

        List<InterviewSubmissionDto> submissions = submissionRepository
            .findAllBySessionIdWithUser(session.getId())
            .stream()
            .map(sub -> toSubmissionDto(sub, viewerRole))
            .toList();

        List<InterviewInvitationDto> invitations = isInterviewer
            ? invitationRepository.findAllBySessionIdOrderByCreatedAtDesc(session.getId()).stream()
                .map(this::toInvitationDto)
                .toList()
            : List.of();

        List<InterviewNoteDto> notes = isInterviewer
            ? noteRepository.findAllBySessionIdWithAuthor(session.getId()).stream()
                .map(this::toNoteDto)
                .toList()
            : List.of();

        List<InterviewTestCaseDto> testCases = testCaseRepository
            .findAllBySessionIdOrderByOrderIndexAscCreatedAtAsc(session.getId())
            .stream()
            .map(tc -> assessmentService.toTestCaseDto(tc, viewerRole))
            .toList();

        List<InterviewChatMessageDto> chatMessages = chatMessageRepository
            .findAllBySessionIdWithSender(session.getId())
            .stream()
            .map(this::toChatDto)
            .toList();

        return new InterviewDetailDto(
            session.getId(),
            session.getProject().getId(),
            session.getSolutionFileId(),
            session.getTitle(),
            session.getRoomCode(),
            session.getProblemTitle(),
            session.getProblemDescription(),
            session.getDefaultLanguage(),
            session.getStatus(),
            session.getTimerStatus(),
            session.getDurationSeconds(),
            computeRemainingSeconds(session, now),
            session.getTimerStartedAt(),
            viewerRole,
            isInterviewer ? session.getRecommendation() : null,
            isInterviewer ? session.getOverallScore() : null,
            isInterviewer ? session.getSummaryText() : null,
            participants,
            invitations,
            submissions,
            notes,
            session.getStartedAt(),
            session.getEndedAt(),
            session.getCreatedAt(),
            session.getDescription(),
            session.getDifficulty(),
            parseAllowedLanguages(session.getAllowedLanguages()),
            session.getScheduledAt(),
            session.getPausedAt(),
            session.getCancelledAt(),
            session.getCancelReason(),
            session.isAllowCandidateAi(),
            session.getExecutionTimeLimitMs(),
            session.getMemoryLimitKb(),
            isInterviewer ? toRubricDto(session) : null,
            testCases,
            chatMessages
        );
    }

    private InterviewReportDto buildReportDto(InterviewSession session, InterviewRole viewerRole) {
        Instant now = Instant.now();
        boolean isInterviewer = viewerRole == InterviewRole.INTERVIEWER;
        Set<UUID> onlineIds = realtimeService.getOnlineUserIds(session.getId());

        int remaining = computeRemainingSeconds(session, now);
        int elapsed = Math.max(0, session.getDurationSeconds() - remaining);

        List<InterviewParticipantDto> participants = participantRepository
            .findAllBySessionIdWithUser(session.getId())
            .stream()
            .map(p -> toParticipantDto(p, onlineIds.contains(p.getUser().getId())))
            .toList();

        List<InterviewSubmissionDto> submissions = submissionRepository
            .findAllBySessionIdWithUser(session.getId())
            .stream()
            .map(sub -> toSubmissionDto(sub, viewerRole))
            .toList();

        List<InterviewNoteDto> notes = isInterviewer
            ? noteRepository.findAllBySessionIdWithAuthor(session.getId()).stream()
                .map(this::toNoteDto)
                .toList()
            : List.of();

        List<InterviewTestCaseDto> testCases = testCaseRepository
            .findAllBySessionIdOrderByOrderIndexAscCreatedAtAsc(session.getId())
            .stream()
            .map(tc -> assessmentService.toTestCaseDto(tc, viewerRole))
            .toList();

        return new InterviewReportDto(
            session.getId(),
            session.getTitle(),
            session.getRoomCode(),
            session.getProblemTitle(),
            session.getDefaultLanguage(),
            session.getStatus(),
            viewerRole,
            session.getDurationSeconds(),
            elapsed,
            submissions.size(),
            isInterviewer ? session.getRecommendation() : null,
            isInterviewer ? session.getOverallScore() : null,
            isInterviewer ? session.getSummaryText() : null,
            participants,
            submissions,
            notes,
            session.getStartedAt(),
            session.getEndedAt(),
            session.getCreatedAt(),
            session.getDescription(),
            session.getDifficulty(),
            parseAllowedLanguages(session.getAllowedLanguages()),
            session.getScheduledAt(),
            session.getCancelledAt(),
            session.getCancelReason(),
            session.isAllowCandidateAi(),
            isInterviewer ? toRubricDto(session) : null,
            testCases
        );
    }

    private EvaluationRubricDto toRubricDto(InterviewSession session) {
        return new EvaluationRubricDto(
            session.getProblemSolvingScore(),
            session.getCodeCorrectnessScore(),
            session.getCodeQualityScore(),
            session.getComplexityScore(),
            session.getCommunicationScore(),
            session.getTestingDebuggingScore(),
            session.getTechnicalUnderstandingScore(),
            session.getOverallScore(),
            session.getRecommendation(),
            session.getFeedbackText(),
            session.getSummaryText()
        );
    }

    private void ensureProjectAccess(Project project, User user, ProjectRole role) {
        ProjectMember existing = projectMemberRepository
            .findByProjectIdAndUserId(project.getId(), user.getId())
            .orElse(null);
        if (existing == null) {
            projectMemberRepository.save(new ProjectMember(project, user, role));
        } else if (existing.getRole() != role) {
            existing.setRole(role);
            projectMemberRepository.save(existing);
        }
    }

    private int computeRemainingSeconds(InterviewSession session, Instant now) {
        if (session.getTimerStatus() == TimerStatus.RUNNING && session.getTimerStartedAt() != null) {
            long elapsed = Math.max(0, Duration.between(session.getTimerStartedAt(), now).getSeconds());
            return (int) Math.max(0, session.getRemainingSecondsSnapshot() - elapsed);
        }
        return Math.max(0, session.getRemainingSecondsSnapshot());
    }

    private boolean isTerminal(InterviewStatus status) {
        return status == InterviewStatus.COMPLETED || status == InterviewStatus.CANCELLED;
    }

    private InterviewParticipantDto toParticipantDto(InterviewParticipant p, boolean online) {
        return new InterviewParticipantDto(
            p.getUser().getId(),
            p.getUser().getUsername(),
            p.getUser().getFullName(),
            p.getRole(),
            online,
            p.getJoinedAt()
        );
    }

    private InterviewInvitationDto toInvitationDto(InterviewInvitation invite) {
        return new InterviewInvitationDto(
            invite.getId(),
            invite.getToken(),
            invite.getInvitedEmail(),
            invite.isRevoked(),
            invite.getUsedAt(),
            invite.getExpiresAt(),
            invite.getCreatedAt()
        );
    }

    private InterviewSubmissionDto toSubmissionDto(InterviewSubmission sub, InterviewRole viewerRole) {
        List<InterviewTestCaseResultDto> testResults = assessmentService.deserializeResults(
            sub.getTestResultsJson(),
            viewerRole
        );
        return new InterviewSubmissionDto(
            sub.getId(),
            sub.getSubmittedBy().getId(),
            sub.getSubmittedBy().getUsername(),
            sub.getSubmittedBy().getFullName(),
            sub.getLanguage(),
            sub.getFileName(),
            sub.getSourceCode(),
            sub.getStdin(),
            sub.getExecutionStatus(),
            sub.getStdout(),
            sub.getStderr(),
            sub.getCompileOutput(),
            sub.getExecutionTime(),
            sub.getMemoryUsageKb(),
            sub.getElapsedSeconds(),
            sub.getSubmittedAt(),
            sub.getPassedTests(),
            sub.getTotalTests(),
            sub.getExecutionTimeMs(),
            testResults
        );
    }

    private InterviewNoteDto toNoteDto(InterviewNote note) {
        return new InterviewNoteDto(
            note.getId(),
            note.getAuthor().getId(),
            note.getAuthor().getUsername(),
            note.getAuthor().getFullName(),
            note.getCategory(),
            note.getContent(),
            note.getCreatedAt(),
            note.getUpdatedAt()
        );
    }

    private InterviewChatMessageDto toChatDto(InterviewChatMessage msg) {
        return new InterviewChatMessageDto(
            msg.getId(),
            msg.getSession().getId(),
            msg.getSender().getId(),
            msg.getSender().getUsername(),
            msg.getSender().getFullName(),
            msg.getContent(),
            msg.getCreatedAt()
        );
    }

    private void runAfterCommit(Runnable action) {
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    action.run();
                }
            });
        } else {
            action.run();
        }
    }

    private String generateUniqueRoomCode() {
        for (int attempt = 0; attempt < 10; attempt++) {
            StringBuilder sb = new StringBuilder("INT-");
            for (int i = 0; i < 4; i++) {
                sb.append(CODE_CHARS.charAt(RANDOM.nextInt(CODE_CHARS.length())));
            }
            sb.append('-');
            for (int i = 0; i < 4; i++) {
                sb.append(CODE_CHARS.charAt(RANDOM.nextInt(CODE_CHARS.length())));
            }
            String candidate = sb.toString();
            if (sessionRepository.findByRoomCodeIgnoreCase(candidate).isEmpty()) {
                return candidate;
            }
        }
        return "INT-" + UUID.randomUUID().toString().substring(0, 8).toUpperCase(Locale.ROOT);
    }

    private String generateInviteToken() {
        byte[] bytes = new byte[24];
        RANDOM.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    private List<String> normalizeAllowedLanguages(List<String> requested, String defaultLang) {
        List<String> source = (requested == null || requested.isEmpty())
            ? DEFAULT_ALLOWED_LANGUAGES
            : requested;
        List<String> result = new ArrayList<>();
        result.add(defaultLang);
        for (String item : source) {
            String norm = normalizeLanguage(item);
            if (!result.contains(norm)) {
                result.add(norm);
            }
        }
        return result;
    }

    private List<String> parseAllowedLanguages(String csv) {
        if (csv == null || csv.isBlank()) {
            return DEFAULT_ALLOWED_LANGUAGES;
        }
        return Arrays.stream(csv.split(","))
            .map(String::trim)
            .filter(s -> !s.isBlank())
            .distinct()
            .toList();
    }

    private static String normalizeLanguage(String lang) {
        if (lang == null || lang.isBlank()) return "java";
        return switch (lang.trim().toLowerCase(Locale.ROOT)) {
            case "python", "py" -> "python";
            case "cpp", "c++" -> "cpp";
            case "c" -> "c";
            case "javascript", "js" -> "javascript";
            case "typescript", "ts" -> "typescript";
            default -> "java";
        };
    }

    private static String normalizeNoteCategory(String category) {
        if (category == null || category.isBlank()) return "GENERAL";
        return category.trim().toUpperCase(Locale.ROOT);
    }

    private static String defaultFileNameForLanguage(String lang) {
        return switch (lang) {
            case "python" -> "solution.py";
            case "cpp" -> "solution.cpp";
            case "c" -> "solution.c";
            case "javascript" -> "solution.js";
            case "typescript" -> "solution.ts";
            default -> "Solution.java";
        };
    }

    private static String defaultStarterCodeForLanguage(String lang, String problemTitle) {
        return switch (lang) {
            case "python" -> "# " + problemTitle + "\ndef solve():\n    print(\"Hello ASTROCODE\")\n\nif __name__ == \"__main__\":\n    solve()\n";
            case "cpp" -> "// " + problemTitle + "\n#include <iostream>\nusing namespace std;\n\nint main() {\n    cout << \"Hello ASTROCODE\" << endl;\n    return 0;\n}\n";
            case "c" -> "// " + problemTitle + "\n#include <stdio.h>\n\nint main(void) {\n    printf(\"Hello ASTROCODE\\n\");\n    return 0;\n}\n";
            case "javascript" -> "// " + problemTitle + "\nfunction solve() {\n  console.log('Hello ASTROCODE');\n}\nsolve();\n";
            case "typescript" -> "// " + problemTitle + "\nexport function solve(): void {\n  console.log('Hello ASTROCODE');\n}\nsolve();\n";
            default -> "// " + problemTitle + "\npublic class Solution {\n    public static void main(String[] args) {\n        System.out.println(\"Hello ASTROCODE\");\n    }\n}\n";
        };
    }

    private static boolean isBlank(String val) {
        return val == null || val.isBlank();
    }

    private static String trimToNull(String val) {
        if (val == null || val.isBlank()) return null;
        return val.trim();
    }
}
