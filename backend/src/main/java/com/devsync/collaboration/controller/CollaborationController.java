package com.devsync.collaboration.controller;

import com.devsync.auth.security.DevSyncUserDetails;
import com.devsync.collaboration.dto.CompactDocumentRequest;
import com.devsync.collaboration.dto.DocumentMetaResponse;
import com.devsync.collaboration.dto.SeedClaimResponse;
import com.devsync.collaboration.service.YjsDocumentService;
import jakarta.validation.Valid;
import java.util.UUID;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/documents")
public class CollaborationController {

    private final YjsDocumentService yjsDocumentService;

    public CollaborationController(YjsDocumentService yjsDocumentService) {
        this.yjsDocumentService = yjsDocumentService;
    }

    @GetMapping("/{fileId}/meta")
    public ResponseEntity<DocumentMetaResponse> getDocumentMeta(
        @PathVariable UUID fileId,
        @AuthenticationPrincipal DevSyncUserDetails principal
    ) {
        return ResponseEntity.ok(yjsDocumentService.getDocumentMeta(fileId, principal.getId()));
    }

    @PostMapping("/{fileId}/seed-claim")
    public ResponseEntity<SeedClaimResponse> claimInitialSeed(
        @PathVariable UUID fileId,
        @AuthenticationPrincipal DevSyncUserDetails principal
    ) {
        return ResponseEntity.ok(yjsDocumentService.tryClaimInitialSeed(fileId, principal.getId()));
    }

    @PostMapping("/{fileId}/compact")
    public ResponseEntity<DocumentMetaResponse> compactDocument(
        @PathVariable UUID fileId,
        @AuthenticationPrincipal DevSyncUserDetails principal,
        @Valid @RequestBody CompactDocumentRequest request
    ) {
        return ResponseEntity.ok(
            yjsDocumentService.compactDocument(
                fileId,
                principal.getId(),
                request.stateBase64(),
                request.content()
            )
        );
    }
}
