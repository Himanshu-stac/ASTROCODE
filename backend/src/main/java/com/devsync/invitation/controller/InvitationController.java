package com.devsync.invitation.controller;

import com.devsync.auth.security.DevSyncUserDetails;
import com.devsync.invitation.dto.CreateInvitationRequest;
import com.devsync.invitation.dto.InvitationPageResponse;
import com.devsync.invitation.dto.InvitationResponse;
import com.devsync.invitation.model.CollaborationInvitationStatus;
import com.devsync.invitation.service.CollaborationInvitationService;
import com.devsync.project.dto.ProjectMemberResponse;
import jakarta.validation.Valid;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class InvitationController {

    private final CollaborationInvitationService invitationService;

    public InvitationController(CollaborationInvitationService invitationService) {
        this.invitationService = invitationService;
    }

    @PostMapping("/api/projects/{projectId}/invitations")
    public ResponseEntity<InvitationResponse> createInvitation(
        @PathVariable UUID projectId,
        @AuthenticationPrincipal DevSyncUserDetails principal,
        @Valid @RequestBody CreateInvitationRequest request
    ) {
        InvitationResponse created = invitationService.createInvitation(projectId, principal.getId(), request);
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    @GetMapping("/api/projects/{projectId}/invitations")
    public ResponseEntity<InvitationPageResponse> getProjectInvitations(
        @PathVariable UUID projectId,
        @AuthenticationPrincipal DevSyncUserDetails principal,
        @RequestParam(required = false) CollaborationInvitationStatus status,
        @RequestParam(defaultValue = "0") int page,
        @RequestParam(defaultValue = "20") int size
    ) {
        return ResponseEntity.ok(
            invitationService.getProjectInvitations(projectId, principal.getId(), status, page, size)
        );
    }

    @GetMapping("/api/invitations/received")
    public ResponseEntity<InvitationPageResponse> getReceivedInvitations(
        @AuthenticationPrincipal DevSyncUserDetails principal,
        @RequestParam(required = false) CollaborationInvitationStatus status,
        @RequestParam(required = false) String search,
        @RequestParam(defaultValue = "0") int page,
        @RequestParam(defaultValue = "20") int size
    ) {
        return ResponseEntity.ok(
            invitationService.getReceivedInvitations(principal.getId(), status, search, page, size)
        );
    }

    @GetMapping("/api/invitations/sent")
    public ResponseEntity<InvitationPageResponse> getSentInvitations(
        @AuthenticationPrincipal DevSyncUserDetails principal,
        @RequestParam(required = false) CollaborationInvitationStatus status,
        @RequestParam(required = false) String search,
        @RequestParam(defaultValue = "0") int page,
        @RequestParam(defaultValue = "20") int size
    ) {
        return ResponseEntity.ok(
            invitationService.getSentInvitations(principal.getId(), status, search, page, size)
        );
    }

    @GetMapping("/api/invitations/{invitationId}")
    public ResponseEntity<InvitationResponse> getInvitation(
        @PathVariable UUID invitationId,
        @AuthenticationPrincipal DevSyncUserDetails principal
    ) {
        return ResponseEntity.ok(invitationService.getInvitation(invitationId, principal.getId()));
    }

    @PostMapping("/api/invitations/{invitationId}/accept")
    public ResponseEntity<ProjectMemberResponse> acceptInvitation(
        @PathVariable UUID invitationId,
        @AuthenticationPrincipal DevSyncUserDetails principal
    ) {
        return ResponseEntity.ok(invitationService.acceptInvitation(invitationId, principal.getId()));
    }

    @PostMapping("/api/invitations/{invitationId}/decline")
    public ResponseEntity<InvitationResponse> declineInvitation(
        @PathVariable UUID invitationId,
        @AuthenticationPrincipal DevSyncUserDetails principal
    ) {
        return ResponseEntity.ok(invitationService.declineInvitation(invitationId, principal.getId()));
    }

    @PostMapping("/api/invitations/{invitationId}/cancel")
    public ResponseEntity<InvitationResponse> cancelInvitation(
        @PathVariable UUID invitationId,
        @AuthenticationPrincipal DevSyncUserDetails principal
    ) {
        return ResponseEntity.ok(invitationService.cancelInvitation(invitationId, principal.getId()));
    }

    @PostMapping("/api/invitations/{invitationId}/resend")
    public ResponseEntity<InvitationResponse> resendInvitation(
        @PathVariable UUID invitationId,
        @AuthenticationPrincipal DevSyncUserDetails principal
    ) {
        return ResponseEntity.ok(invitationService.resendInvitation(invitationId, principal.getId()));
    }
}
