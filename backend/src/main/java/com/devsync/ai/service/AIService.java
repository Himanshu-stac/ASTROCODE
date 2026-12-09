package com.devsync.ai.service;

import com.devsync.ai.dto.AIChatRequest;
import com.devsync.ai.dto.AIChatResponse;
import com.devsync.ai.dto.AIConversationDetailDto;
import com.devsync.ai.dto.AIConversationSummaryDto;
import com.devsync.ai.dto.AIMessageDto;
import com.devsync.ai.dto.AIMetricsDto;
import com.devsync.ai.dto.AIStatusDto;
import com.devsync.ai.exception.AiProviderTimeoutException;
import com.devsync.ai.exception.AiProviderUnavailableException;
import com.devsync.ai.model.AIActionType;
import com.devsync.ai.model.AIConversation;
import com.devsync.ai.model.AIMessage;
import com.devsync.ai.model.AIRole;
import com.devsync.ai.provider.LLMProvider;
import com.devsync.ai.provider.LLMRequest;
import com.devsync.ai.provider.LLMResponse;
import com.devsync.ai.provider.PromptBuilder;
import com.devsync.ai.repository.AIConversationRepository;
import com.devsync.ai.repository.AIMessageRepository;
import com.devsync.auth.model.User;
import com.devsync.auth.repository.UserRepository;
import com.devsync.common.config.AppProperties;
import com.devsync.common.exception.BadRequestException;
import com.devsync.common.exception.ResourceNotFoundException;
import com.devsync.project.model.Project;
import com.devsync.project.service.ProjectAuthorizationService;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.Arrays;
import java.util.HexFormat;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AIService {

    private static final Logger log = LoggerFactory.getLogger(AIService.class);
    private static final int MAX_STORED_SNIPPET_CHARS = 1200;

    private final Map<String, LLMProvider> providers;
    private final AIConversationRepository conversationRepository;
    private final AIMessageRepository messageRepository;
    private final UserRepository userRepository;
    private final ProjectAuthorizationService projectAuthorizationService;
    private final AppProperties appProperties;
    private final AiQuotaManager quotaManager;
    private final AiCircuitBreakerRegistry circuitBreakerRegistry;
    private final AiMetricsRegistry metricsRegistry;

    public AIService(
        List<LLMProvider> providerList,
        AIConversationRepository conversationRepository,
        AIMessageRepository messageRepository,
        UserRepository userRepository,
        ProjectAuthorizationService projectAuthorizationService,
        AppProperties appProperties,
        AiQuotaManager quotaManager,
        AiCircuitBreakerRegistry circuitBreakerRegistry,
        AiMetricsRegistry metricsRegistry
    ) {
        this.providers = providerList.stream()
            .collect(Collectors.toMap(p -> p.getName().toLowerCase(Locale.ROOT), Function.identity()));
        this.conversationRepository = conversationRepository;
        this.messageRepository = messageRepository;
        this.userRepository = userRepository;
        this.projectAuthorizationService = projectAuthorizationService;
        this.appProperties = appProperties;
        this.quotaManager = quotaManager;
        this.circuitBreakerRegistry = circuitBreakerRegistry;
        this.metricsRegistry = metricsRegistry;
    }

    @Transactional(readOnly = true)
    public AIStatusDto getStatus() {
        return getStatus(null);
    }

    @Transactional(readOnly = true)
    public AIStatusDto getStatus(UUID userId) {
        LLMProvider provider = resolveConfiguredProvider();
        AppProperties.Ai cfg = appProperties.getAi();
        String model = resolvePrimaryModel(provider, cfg);
        boolean externalConfigured = !"mock".equals(provider.getName())
            && cfg.getApiKey() != null
            && !cfg.getApiKey().isBlank();
        List<String> fallbackModels = "gemini".equals(provider.getName())
            ? parseVerifiedFallbacks(cfg, model)
            : List.of();
        String circuitState = circuitBreakerRegistry.getEffectiveState(provider.getName() + ":" + model).name();
        AiQuotaManager.QuotaSnapshot quota = quotaManager.snapshotForUser(userId);

        return new AIStatusDto(
            provider.getName(),
            model,
            externalConfigured,
            quota.userMinuteLimit(),
            Math.max(1024, cfg.getMaxCodeBytes()),
            Math.max(512, cfg.getMaxPromptBytes()),
            Math.max(1024, cfg.getMaxContextBytes()),
            Math.max(128, Math.min(4096, cfg.getMaxOutputTokens())),
            fallbackModels,
            circuitState,
            quota.userMinuteRemaining(),
            quota.userDailyRemaining(),
            quota.userDailyLimit(),
            quota.globalDailyRemaining(),
            quota.globalDailyLimit()
        );
    }

    public AIMetricsDto getMetrics() {
        LLMProvider provider = resolveConfiguredProvider();
        String model = resolvePrimaryModel(provider, appProperties.getAi());
        return new AIMetricsDto(
            provider.getName(),
            model,
            metricsRegistry.snapshot(),
            circuitBreakerRegistry.snapshotAll()
        );
    }

    @Transactional
    public AIChatResponse chat(UUID userId, AIChatRequest request) {
        AIActionType action = request.actionType() != null ? request.actionType() : AIActionType.CHAT;
        String prompt = request.prompt() != null ? request.prompt().trim() : "";
        String selectedCode = normalizeBoundedCode(request.selectedCode());
        String fileContext = selectedCode != null ? null : normalizeBoundedCode(request.fileContent());
        String compileErr = normalizeBoundedCode(request.compilationError());
        String sanitizedFileName = PromptBuilder.sanitizeFileName(request.fileName());
        String language = request.language() != null ? request.language().trim() : null;

        if (prompt.isEmpty() && selectedCode == null && fileContext == null && compileErr == null) {
            throw new BadRequestException("Provide a prompt, code snippet, or compilation error for the AI assistant");
        }

        AppProperties.Ai cfg = appProperties.getAi();
        int maxPromptBytes = Math.max(512, cfg.getMaxPromptBytes());
        if (prompt.getBytes(StandardCharsets.UTF_8).length > maxPromptBytes) {
            throw new BadRequestException(
                "Prompt exceeds maximum limit of " + maxPromptBytes + " bytes"
            );
        }

        enforceCombinedContextBound(cfg, prompt, selectedCode, fileContext, compileErr);

        String effectivePrompt = prompt.isEmpty() ? action.getDescription() : prompt;
        String requestSignature = hashRequestSignature(
            request.conversationId(),
            request.projectId(),
            action,
            effectivePrompt,
            selectedCode != null ? selectedCode : fileContext,
            compileErr
        );

        try (AiQuotaManager.QuotaLease ignoredLease = quotaManager.acquire(userId, requestSignature)) {
            User user = userRepository.findById(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found"));

            AIConversation conversation;
            List<LLMRequest.ConversationTurn> historyTurns = List.of();
            if (request.conversationId() != null) {
                conversation = conversationRepository.findByIdWithMessages(request.conversationId())
                    .orElseThrow(() -> new ResourceNotFoundException("AI conversation not found"));
                if (!conversation.getUser().getId().equals(userId)) {
                    throw new AccessDeniedException("You do not have permission to access this AI conversation");
                }
                List<AIMessage> existing = conversation.getMessages();
                int maxTurns = Math.max(0, Math.min(12, cfg.getMaxHistoryTurns()));
                int maxTurnChars = Math.max(200, cfg.getMaxHistoryTurnChars());
                int startIdx = Math.max(0, existing.size() - maxTurns);
                historyTurns = existing.subList(startIdx, existing.size()).stream()
                    .map(m -> new LLMRequest.ConversationTurn(m.getRole().name(), clampHistoryContent(m.getContent(), maxTurnChars)))
                    .toList();
            } else {
                Project project = null;
                if (request.projectId() != null) {
                    project = projectAuthorizationService.requireMembership(request.projectId(), userId).getProject();
                }
                LLMProvider configured = resolveConfiguredProvider();
                conversation = new AIConversation();
                conversation.setUser(user);
                conversation.setProject(project);
                conversation.setTitle(buildTitle(action, effectivePrompt, sanitizedFileName));
                conversation.setProvider(configured.getName());
                conversation.setModel(resolvePrimaryModel(configured, cfg));
                conversation = conversationRepository.save(conversation);
            }

            // Send ONLY minimal coding context to provider — never project member lists, room metadata, or user PII
            LLMProvider provider = resolveConfiguredProvider();
            String primaryModel = resolvePrimaryModel(provider, cfg);
            metricsRegistry.recordAttemptStarted();

            LLMResponse llmResponse;
            try {
                llmResponse = provider.generate(new LLMRequest(
                    action,
                    effectivePrompt,
                    language,
                    sanitizedFileName,
                    selectedCode,
                    fileContext,
                    compileErr,
                    historyTurns
                ));
            } catch (AiProviderTimeoutException ex) {
                metricsRegistry.recordFailure(provider.getName() + ":" + primaryModel, true);
                log.warn("AI request timed out on provider={} action={}", provider.getName(), action);
                throw ex;
            } catch (AiProviderUnavailableException ex) {
                metricsRegistry.recordFailure(provider.getName() + ":" + primaryModel, false);
                log.warn("AI request failed on provider={} action={}: {}", provider.getName(), action, ex.getMessage());
                throw ex;
            }

            metricsRegistry.recordSuccess(
                llmResponse.provider() + ":" + llmResponse.model(),
                llmResponse.latencyMs(),
                llmResponse.promptTokens(),
                llmResponse.completionTokens(),
                llmResponse.totalTokens()
            );

            AIMessage userMsg = new AIMessage();
            userMsg.setConversation(conversation);
            userMsg.setRole(AIRole.USER);
            userMsg.setActionType(action);
            userMsg.setContent(effectivePrompt);
            userMsg.setLanguage(language);
            userMsg.setFileName(sanitizedFileName);
            userMsg.setSelectionSnippet(truncateSnippet(selectedCode != null ? selectedCode : fileContext));
            userMsg = messageRepository.save(userMsg);

            AIMessage assistantMsg = new AIMessage();
            assistantMsg.setConversation(conversation);
            assistantMsg.setRole(AIRole.ASSISTANT);
            assistantMsg.setActionType(action);
            assistantMsg.setContent(llmResponse.content());
            assistantMsg.setLanguage(language);
            assistantMsg.setFileName(sanitizedFileName);
            assistantMsg.setProvider(llmResponse.provider());
            assistantMsg.setModel(llmResponse.model());
            assistantMsg.setLatencyMs(llmResponse.latencyMs());
            assistantMsg = messageRepository.save(assistantMsg);

            conversation.setProvider(llmResponse.provider());
            conversation.setModel(llmResponse.model());
            conversation.touch();
            conversationRepository.save(conversation);

            AiQuotaManager.QuotaSnapshot remaining = quotaManager.snapshotForUser(userId);
            return new AIChatResponse(
                conversation.getId(),
                conversation.getTitle(),
                toMessageDto(userMsg),
                toMessageDto(assistantMsg),
                llmResponse.fallbackUsed(),
                llmResponse.retryCount(),
                llmResponse.promptTokens(),
                llmResponse.completionTokens(),
                llmResponse.totalTokens(),
                remaining.userMinuteRemaining(),
                remaining.userDailyRemaining(),
                remaining.userDailyLimit()
            );
        }
    }

    public LLMResponse generateAdvisoryCompletion(UUID userId, LLMRequest request) {
        AppProperties.Ai cfg = appProperties.getAi();
        String sig = hashRequestSignature(
            null,
            null,
            request.actionType() != null ? request.actionType() : AIActionType.REVIEW_QUALITY,
            request.prompt(),
            request.selectedCode(),
            request.compilationError()
        );
        try (AiQuotaManager.QuotaLease ignoredLease = quotaManager.acquire(userId, "adv:" + sig)) {
            LLMProvider provider = resolveConfiguredProvider();
            String primaryModel = resolvePrimaryModel(provider, cfg);
            metricsRegistry.recordAttemptStarted();
            try {
                LLMResponse response = provider.generate(request);
                metricsRegistry.recordSuccess(
                    response.provider() + ":" + response.model(),
                    response.latencyMs(),
                    response.promptTokens(),
                    response.completionTokens(),
                    response.totalTokens()
                );
                return response;
            } catch (AiProviderTimeoutException ex) {
                metricsRegistry.recordFailure(provider.getName() + ":" + primaryModel, true);
                throw ex;
            } catch (AiProviderUnavailableException ex) {
                metricsRegistry.recordFailure(provider.getName() + ":" + primaryModel, false);
                throw ex;
            }
        }
    }

    @Transactional(readOnly = true)
    public List<AIConversationSummaryDto> listConversations(UUID userId, UUID projectId) {
        List<AIConversation> items;
        if (projectId != null) {
            projectAuthorizationService.requireMembership(projectId, userId);
            items = conversationRepository.findTop25ByUserIdAndProjectIdOrderByUpdatedAtDesc(userId, projectId);
        } else {
            items = conversationRepository.findTop25ByUserIdOrderByUpdatedAtDesc(userId);
        }
        return items.stream().map(this::toSummaryDto).toList();
    }

    @Transactional(readOnly = true)
    public AIConversationDetailDto getConversation(UUID userId, UUID conversationId) {
        AIConversation conversation = conversationRepository.findByIdWithMessages(conversationId)
            .orElseThrow(() -> new ResourceNotFoundException("AI conversation not found"));
        if (!conversation.getUser().getId().equals(userId)) {
            throw new AccessDeniedException("You do not have permission to access this AI conversation");
        }
        return new AIConversationDetailDto(
            conversation.getId(),
            conversation.getProject() != null ? conversation.getProject().getId() : null,
            conversation.getTitle(),
            conversation.getProvider(),
            conversation.getModel(),
            conversation.getCreatedAt(),
            conversation.getUpdatedAt(),
            conversation.getMessages().stream().map(this::toMessageDto).toList()
        );
    }

    @Transactional
    public void deleteConversation(UUID userId, UUID conversationId) {
        AIConversation conversation = conversationRepository.findById(conversationId)
            .orElseThrow(() -> new ResourceNotFoundException("AI conversation not found"));
        if (!conversation.getUser().getId().equals(userId)) {
            throw new AccessDeniedException("You do not have permission to delete this AI conversation");
        }
        conversationRepository.delete(conversation);
    }

    private LLMProvider resolveConfiguredProvider() {
        String configured = appProperties.getAi().getProvider();
        String key = configured != null && !configured.isBlank()
            ? configured.trim().toLowerCase(Locale.ROOT)
            : "mock";
        LLMProvider provider = providers.get(key);
        if (provider == null) {
            throw new AiProviderUnavailableException(
                "Configured AI provider '" + key + "' is unsupported. Use mock, openai, gemini, or anthropic."
            );
        }
        return provider;
    }

    private String resolvePrimaryModel(LLMProvider provider, AppProperties.Ai cfg) {
        return cfg.getModel() != null && !cfg.getModel().isBlank()
            ? cfg.getModel().trim()
            : provider.getDefaultModel();
    }

    private List<String> parseVerifiedFallbacks(AppProperties.Ai cfg, String primaryModel) {
        if (cfg.getFallbackModels() == null || cfg.getFallbackModels().isBlank()) {
            return List.of();
        }
        var allowed = Arrays.stream((cfg.getFreeTierModels() != null ? cfg.getFreeTierModels() : "").split(","))
            .map(String::trim)
            .filter(s -> !s.isBlank())
            .map(s -> s.toLowerCase(Locale.ROOT))
            .collect(Collectors.toSet());
        return Arrays.stream(cfg.getFallbackModels().split(","))
            .map(String::trim)
            .filter(s -> !s.isBlank() && !s.equalsIgnoreCase(primaryModel))
            .filter(s -> allowed.isEmpty() || allowed.contains(s.toLowerCase(Locale.ROOT)))
            .distinct()
            .toList();
    }

    private String normalizeBoundedCode(String raw) {
        if (raw == null || raw.isBlank()) return null;
        int maxBytes = Math.max(1024, appProperties.getAi().getMaxCodeBytes());
        byte[] bytes = raw.getBytes(StandardCharsets.UTF_8);
        if (bytes.length > maxBytes) {
            throw new BadRequestException("Code context exceeds maximum limit of " + maxBytes + " bytes");
        }
        return raw;
    }

    private void enforceCombinedContextBound(
        AppProperties.Ai cfg,
        String prompt,
        String selectedCode,
        String fileContext,
        String compileErr
    ) {
        int maxContextBytes = Math.max(1024, cfg.getMaxContextBytes());
        int codeBytes = (selectedCode != null ? selectedCode.getBytes(StandardCharsets.UTF_8).length : 0)
            + (fileContext != null ? fileContext.getBytes(StandardCharsets.UTF_8).length : 0)
            + (compileErr != null ? compileErr.getBytes(StandardCharsets.UTF_8).length : 0);
        if (codeBytes > maxContextBytes) {
            throw new BadRequestException(
                "Combined code and error context exceeds maximum limit of " + maxContextBytes + " bytes"
            );
        }
        int totalBytes = codeBytes + (prompt != null ? prompt.getBytes(StandardCharsets.UTF_8).length : 0);
        int maxTotal = maxContextBytes + Math.max(512, cfg.getMaxPromptBytes());
        if (totalBytes > maxTotal) {
            throw new BadRequestException("Total AI request size exceeds safe free-tier limits.");
        }
    }

    private String clampHistoryContent(String content, int maxChars) {
        if (content == null) return "";
        return content.length() > maxChars ? content.substring(0, maxChars) + "\n...[truncated]" : content;
    }

    private String truncateSnippet(String raw) {
        if (raw == null || raw.isBlank()) return null;
        return raw.length() > MAX_STORED_SNIPPET_CHARS ? raw.substring(0, MAX_STORED_SNIPPET_CHARS) : raw;
    }

    private String buildTitle(AIActionType action, String prompt, String fileName) {
        String base = action == AIActionType.CHAT ? prompt : action.getDescription();
        String clean = base.replaceAll("\\s+", " ").trim();
        if (fileName != null && !fileName.isBlank() && action != AIActionType.CHAT) {
            clean = clean + " — " + fileName;
        }
        return clean.length() > 140 ? clean.substring(0, 140) : clean;
    }

    private String hashRequestSignature(
        UUID conversationId,
        UUID projectId,
        AIActionType action,
        String prompt,
        String code,
        String compileErr
    ) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            md.update((conversationId != null ? conversationId.toString() : "-").getBytes(StandardCharsets.UTF_8));
            md.update((byte) '|');
            md.update((projectId != null ? projectId.toString() : "-").getBytes(StandardCharsets.UTF_8));
            md.update((byte) '|');
            md.update(action.name().getBytes(StandardCharsets.UTF_8));
            md.update((byte) '|');
            md.update((prompt != null ? prompt : "").getBytes(StandardCharsets.UTF_8));
            md.update((byte) '|');
            md.update((code != null ? code : "").getBytes(StandardCharsets.UTF_8));
            md.update((byte) '|');
            md.update((compileErr != null ? compileErr : "").getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(md.digest()).substring(0, 24);
        } catch (NoSuchAlgorithmException ex) {
            return action.name() + ":" + Math.abs((prompt != null ? prompt.hashCode() : 0));
        }
    }

    private AIConversationSummaryDto toSummaryDto(AIConversation conv) {
        return new AIConversationSummaryDto(
            conv.getId(),
            conv.getProject() != null ? conv.getProject().getId() : null,
            conv.getTitle(),
            conv.getProvider(),
            conv.getModel(),
            conv.getCreatedAt(),
            conv.getUpdatedAt()
        );
    }

    private AIMessageDto toMessageDto(AIMessage msg) {
        return new AIMessageDto(
            msg.getId(),
            msg.getRole(),
            msg.getActionType(),
            msg.getContent(),
            msg.getLanguage(),
            msg.getFileName(),
            msg.getSelectionSnippet(),
            msg.getProvider(),
            msg.getModel(),
            msg.getLatencyMs(),
            msg.getCreatedAt()
        );
    }
}
