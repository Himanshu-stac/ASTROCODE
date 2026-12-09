package com.devsync.ai.controller;

import com.devsync.ai.dto.AIChatRequest;
import com.devsync.ai.dto.AIChatResponse;
import com.devsync.ai.dto.AIConversationDetailDto;
import com.devsync.ai.dto.AIConversationSummaryDto;
import com.devsync.ai.dto.AIMetricsDto;
import com.devsync.ai.dto.AIStatusDto;
import com.devsync.ai.model.AIActionType;
import com.devsync.ai.service.AIService;
import com.devsync.auth.security.DevSyncUserDetails;
import jakarta.validation.Valid;
import java.util.List;
import java.util.UUID;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/ai")
public class AIController {

    private final AIService aiService;

    public AIController(AIService aiService) {
        this.aiService = aiService;
    }

    @GetMapping("/status")
    public ResponseEntity<AIStatusDto> status(@AuthenticationPrincipal DevSyncUserDetails principal) {
        UUID userId = principal != null ? principal.getId() : null;
        return ResponseEntity.ok(aiService.getStatus(userId));
    }

    @GetMapping("/metrics")
    public ResponseEntity<AIMetricsDto> metrics() {
        return ResponseEntity.ok(aiService.getMetrics());
    }

    @PostMapping("/chat")
    public ResponseEntity<AIChatResponse> chat(
        @AuthenticationPrincipal DevSyncUserDetails principal,
        @Valid @RequestBody AIChatRequest request
    ) {
        return ResponseEntity.ok(aiService.chat(principal.getId(), request));
    }

    @PostMapping("/explain")
    public ResponseEntity<AIChatResponse> explain(
        @AuthenticationPrincipal DevSyncUserDetails principal,
        @Valid @RequestBody AIChatRequest request
    ) {
        return ResponseEntity.ok(aiService.chat(principal.getId(), withDefaultAction(request, AIActionType.EXPLAIN_CODE)));
    }

    @PostMapping("/review")
    public ResponseEntity<AIChatResponse> review(
        @AuthenticationPrincipal DevSyncUserDetails principal,
        @Valid @RequestBody AIChatRequest request
    ) {
        return ResponseEntity.ok(aiService.chat(principal.getId(), withDefaultAction(request, AIActionType.REVIEW_QUALITY)));
    }

    @GetMapping("/conversations")
    public ResponseEntity<List<AIConversationSummaryDto>> listConversations(
        @AuthenticationPrincipal DevSyncUserDetails principal,
        @RequestParam(required = false) UUID projectId
    ) {
        return ResponseEntity.ok(aiService.listConversations(principal.getId(), projectId));
    }

    @GetMapping("/conversations/{conversationId}")
    public ResponseEntity<AIConversationDetailDto> getConversation(
        @AuthenticationPrincipal DevSyncUserDetails principal,
        @PathVariable UUID conversationId
    ) {
        return ResponseEntity.ok(aiService.getConversation(principal.getId(), conversationId));
    }

    @DeleteMapping("/conversations/{conversationId}")
    public ResponseEntity<Void> deleteConversation(
        @AuthenticationPrincipal DevSyncUserDetails principal,
        @PathVariable UUID conversationId
    ) {
        aiService.deleteConversation(principal.getId(), conversationId);
        return ResponseEntity.noContent().build();
    }

    private AIChatRequest withDefaultAction(AIChatRequest req, AIActionType defaultAction) {
        if (req.actionType() != null) return req;
        return new AIChatRequest(
            req.conversationId(),
            req.projectId(),
            defaultAction,
            req.prompt(),
            req.language(),
            req.fileName(),
            req.selectedCode(),
            req.fileContent(),
            req.compilationError()
        );
    }
}
