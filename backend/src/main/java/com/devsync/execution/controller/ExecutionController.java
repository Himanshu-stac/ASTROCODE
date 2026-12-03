package com.devsync.execution.controller;

import com.devsync.auth.security.DevSyncUserDetails;
import com.devsync.execution.dto.ExecutionRequest;
import com.devsync.execution.dto.ExecutionResponse;
import com.devsync.execution.service.ExecutionService;
import jakarta.validation.Valid;
import java.util.List;
import java.util.UUID;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api")
public class ExecutionController {

    private final ExecutionService executionService;

    public ExecutionController(ExecutionService executionService) {
        this.executionService = executionService;
    }

    @PostMapping({"/executions", "/execution/run"})
    public ResponseEntity<ExecutionResponse> executeCode(
        @AuthenticationPrincipal DevSyncUserDetails principal,
        @Valid @RequestBody ExecutionRequest request
    ) {
        return ResponseEntity.ok(executionService.executeCode(principal.getId(), request));
    }

    @GetMapping({"/executions/{id}", "/execution/{id}"})
    public ResponseEntity<ExecutionResponse> getExecution(
        @PathVariable UUID id,
        @AuthenticationPrincipal DevSyncUserDetails principal
    ) {
        return ResponseEntity.ok(executionService.getExecution(id, principal.getId()));
    }

    @GetMapping({"/executions/history", "/execution/history"})
    public ResponseEntity<List<ExecutionResponse>> getHistory(
        @RequestParam(required = false) UUID projectId,
        @AuthenticationPrincipal DevSyncUserDetails principal
    ) {
        return ResponseEntity.ok(executionService.getHistory(principal.getId(), projectId));
    }

    @GetMapping("/projects/{projectId}/executions")
    public ResponseEntity<List<ExecutionResponse>> getProjectHistory(
        @PathVariable UUID projectId,
        @AuthenticationPrincipal DevSyncUserDetails principal
    ) {
        return ResponseEntity.ok(executionService.getHistory(principal.getId(), projectId));
    }
}
