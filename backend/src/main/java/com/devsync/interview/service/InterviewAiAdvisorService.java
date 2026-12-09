package com.devsync.interview.service;

import com.devsync.ai.dto.AIChatRequest;
import com.devsync.ai.dto.AIChatResponse;
import com.devsync.ai.model.AIActionType;
import com.devsync.ai.provider.LLMRequest;
import com.devsync.ai.provider.LLMResponse;
import com.devsync.ai.service.AIService;
import com.devsync.common.exception.BadRequestException;
import com.devsync.common.exception.ResourceNotFoundException;
import com.devsync.interview.dto.InterviewAiAdvisorResponse;
import com.devsync.interview.dto.InterviewAiEvaluateRequest;
import com.devsync.interview.model.InterviewNote;
import com.devsync.interview.model.InterviewParticipant;
import com.devsync.interview.model.InterviewRole;
import com.devsync.interview.model.InterviewSession;
import com.devsync.interview.model.InterviewSubmission;
import com.devsync.interview.repository.InterviewNoteRepository;
import com.devsync.interview.repository.InterviewParticipantRepository;
import com.devsync.interview.repository.InterviewSessionRepository;
import com.devsync.interview.repository.InterviewSubmissionRepository;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Connects ASTROCODE's Gemini-backed AI service to technical interviews while enforcing
 * interviewer-only advisory evaluations and per-interview candidate AI restrictions.
 */
@Service
public class InterviewAiAdvisorService {

    private final InterviewSessionRepository sessionRepository;
    private final InterviewParticipantRepository participantRepository;
    private final InterviewSubmissionRepository submissionRepository;
    private final InterviewNoteRepository noteRepository;
    private final AIService aiService;

    public InterviewAiAdvisorService(
        InterviewSessionRepository sessionRepository,
        InterviewParticipantRepository participantRepository,
        InterviewSubmissionRepository submissionRepository,
        InterviewNoteRepository noteRepository,
        AIService aiService
    ) {
        this.sessionRepository = sessionRepository;
        this.participantRepository = participantRepository;
        this.submissionRepository = submissionRepository;
        this.noteRepository = noteRepository;
        this.aiService = aiService;
    }

    @Transactional
    public InterviewAiAdvisorResponse evaluateForInterviewer(
        UUID sessionId,
        UUID actorId,
        InterviewAiEvaluateRequest request
    ) {
        InterviewSession session = sessionRepository.findById(sessionId)
            .orElseThrow(() -> new ResourceNotFoundException("Interview session not found"));
        InterviewParticipant participant = participantRepository.findBySessionIdAndUserId(sessionId, actorId)
            .orElseThrow(() -> new AccessDeniedException("You do not have access to this interview session"));
        if (participant.getRole() != InterviewRole.INTERVIEWER) {
            throw new AccessDeniedException("Only the interviewer can generate AI evaluation insights");
        }

        String actionKey = request.action().trim().toUpperCase(Locale.ROOT);
        AIActionType mappedAction = switch (actionKey) {
            case "CODE_QUALITY" -> AIActionType.REVIEW_QUALITY;
            case "COMPLEXITY_ANALYSIS" -> AIActionType.TIME_COMPLEXITY;
            case "IMPROVEMENTS" -> AIActionType.OPTIMIZE_CODE;
            case "PERFORMANCE_SUMMARY", "FOLLOW_UP_QUESTIONS" -> AIActionType.CHAT;
            default -> throw new BadRequestException("Unsupported AI evaluation action: " + actionKey);
        };

        List<InterviewSubmission> submissions = submissionRepository.findAllBySessionIdWithUser(sessionId);
        InterviewSubmission latestSub = submissions.isEmpty() ? null : submissions.get(0);
        String code = (request.sourceCode() != null && !request.sourceCode().isBlank())
            ? request.sourceCode()
            : (latestSub != null ? latestSub.getSourceCode() : "");
        String lang = (request.language() != null && !request.language().isBlank())
            ? request.language().trim()
            : session.getDefaultLanguage();

        String promptText = buildAdvisorPrompt(session, actionKey, submissions, latestSub, request.prompt());
        LLMResponse response = aiService.generateAdvisoryCompletion(
            actorId,
            new LLMRequest(
                mappedAction,
                promptText,
                lang,
                latestSub != null ? latestSub.getFileName() : "Solution",
                code,
                null,
                latestSub != null ? latestSub.getCompileOutput() : null,
                List.of()
            )
        );

        UUID savedNoteId = null;
        if (Boolean.TRUE.equals(request.saveAsNote())) {
            InterviewNote note = new InterviewNote();
            note.setSession(session);
            note.setAuthor(participant.getUser());
            note.setCategory("AI_ADVISORY");
            note.setContent("[Advisory AI - " + actionKey + "]\n" + response.content());
            savedNoteId = noteRepository.save(note).getId();
        }

        return new InterviewAiAdvisorResponse(
            true,
            actionKey,
            response.provider(),
            response.model(),
            response.content(),
            savedNoteId,
            response.latencyMs(),
            response.fallbackUsed(),
            response.totalTokens()
        );
    }

