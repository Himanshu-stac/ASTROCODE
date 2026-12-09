package com.devsync.ai.provider;

import com.devsync.ai.exception.AiProviderUnavailableException;
import com.devsync.common.config.AppProperties;
import com.fasterxml.jackson.databind.JsonNode;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

@Component
public class AnthropicLLMProvider extends AbstractHttpLLMSupport {

    private static final String DEFAULT_BASE_URL = "https://api.anthropic.com/v1";

    public AnthropicLLMProvider(AppProperties appProperties, RestClient.Builder restClientBuilder) {
        super(appProperties, restClientBuilder);
    }

    @Override
    public String getName() {
        return "anthropic";
    }

    @Override
    public String getDefaultModel() {
        return "claude-3-5-sonnet-latest";
    }

    @Override
    public LLMResponse generate(LLMRequest request) {
        String apiKey = requireConfiguredApiKey("Anthropic");
        String model = resolveModel();
        String baseUrl = normalizeUrl(appProperties.getAi().getApiUrl(), DEFAULT_BASE_URL);
        String endpoint = baseUrl.endsWith("/messages") ? baseUrl : baseUrl + "/messages";

        List<Map<String, String>> messages = new ArrayList<>();
        if (request.history() != null) {
            for (LLMRequest.ConversationTurn turn : request.history()) {
                String role = "ASSISTANT".equalsIgnoreCase(turn.role()) ? "assistant" : "user";
                messages.add(Map.of("role", role, "content", turn.content()));
            }
        }
        messages.add(Map.of("role", "user", "content", PromptBuilder.buildUserPrompt(request)));

        Map<String, Object> body = new LinkedHashMap<>();
        body.put("model", model);
        body.put("max_tokens", boundedMaxOutputTokens());
        body.put("system", PromptBuilder.systemInstruction());
        body.put("messages", messages);

        long start = System.currentTimeMillis();
        RestClient client = createClient();
        JsonNode response = executeSafely("Anthropic", () ->
            client.post()
                .uri(endpoint)
                .contentType(MediaType.APPLICATION_JSON)
                .header("x-api-key", apiKey)
                .header("anthropic-version", "2023-06-01")
                .body(body)
                .retrieve()
                .body(JsonNode.class)
        );
        long latencyMs = System.currentTimeMillis() - start;

        String reply = response != null ? response.path("content").path(0).path("text").asText("") : "";
        if (reply.isBlank()) {
            throw new AiProviderUnavailableException("Anthropic returned an empty completion payload.");
        }
        return new LLMResponse(reply.trim(), getName(), model, latencyMs);
    }
}
