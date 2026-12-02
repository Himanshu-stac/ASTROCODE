package com.devsync.execution.service;

import com.devsync.auth.model.User;
import com.devsync.auth.repository.UserRepository;
import com.devsync.common.config.AppProperties;
import com.devsync.common.exception.BadRequestException;
import com.devsync.common.exception.ResourceNotFoundException;
import com.devsync.execution.client.Judge0Client;
import com.devsync.execution.client.Judge0Client.Judge0Result;
import com.devsync.execution.client.OnlineCompilerClient;
import com.devsync.execution.dto.ExecutionRequest;
import com.devsync.execution.dto.ExecutionResponse;
import com.devsync.execution.exception.RateLimitExceededException;
import com.devsync.execution.model.ExecutionHistory;
import com.devsync.execution.repository.ExecutionHistoryRepository;
import com.devsync.project.model.Project;
import com.devsync.project.model.ProjectFile;
import com.devsync.project.repository.ProjectFileRepository;
import com.devsync.project.service.ProjectAuthorizationService;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class ExecutionService {

    private final Judge0Client judge0Client;
    private final OnlineCompilerClient onlineCompilerClient;
    private final ExecutionHistoryRepository executionHistoryRepository;
    private final UserRepository userRepository;
    private final ProjectFileRepository projectFileRepository;
    private final ProjectAuthorizationService projectAuthorizationService;
    private final AppProperties appProperties;
    private final ConcurrentHashMap<UUID, Deque<Instant>> rateLimitWindows = new ConcurrentHashMap<>();

    public ExecutionService(
        Judge0Client judge0Client,
        OnlineCompilerClient onlineCompilerClient,
        ExecutionHistoryRepository executionHistoryRepository,
        UserRepository userRepository,
        ProjectFileRepository projectFileRepository,
        ProjectAuthorizationService projectAuthorizationService,
        AppProperties appProperties
    ) {
        this.judge0Client = judge0Client;
        this.onlineCompilerClient = onlineCompilerClient;
        this.executionHistoryRepository = executionHistoryRepository;
        this.userRepository = userRepository;
        this.projectFileRepository = projectFileRepository;
        this.projectAuthorizationService = projectAuthorizationService;
        this.appProperties = appProperties;
    }

    @Transactional
    public ExecutionResponse executeCode(UUID userId, ExecutionRequest request) {
        enforceRateLimit(userId);

        String normalizedLang = normalizeLanguage(request.language());
        int judge0LangId = resolveJudge0LanguageId(normalizedLang);

        AppProperties.Judge0 cfg = appProperties.getJudge0();
        if (request.sourceCode().getBytes(StandardCharsets.UTF_8).length > cfg.getMaxSourceBytes()) {
            throw new BadRequestException(
                "Source code exceeds maximum size limit of " + cfg.getMaxSourceBytes() + " bytes"
            );
        }
        String stdin = request.stdin() != null ? request.stdin() : "";
        if (stdin.getBytes(StandardCharsets.UTF_8).length > cfg.getMaxStdinBytes()) {
            throw new BadRequestException(
                "Standard input exceeds maximum size limit of " + cfg.getMaxStdinBytes() + " bytes"
            );
        }

        User user = userRepository.findById(userId)
            .orElseThrow(() -> new ResourceNotFoundException("User not found"));

        Project project = null;
        ProjectFile file = null;
        if (request.fileId() != null) {
            file = projectFileRepository.findById(request.fileId())
                .orElseThrow(() -> new ResourceNotFoundException("File not found"));
            project = file.getProject();
            projectAuthorizationService.requireMembership(project.getId(), userId);
            if (request.projectId() != null && !request.projectId().equals(project.getId())) {
                throw new BadRequestException("File does not belong to the specified project");
            }
        } else if (request.projectId() != null) {
            project = projectAuthorizationService.requireMembership(request.projectId(), userId).getProject();
        }

        Judge0Result result = useOnlineCompiler()
            ? onlineCompilerClient.execute(normalizedLang, request.sourceCode(), stdin)
            : judge0Client.submitAndAwait(judge0LangId, request.sourceCode(), stdin);

        ExecutionHistory history = new ExecutionHistory(
            project,
            file,
            user,
            normalizedLang,
            judge0LangId,
            request.sourceCode(),
            stdin,
            result.token(),
            result.statusId(),
            result.statusDescription(),
            result.stdout(),
            result.stderr(),
            result.compileOutput(),
            result.executionTime(),
            result.memoryUsageKb(),
            result.timedOut()
        );

        ExecutionHistory saved = executionHistoryRepository.save(history);
        return ExecutionResponse.from(saved);
    }

    @Transactional(readOnly = true)
    public ExecutionResponse getExecution(UUID executionId, UUID userId) {
        ExecutionHistory history = executionHistoryRepository.findById(executionId)
            .orElseThrow(() -> new ResourceNotFoundException("Execution record not found"));

        if (!history.getUser().getId().equals(userId)) {
            if (history.getProject() != null) {
                projectAuthorizationService.requireMembership(history.getProject().getId(), userId);
            } else {
                throw new AccessDeniedException("You do not have access to this execution record");
            }
        }

        return ExecutionResponse.from(history);
    }

    @Transactional(readOnly = true)
    public List<ExecutionResponse> getHistory(UUID userId, UUID projectId) {
        List<ExecutionHistory> records;
        if (projectId != null) {
            projectAuthorizationService.requireMembership(projectId, userId);
            records = executionHistoryRepository.findTop25ByProjectIdOrderByCreatedAtDesc(projectId);
        } else {
            records = executionHistoryRepository.findTop25ByUserIdOrderByCreatedAtDesc(userId);
        }
        return records.stream().map(ExecutionResponse::from).toList();
    }

    private void enforceRateLimit(UUID userId) {
        int limit = Math.max(1, appProperties.getJudge0().getRateLimitPerMinute());
        Deque<Instant> timestamps = rateLimitWindows.computeIfAbsent(userId, ignored -> new ArrayDeque<>());
        Instant now = Instant.now();
        Instant cutoff = now.minusSeconds(60);

        synchronized (timestamps) {
            while (!timestamps.isEmpty() && timestamps.peekFirst().isBefore(cutoff)) {
                timestamps.pollFirst();
            }
            if (timestamps.size() >= limit) {
                throw new RateLimitExceededException(
                    "Execution rate limit exceeded (" + limit + " runs per minute). Please wait before running again."
                );
            }
            timestamps.addLast(now);
        }
    }

    private static String normalizeLanguage(String raw) {
        if (raw == null || raw.isBlank()) {
            throw new BadRequestException("Language is required");
        }
        String normalized = raw.trim().toLowerCase(Locale.ROOT);
        return switch (normalized) {
            case "java" -> "java";
            case "python", "py" -> "python";
            case "c" -> "c";
            case "cpp", "c++" -> "cpp";
            default -> throw new BadRequestException(
                "Unsupported execution language '" + raw.trim() + "'. Supported languages: java, python, c, cpp"
            );
        };
    }

    private int resolveJudge0LanguageId(String normalizedLang) {
        AppProperties.Judge0 cfg = appProperties.getJudge0();
        return switch (normalizedLang) {
            case "java" -> cfg.getJavaLanguageId();
            case "python" -> cfg.getPythonLanguageId();
            case "c" -> cfg.getCLanguageId();
            case "cpp" -> cfg.getCppLanguageId();
            default -> throw new BadRequestException("Unsupported execution language");
        };
    }

    private boolean useOnlineCompiler() {
        String provider = appProperties.getExecution().getProvider();
        if (provider != null) {
            String normalized = provider.trim().toLowerCase(Locale.ROOT);
            if ("onlinecompiler".equals(normalized)) {
                return true;
            }
            if ("judge0".equals(normalized)) {
                return false;
            }
        }
        String onlineCompilerKey = appProperties.getOnlineCompiler().getApiKey();
        return onlineCompilerKey != null && !onlineCompilerKey.isBlank();
    }
}
