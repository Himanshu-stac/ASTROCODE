package com.devsync.interview.controller;

import com.devsync.auth.security.DevSyncUserDetails;
import com.devsync.interview.dto.CreateInterviewInvitationRequest;
import com.devsync.interview.dto.CreateInterviewRequest;
import com.devsync.interview.dto.EndInterviewRequest;
import com.devsync.interview.dto.InterviewDetailDto;
import com.devsync.interview.dto.InterviewInvitationDto;
import com.devsync.interview.dto.InterviewNoteDto;
import com.devsync.interview.dto.InterviewNoteRequest;
import com.devsync.interview.dto.InterviewReportDto;
import com.devsync.interview.dto.InterviewSubmissionDto;
import com.devsync.interview.dto.InterviewSummaryListDto;
import com.devsync.interview.dto.JoinInterviewRequest;
import com.devsync.interview.dto.SubmitSolutionRequest;
import com.devsync.interview.dto.TimerActionRequest;
import com.devsync.interview.dto.UpdateProblemRequest;
import com.devsync.interview.service.InterviewService;
import jakarta.validation.Valid;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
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

    public InterviewController(InterviewService interviewService) {
        this.interviewService = interviewService;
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

    @PostMapping("/{sessionId}/invitations")
    public ResponseEntity<InterviewInvitationDto> createInvitation(
        @PathVariable UUID sessionId,
        @AuthenticationPrincipal DevSyncUserDetails principal,
        @Valid @RequestBody(required = false) CreateInterviewInvitationRequest request
    ) {
        return ResponseEntity.status(HttpStatus.CREATED)
            .body(interviewService.createInvitation(sessionId, principal.getId(), request));
    }

    @PutMapping("/{sessionId}/problem")
    public ResponseEntity<InterviewDetailDto> updateProblem(
        @PathVariable UUID sessionId,
        @AuthenticationPrincipal DevSyncUserDetails principal,
        @Valid @RequestBody UpdateProblemRequest request
    ) {
        return ResponseEntity.ok(interviewService.updateProblem(sessionId, principal.getId(), request));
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
