package com.devsync.interview.service;

import com.devsync.auth.model.User;
import com.devsync.auth.repository.UserRepository;
import com.devsync.common.exception.BadRequestException;
import com.devsync.common.exception.ResourceNotFoundException;
import com.devsync.interview.dto.CreateInterviewInvitationRequest;
import com.devsync.interview.dto.CreateInterviewRequest;
import com.devsync.interview.dto.EndInterviewRequest;
import com.devsync.interview.dto.InterviewDetailDto;
import com.devsync.interview.dto.InterviewInvitationDto;
import com.devsync.interview.dto.InterviewNoteDto;
import com.devsync.interview.dto.InterviewNoteRequest;
import com.devsync.interview.dto.InterviewParticipantDto;
import com.devsync.interview.dto.InterviewReportDto;
import com.devsync.interview.dto.InterviewSubmissionDto;
import com.devsync.interview.dto.InterviewSummaryListDto;
import com.devsync.interview.dto.JoinInterviewRequest;
import com.devsync.interview.dto.SubmitSolutionRequest;
import com.devsync.interview.dto.TimerActionRequest;
import com.devsync.interview.dto.UpdateProblemRequest;
import com.devsync.interview.model.InterviewInvitation;
import com.devsync.interview.model.InterviewNote;
import com.devsync.interview.model.InterviewParticipant;
import com.devsync.interview.model.InterviewRecommendation;
import com.devsync.interview.model.InterviewRole;
import com.devsync.interview.model.InterviewSession;
import com.devsync.interview.model.InterviewStatus;
import com.devsync.interview.model.InterviewSubmission;
import com.devsync.interview.model.TimerStatus;
import com.devsync.interview.repository.InterviewInvitationRepository;
import com.devsync.interview.repository.InterviewNoteRepository;
import com.devsync.interview.repository.InterviewParticipantRepository;
import com.devsync.interview.repository.InterviewSessionRepository;
import com.devsync.interview.repository.InterviewSubmissionRepository;
import com.devsync.project.model.FileNodeType;
import com.devsync.project.model.Project;
import com.devsync.project.model.ProjectFile;
import com.devsync.project.model.ProjectMember;
import com.devsync.project.model.ProjectRole;
import com.devsync.project.repository.ProjectFileRepository;
import com.devsync.project.repository.ProjectMemberRepository;
import com.devsync.project.repository.ProjectRepository;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Base64;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

@Service
public class InterviewService {

    private static final String CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    private static final SecureRandom RANDOM = new SecureRandom();

    private final InterviewSessionRepository sessionRepository;
    private final InterviewParticipantRepository participantRepository;
    private final InterviewInvitationRepository invitationRepository;
    private final InterviewSubmissionRepository submissionRepository;
    private final InterviewNoteRepository noteRepository;
    private final ProjectRepository projectRepository;
    private final ProjectMemberRepository projectMemberRepository;
    private final ProjectFileRepository fileRepository;
    private final UserRepository userRepository;
    private final InterviewRealtimeService realtimeService;

    public InterviewService(
        InterviewSessionRepository sessionRepository,
        InterviewParticipantRepository participantRepository,
        InterviewInvitationRepository invitationRepository,
        InterviewSubmissionRepository submissionRepository,
        InterviewNoteRepository noteRepository,
        ProjectRepository projectRepository,
        ProjectMemberRepository projectMemberRepository,
        ProjectFileRepository fileRepository,
        UserRepository userRepository,
        InterviewRealtimeService realtimeService
    ) {
        this.sessionRepository = sessionRepository;
        this.participantRepository = participantRepository;
        this.invitationRepository = invitationRepository;
        this.submissionRepository = submissionRepository;
        this.noteRepository = noteRepository;
        this.projectRepository = projectRepository;
        this.projectMemberRepository = projectMemberRepository;
        this.fileRepository = fileRepository;
        this.userRepository = userRepository;
        this.realtimeService = realtimeService;
    }