    @Transactional
    public AIChatResponse assistParticipant(UUID sessionId, UUID actorId, AIChatRequest request) {
        InterviewSession session = sessionRepository.findById(sessionId)
            .orElseThrow(() -> new ResourceNotFoundException("Interview session not found"));
        InterviewParticipant participant = participantRepository.findBySessionIdAndUserId(sessionId, actorId)
            .orElseThrow(() -> new AccessDeniedException("You do not have access to this interview session"));

        if (participant.getRole() == InterviewRole.CANDIDATE && !session.isAllowCandidateAi()) {
            throw new AccessDeniedException(
                "AI assistance is disabled for candidates during this restricted interview unless permitted by the interviewer"
            );
        }

        AIChatRequest scoped = new AIChatRequest(
            request.conversationId(),
            session.getProject().getId(),
            request.actionType(),
            request.prompt(),
            request.language() != null ? request.language() : session.getDefaultLanguage(),
            request.fileName(),
            request.selectedCode(),
            request.fileContent(),
            request.compilationError()
        );
        return aiService.chat(actorId, scoped);
    }

    private String buildAdvisorPrompt(
        InterviewSession session,
        String actionKey,
        List<InterviewSubmission> submissions,
        InterviewSubmission latestSub,
        String extraPrompt
    ) {
        StringBuilder sb = new StringBuilder();
        sb.append("Advisory Interview Evaluation Task (interviewer decides final outcome):\n");
        sb.append("Problem Title: ").append(session.getProblemTitle())
            .append(" (Difficulty: ").append(session.getDifficulty().name()).append(")\n");
        if (latestSub != null && latestSub.getExecutionStatus() != null) {
            sb.append("Latest Submission Verdict: ").append(latestSub.getExecutionStatus());
            if (latestSub.getPassedTests() != null && latestSub.getTotalTests() != null) {
                sb.append(" (").append(latestSub.getPassedTests()).append("/").append(latestSub.getTotalTests()).append(" tests)");
            }
            sb.append("\n");
        }
        sb.append("Total Submissions: ").append(submissions.size()).append("\n");
        switch (actionKey) {
            case "CODE_QUALITY" -> sb.append("Evaluate code readability, structure, modularity, edge-case handling, and defensive checks.\n");
            case "COMPLEXITY_ANALYSIS" -> sb.append("Analyze exact time and space complexity (Big-O) and state whether optimal.\n");
            case "IMPROVEMENTS" -> sb.append("Suggest targeted algorithmic, correctness, and maintainability improvements.\n");
            case "PERFORMANCE_SUMMARY" -> sb.append("Synthesize an advisory interview summary covering strengths, gaps, correctness, and complexity.\n");
            case "FOLLOW_UP_QUESTIONS" -> sb.append("Propose 3 concise technical follow-up interview questions probing edge cases, scaling, and complexity.\n");
            default -> {}
        }
        if (extraPrompt != null && !extraPrompt.isBlank()) {
            sb.append("Interviewer focus: ").append(extraPrompt.trim()).append("\n");
        }
        return sb.toString();
    }
}
