package com.devsync.ai.service;

import com.devsync.ai.dto.AIChatRequest;
import com.devsync.ai.dto.AIChatResponse;
import com.devsync.ai.dto.AIConversationDetailDto;
import com.devsync.ai.dto.AIConversationSummaryDto;
import com.devsync.ai.dto.AIMessageDto;
import com.devsync.ai.dto.AIStatusDto;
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
import com.devsync.execution.exception.RateLimitExceededException;
import com.devsync.project.model.Project;
import com.devsync.project.service.ProjectAuthorizationService;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AIService {

    private static final int MAX_HISTORY_TURNS = 6;
    private static final int MAX_STORED_SNIPPET_CHARS = 1200;

    private final Map<String, LLMProvider> providers;
    private final AIConversationRepository conversationRepository;
    private final AIMessageRepository messageRepository;
    private final UserRepository userRepository;
    private final ProjectAuthorizationService projectAuthorizationService;
    private final AppProperties appProperties;
    private final ConcurrentHashMap<UUID, Deque<Instant>> rateLimitWindows = new ConcurrentHashMap<>();

    public AIService(
        List<LLMProvider> providerList,
        AIConversationRepository conversationRepository,
        AIMessageRepository messageRepository,
        UserRepository userRepository,
        ProjectAuthorizationService projectAuthorizationService,
        AppProperties appProperties
    ) {
        this.providers = providerList.stream()
            .collect(Collectors.toMap(p -> p.getName().toLowerCase(Locale.ROOT), Function.identity()));
        this.conversationRepository = conversationRepository;
        this.messageRepository = messageRepository;
        this.userRepository = userRepository;
        this.projectAuthorizationService = projectAuthorizationService;
        this.appProperties = appProperties;
    }

    @Transactional(readOnly = true)
    public AIStatusDto getStatus() {
        LLMProvider provider = resolveConfiguredProvider();
        AppProperties.Ai cfg = appProperties.getAi();
        String model = cfg.getModel() != null && !cfg.getModel().isBlank()
            ? cfg.getModel().trim()
            : provider.getDefaultModel();
        boolean externalConfigured = !"mock".equals(provider.getName())
            && cfg.getApiKey() != null
            && !cfg.getApiKey().isBlank();
        return new AIStatusDto(
            provider.getName(),
            model,
            externalConfigured,
            Math.max(1, cfg.getRateLimitPerMinute()),
            Math.max(1024, cfg.getMaxCodeBytes())
        );
    }

    @Transactional
    public AIChatResponse chat(UUID userId, AIChatRequest request) {
        enforceRateLimit(userId);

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
        if (prompt.getBytes(StandardCharsets.UTF_8).length > cfg.getMaxPromptBytes()) {
            throw new BadRequestException(
                "Prompt exceeds maximum limit of " + cfg.getMaxPromptBytes() + " bytes"
            );
        }

        String effectivePrompt = prompt.isEmpty() ? action.getDescription() : prompt;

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
            int startIdx = Math.max(0, existing.size() - MAX_HISTORY_TURNS);
            historyTurns = existing.subList(startIdx, existing.size()).stream()
                .map(m -> new LLMRequest.ConversationTurn(m.getRole().name(), m.getContent()))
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
            conversation.setModel(
                cfg.getModel() != null && !cfg.getModel().isBlank()
                    ? cfg.getModel().trim()
                    : configured.getDefaultModel()
            );
            conversation = conversationRepository.save(conversation);
        }

        // Send ONLY minimal coding context to provider — never project member lists, room metadata, or user PII
        LLMProvider provider = resolveConfiguredProvider();
        LLMResponse llmResponse = provider.generate(new LLMRequest(
            action,
            effectivePrompt,
            language,
            sanitizedFileName,
            selectedCode,
            fileContext,
            compileErr,
            historyTurns
        ));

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

        return new AIChatResponse(
            conversation.getId(),
            conversation.getTitle(),
            toMessageDto(userMsg),
            toMessageDto(assistantMsg)
        );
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

    private String normalizeBoundedCode(String raw) {
        if (raw == null || raw.isBlank()) return null;
        int maxBytes = Math.max(1024, appProperties.getAi().getMaxCodeBytes());
        byte[] bytes = raw.getBytes(StandardCharsets.UTF_8);
        if (bytes.length > maxBytes) {
            throw new BadRequestException("Code context exceeds maximum limit of " + maxBytes + " bytes");
        }
        return raw;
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

    private void enforceRateLimit(UUID userId) {
        int limit = Math.max(1, appProperties.getAi().getRateLimitPerMinute());
        Instant now = Instant.now();
        Instant cutoff = now.minusSeconds(60);
        Deque<Instant> timestamps = rateLimitWindows.computeIfAbsent(userId, ignored -> new ArrayDeque<>());
        synchronized (timestamps) {
            while (!timestamps.isEmpty() && timestamps.peekFirst().isBefore(cutoff)) {
                timestamps.pollFirst();
            }
            if (timestamps.size() >= limit) {
                throw new RateLimitExceededException(
                    "AI rate limit exceeded (" + limit + " requests per minute). Please wait before retrying."
                );
            }
            timestamps.addLast(now);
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
