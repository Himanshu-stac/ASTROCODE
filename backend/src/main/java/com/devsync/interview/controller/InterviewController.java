package com.devsync.interview.controller;

import com.devsync.ai.dto.AIChatRequest;
import com.devsync.ai.dto.AIChatResponse;
import com.devsync.auth.security.DevSyncUserDetails;
import com.devsync.interview.dto.CreateInterviewInvitationRequest;
import com.devsync.interview.dto.CreateInterviewRequest;
import com.devsync.interview.dto.EndInterviewRequest;
import com.devsync.interview.dto.EvaluationRubricDto;
import com.devsync.interview.dto.EvaluationRubricRequest;
import com.devsync.interview.dto.InterviewAiAdvisorResponse;
import com.devsync.interview.dto.InterviewAiEvaluateRequest;
import com.devsync.interview.dto.InterviewChatMessageDto;
import com.devsync.interview.dto.InterviewChatRequest;
import com.devsync.interview.dto.InterviewDetailDto;
import com.devsync.interview.dto.InterviewInvitationDto;
import com.devsync.interview.dto.InterviewLifecycleRequest;
import com.devsync.interview.dto.InterviewNoteDto;
import com.devsync.interview.dto.InterviewNoteRequest;
import com.devsync.interview.dto.InterviewReportDto;
import com.devsync.interview.dto.InterviewRunTestsRequest;
import com.devsync.interview.dto.InterviewSettingsRequest;
import com.devsync.interview.dto.InterviewSubmissionDto;
import com.devsync.interview.dto.InterviewSummaryListDto;
import com.devsync.interview.dto.InterviewTestCaseDto;
import com.devsync.interview.dto.InterviewTestCaseRequest;
import com.devsync.interview.dto.InterviewTestSuiteRunDto;
import com.devsync.interview.dto.JoinInterviewRequest;
import com.devsync.interview.dto.SubmitSolutionRequest;
import com.devsync.interview.dto.TimerActionRequest;
import com.devsync.interview.dto.UpdateProblemRequest;
import com.devsync.interview.service.InterviewAiAdvisorService;
import com.devsync.interview.service.InterviewService;
import com.devsync.rtc.dto.CallParticipantDto;
import com.devsync.rtc.dto.RtcConfigResponse;
import jakarta.validation.Valid;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/interviews")
public class InterviewController {

    private final InterviewService interviewService;
    private final InterviewAiAdvisorService aiAdvisorService;

    public InterviewController(
        InterviewService interviewService,
        InterviewAiAdvisorService aiAdvisorService
    ) {
        this.interviewService = interviewService;
        this.aiAdvisorService = aiAdvisorService;
    }

    @GetMapping
    public ResponseEntity<List<InterviewSummaryListDto>> listSessions(
        @AuthenticationPrincipal DevSyncUserDetails principal
    ) {
        return ResponseEntity.ok(interviewService.listSessions(principal.getId()));
    }

    @PostMapping
    public ResponseEntity<InterviewDetailDto> createSession(
        @AuthenticationPrincipal DevSyncUserDetails principal,
        @Valid @RequestBody CreateInterviewRequest request
    ) {
        return ResponseEntity.status(HttpStatus.CREATED)
            .body(interviewService.createSession(principal.getId(), request));
    }

    @GetMapping("/{sessionId}")
    public ResponseEntity<InterviewDetailDto> getSessionDetail(
        @PathVariable UUID sessionId,
        @AuthenticationPrincipal DevSyncUserDetails principal
    ) {
        return ResponseEntity.ok(interviewService.getSessionDetail(sessionId, principal.getId()));
    }

    @PostMapping("/join")
    public ResponseEntity<InterviewDetailDto> joinSession(
        @AuthenticationPrincipal DevSyncUserDetails principal,
        @RequestBody JoinInterviewRequest request
    ) {
        return ResponseEntity.ok(interviewService.joinSession(principal.getId(), request));
    }

    @PostMapping("/{sessionId}/lifecycle")
    public ResponseEntity<InterviewDetailDto> controlLifecycle(
        @PathVariable UUID sessionId,
        @AuthenticationPrincipal DevSyncUserDetails principal,
        @Valid @RequestBody InterviewLifecycleRequest request
    ) {
        return ResponseEntity.ok(interviewService.controlLifecycle(sessionId, principal.getId(), request));
    }

    @PatchMapping("/{sessionId}/settings")
    public ResponseEntity<InterviewDetailDto> updateSettings(
        @PathVariable UUID sessionId,
        @AuthenticationPrincipal DevSyncUserDetails principal,
        @Valid @RequestBody InterviewSettingsRequest request
    ) {
        return ResponseEntity.ok(interviewService.updateSettings(sessionId, principal.getId(), request));
    }