    @Transactional
    public InterviewDetailDto createSession(UUID actorId, CreateInterviewRequest request) {
        User interviewer = userRepository.findById(actorId)
            .orElseThrow(() -> new ResourceNotFoundException("User not found"));

        String lang = normalizeLanguage(request.defaultLanguage());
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

        InterviewSession session = new InterviewSession();
        session.setProject(project);
        session.setSolutionFileId(solutionFile.getId());
        session.setTitle(title);
        session.setRoomCode(generateUniqueRoomCode());
        session.setProblemTitle(request.problemTitle().trim());
        session.setProblemDescription(request.problemDescription().trim());
        session.setDefaultLanguage(lang);
        session.setStatus(InterviewStatus.ACTIVE);
        session.setTimerStatus(TimerStatus.IDLE);
        session.setDurationSeconds(durationSeconds);
        session.setRemainingSecondsSnapshot(durationSeconds);
        session.setCreatedBy(interviewer);
        session = sessionRepository.save(session);

        participantRepository.save(new InterviewParticipant(session, interviewer, InterviewRole.INTERVIEWER));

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
                    session.getEndedAt()
                );
            })
            .toList();
    }

    @Transactional(readOnly = true)
    public InterviewDetailDto getSessionDetail(UUID sessionId, UUID actorId) {
        InterviewParticipant participant = requireParticipant(sessionId, actorId);
        return buildDetailDto(participant.getSession(), participant.getRole());
    }

    @Transactional
    public InterviewInvitationDto createInvitation(
        UUID sessionId,
        UUID actorId,
        CreateInterviewInvitationRequest request
    ) {
        InterviewParticipant interviewer = requireInterviewer(sessionId, actorId);
        InterviewSession session = interviewer.getSession();
        if (session.getStatus() == InterviewStatus.COMPLETED) {
            throw new BadRequestException("Cannot create invitations for a completed interview session");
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

        if (session.getStatus() == InterviewStatus.COMPLETED) {
            throw new BadRequestException("This interview session has already ended");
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
        ensureProjectAccess(session.getProject(), user, ProjectRole.EDITOR);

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
    public InterviewDetailDto updateProblem(
        UUID sessionId,
        UUID actorId,
        UpdateProblemRequest request
    ) {
        InterviewParticipant interviewer = requireInterviewer(sessionId, actorId);
        InterviewSession session = interviewer.getSession();
        if (session.getStatus() == InterviewStatus.COMPLETED) {
            throw new BadRequestException("Cannot edit problem statement after interview completion");
        }

        session.setProblemTitle(request.problemTitle().trim());
        session.setProblemDescription(request.problemDescription().trim());
        if (!isBlank(request.defaultLanguage())) {
            session.setDefaultLanguage(normalizeLanguage(request.defaultLanguage()));
        }
        session = sessionRepository.save(session);

        String pTitle = session.getProblemTitle();
        String pDesc = session.getProblemDescription();
        String pLang = session.getDefaultLanguage();
        runAfterCommit(() -> realtimeService.broadcastProblemUpdate(sessionId, pTitle, pDesc, pLang));

        return buildDetailDto(session, InterviewRole.INTERVIEWER);
    }

    @Transactional
    public InterviewDetailDto controlTimer(
        UUID sessionId,
        UUID actorId,
        TimerActionRequest request
    ) {
        InterviewParticipant interviewer = requireInterviewer(sessionId, actorId);
        InterviewSession session = interviewer.getSession();
        if (session.getStatus() == InterviewStatus.COMPLETED) {
            throw new BadRequestException("Cannot modify timer for a completed interview session");
        }

        String action = request.action().trim().toUpperCase(Locale.ROOT);
        Instant now = Instant.now();

        switch (action) {
            case "START" -> {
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
        if (session.getStatus() == InterviewStatus.COMPLETED) {
            throw new BadRequestException("Interview session has ended; new submissions are closed");
        }

        Instant now = Instant.now();
        int remaining = computeRemainingSeconds(session, now);
        int elapsed = Math.max(0, session.getDurationSeconds() - remaining);

        String lang = normalizeLanguage(request.language());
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
        submission.setExecutionStatus(trimToNull(request.executionStatus()));
        submission.setStdout(request.stdout());
        submission.setStderr(request.stderr());
        submission.setCompileOutput(request.compileOutput());
        submission.setExecutionTime(trimToNull(request.executionTime()));
        submission.setMemoryUsageKb(request.memoryUsageKb());
        submission.setElapsedSeconds(elapsed);
        submission = submissionRepository.save(submission);

        InterviewSubmissionDto dto = toSubmissionDto(submission);
        runAfterCommit(() -> realtimeService.broadcastSubmissionCreated(sessionId, dto));
        return dto;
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
    public InterviewReportDto endSession(UUID sessionId, UUID actorId, EndInterviewRequest request) {
        InterviewParticipant interviewer = requireInterviewer(sessionId, actorId);
        InterviewSession session = interviewer.getSession();

        Instant now = Instant.now();
        int remaining = computeRemainingSeconds(session, now);
        session.setRemainingSecondsSnapshot(remaining);
        session.setTimerStartedAt(null);
        session.setTimerStatus(TimerStatus.ENDED);
        session.setStatus(InterviewStatus.COMPLETED);
        if (session.getEndedAt() == null) {
            session.setEndedAt(now);
        }

        if (request != null) {
            if (request.recommendation() != null) {
                session.setRecommendation(request.recommendation());
            } else if (session.getRecommendation() == null) {
                session.setRecommendation(InterviewRecommendation.PENDING);
            }
            if (request.overallScore() != null) {
                session.setOverallScore(request.overallScore());
            }
            if (request.summaryText() != null) {
                session.setSummaryText(trimToNull(request.summaryText()));
            }
        } else if (session.getRecommendation() == null) {
            session.setRecommendation(InterviewRecommendation.PENDING);
        }

        session = sessionRepository.save(session);

        // Downgrade candidate permissions on the backing project to read-only VIEWER
        List<InterviewParticipant> participants = participantRepository.findAllBySessionIdWithUser(sessionId);
        for (InterviewParticipant participant : participants) {
            if (participant.getRole() == InterviewRole.CANDIDATE) {
                projectMemberRepository.findByProjectIdAndUserId(
                    session.getProject().getId(),
                    participant.getUser().getId()
                ).ifPresent(pm -> {
                    pm.setRole(ProjectRole.VIEWER);
                    projectMemberRepository.save(pm);
                });
            }
        }

        Instant endedAt = session.getEndedAt();
        runAfterCommit(() -> realtimeService.broadcastSessionEnded(sessionId, endedAt));

        return buildReportDto(session, InterviewRole.INTERVIEWER);
    }

    @Transactional(readOnly = true)
    public InterviewReportDto getSummaryReport(UUID sessionId, UUID actorId) {
        InterviewParticipant participant = requireParticipant(sessionId, actorId);
        return buildReportDto(participant.getSession(), participant.getRole());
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
            .map(this::toSubmissionDto)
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
            session.getCreatedAt()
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
            .map(this::toSubmissionDto)
            .toList();

        List<InterviewNoteDto> notes = isInterviewer
            ? noteRepository.findAllBySessionIdWithAuthor(session.getId()).stream()
                .map(this::toNoteDto)
                .toList()
            : List.of();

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
            session.getCreatedAt()
        );
    }

    private void ensureProjectAccess(Project project, User user, ProjectRole role) {
        ProjectMember existing = projectMemberRepository
            .findByProjectIdAndUserId(project.getId(), user.getId())
            .orElse(null);
        if (existing == null) {
            projectMemberRepository.save(new ProjectMember(project, user, role));
        } else if (existing.getRole() == ProjectRole.VIEWER && role == ProjectRole.EDITOR) {
            existing.setRole(ProjectRole.EDITOR);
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

    private InterviewSubmissionDto toSubmissionDto(InterviewSubmission sub) {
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
            sub.getSubmittedAt()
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