    @GetMapping("/{sessionId}/invitations")
    public ResponseEntity<List<InterviewInvitationDto>> listInvitations(
        @PathVariable UUID sessionId,
        @AuthenticationPrincipal DevSyncUserDetails principal
    ) {
        return ResponseEntity.ok(interviewService.listInvitations(sessionId, principal.getId()));
    }

    @PostMapping("/{sessionId}/invitations")
    public ResponseEntity<InterviewInvitationDto> createInvitation(
        @PathVariable UUID sessionId,
        @AuthenticationPrincipal DevSyncUserDetails principal,
        @Valid @RequestBody(required = false) CreateInterviewInvitationRequest request
    ) {
        return ResponseEntity.status(HttpStatus.CREATED)
            .body(interviewService.createInvitation(sessionId, principal.getId(), request));
    }

    @DeleteMapping("/{sessionId}/invitations/{invitationId}")
    public ResponseEntity<Void> revokeInvitation(
        @PathVariable UUID sessionId,
        @PathVariable UUID invitationId,
        @AuthenticationPrincipal DevSyncUserDetails principal
    ) {
        interviewService.revokeInvitation(sessionId, invitationId, principal.getId());
        return ResponseEntity.noContent().build();
    }

    @PutMapping("/{sessionId}/problem")
    public ResponseEntity<InterviewDetailDto> updateProblem(
        @PathVariable UUID sessionId,
        @AuthenticationPrincipal DevSyncUserDetails principal,
        @Valid @RequestBody UpdateProblemRequest request
    ) {
        return ResponseEntity.ok(interviewService.updateProblem(sessionId, principal.getId(), request));
    }

    @PutMapping("/{sessionId}/test-cases")
    public ResponseEntity<List<InterviewTestCaseDto>> replaceTestCases(
        @PathVariable UUID sessionId,
        @AuthenticationPrincipal DevSyncUserDetails principal,
        @Valid @RequestBody List<@Valid InterviewTestCaseRequest> requests
    ) {
        return ResponseEntity.ok(interviewService.replaceTestCases(sessionId, principal.getId(), requests));
    }

    @PostMapping("/{sessionId}/test-cases")
    public ResponseEntity<InterviewTestCaseDto> addTestCase(
        @PathVariable UUID sessionId,
        @AuthenticationPrincipal DevSyncUserDetails principal,
        @Valid @RequestBody InterviewTestCaseRequest request
    ) {
        return ResponseEntity.status(HttpStatus.CREATED)
            .body(interviewService.addTestCase(sessionId, principal.getId(), request));
    }

    @DeleteMapping("/{sessionId}/test-cases/{testCaseId}")
    public ResponseEntity<Void> deleteTestCase(
        @PathVariable UUID sessionId,
        @PathVariable UUID testCaseId,
        @AuthenticationPrincipal DevSyncUserDetails principal
    ) {
        interviewService.deleteTestCase(sessionId, testCaseId, principal.getId());
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/{sessionId}/run-tests")
    public ResponseEntity<InterviewTestSuiteRunDto> runTests(
        @PathVariable UUID sessionId,
        @AuthenticationPrincipal DevSyncUserDetails principal,
        @Valid @RequestBody InterviewRunTestsRequest request
    ) {
        return ResponseEntity.ok(interviewService.runTests(sessionId, principal.getId(), request));
    }

    @PostMapping("/{sessionId}/timer")
    public ResponseEntity<InterviewDetailDto> controlTimer(
        @PathVariable UUID sessionId,
        @AuthenticationPrincipal DevSyncUserDetails principal,
        @Valid @RequestBody TimerActionRequest request
    ) {
        return ResponseEntity.ok(interviewService.controlTimer(sessionId, principal.getId(), request));
    }

    @PostMapping("/{sessionId}/submit")
    public ResponseEntity<InterviewSubmissionDto> submitSolution(
        @PathVariable UUID sessionId,
        @AuthenticationPrincipal DevSyncUserDetails principal,
        @Valid @RequestBody SubmitSolutionRequest request
    ) {
        return ResponseEntity.status(HttpStatus.CREATED)
            .body(interviewService.submitSolution(sessionId, principal.getId(), request));
    }

    @GetMapping("/{sessionId}/chat")
    public ResponseEntity<List<InterviewChatMessageDto>> listChat(
        @PathVariable UUID sessionId,
        @AuthenticationPrincipal DevSyncUserDetails principal
    ) {
        return ResponseEntity.ok(interviewService.listChatMessages(sessionId, principal.getId()));
    }

    @PostMapping("/{sessionId}/chat")
    public ResponseEntity<InterviewChatMessageDto> sendChat(
        @PathVariable UUID sessionId,
        @AuthenticationPrincipal DevSyncUserDetails principal,
        @Valid @RequestBody InterviewChatRequest request
    ) {
        return ResponseEntity.status(HttpStatus.CREATED)
            .body(interviewService.sendChatMessage(sessionId, principal.getId(), request));
    }

    @GetMapping("/{sessionId}/rtc/config")
    public ResponseEntity<RtcConfigResponse> getRtcConfig(
        @PathVariable UUID sessionId,
        @AuthenticationPrincipal DevSyncUserDetails principal
    ) {
        return ResponseEntity.ok(interviewService.getRtcConfig(sessionId, principal.getId()));
    }

    @GetMapping("/{sessionId}/rtc/participants")
    public ResponseEntity<List<CallParticipantDto>> getCallParticipants(
        @PathVariable UUID sessionId,
        @AuthenticationPrincipal DevSyncUserDetails principal
    ) {
        return ResponseEntity.ok(interviewService.getCallParticipants(sessionId, principal.getId()));
    }

    @GetMapping("/{sessionId}/notes")
    public ResponseEntity<List<InterviewNoteDto>> listNotes(
        @PathVariable UUID sessionId,
        @AuthenticationPrincipal DevSyncUserDetails principal
    ) {
        return ResponseEntity.ok(interviewService.listNotes(sessionId, principal.getId()));
    }

    @PostMapping("/{sessionId}/notes")
    public ResponseEntity<InterviewNoteDto> createNote(
        @PathVariable UUID sessionId,
        @AuthenticationPrincipal DevSyncUserDetails principal,
        @Valid @RequestBody InterviewNoteRequest request
    ) {
        return ResponseEntity.status(HttpStatus.CREATED)
            .body(interviewService.createNote(sessionId, principal.getId(), request));
    }

    @PutMapping("/{sessionId}/notes/{noteId}")
    public ResponseEntity<InterviewNoteDto> updateNote(
        @PathVariable UUID sessionId,
        @PathVariable UUID noteId,
        @AuthenticationPrincipal DevSyncUserDetails principal,
        @Valid @RequestBody InterviewNoteRequest request
    ) {
        return ResponseEntity.ok(interviewService.updateNote(sessionId, noteId, principal.getId(), request));
    }

    @DeleteMapping("/{sessionId}/notes/{noteId}")
    public ResponseEntity<Void> deleteNote(
        @PathVariable UUID sessionId,
        @PathVariable UUID noteId,
        @AuthenticationPrincipal DevSyncUserDetails principal
    ) {
        interviewService.deleteNote(sessionId, noteId, principal.getId());
        return ResponseEntity.noContent().build();
    }

    @PutMapping("/{sessionId}/evaluation")
    public ResponseEntity<EvaluationRubricDto> updateEvaluation(
        @PathVariable UUID sessionId,
        @AuthenticationPrincipal DevSyncUserDetails principal,
        @Valid @RequestBody EvaluationRubricRequest request
    ) {
        return ResponseEntity.ok(interviewService.updateEvaluation(sessionId, principal.getId(), request));
    }

    @PostMapping("/{sessionId}/ai-evaluate")
    public ResponseEntity<InterviewAiAdvisorResponse> aiEvaluate(
        @PathVariable UUID sessionId,
        @AuthenticationPrincipal DevSyncUserDetails principal,
        @Valid @RequestBody InterviewAiEvaluateRequest request
    ) {
        return ResponseEntity.ok(aiAdvisorService.evaluateForInterviewer(sessionId, principal.getId(), request));
    }

    @PostMapping("/{sessionId}/ai-assist")
    public ResponseEntity<AIChatResponse> aiAssistParticipant(
        @PathVariable UUID sessionId,
        @AuthenticationPrincipal DevSyncUserDetails principal,
        @Valid @RequestBody AIChatRequest request
    ) {
        return ResponseEntity.ok(aiAdvisorService.assistParticipant(sessionId, principal.getId(), request));
    }

    @PostMapping("/{sessionId}/end")
    public ResponseEntity<InterviewReportDto> endSession(
        @PathVariable UUID sessionId,
        @AuthenticationPrincipal DevSyncUserDetails principal,
        @Valid @RequestBody(required = false) EndInterviewRequest request
    ) {
        return ResponseEntity.ok(interviewService.endSession(sessionId, principal.getId(), request));
    }

    @GetMapping("/{sessionId}/summary")
    public ResponseEntity<InterviewReportDto> getSummaryReport(
        @PathVariable UUID sessionId,
        @AuthenticationPrincipal DevSyncUserDetails principal
    ) {
        return ResponseEntity.ok(interviewService.getSummaryReport(sessionId, principal.getId()));
    }
}
