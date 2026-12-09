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
public class OpenAiCompatibleLLMProvider extends AbstractHttpLLMSupport {

    private static final String DEFAULT_BASE_URL = "https://api.openai.com/v1";

    public OpenAiCompatibleLLMProvider(AppProperties appProperties, RestClient.Builder restClientBuilder) {
        super(appProperties, restClientBuilder);
    }

    @Override
    public String getName() {
        return "openai";
    }

    @Override
    public String getDefaultModel() {
        return "gpt-4o-mini";
    }

    @Override
    public LLMResponse generate(LLMRequest request) {
        String apiKey = requireConfiguredApiKey("OpenAI");
        String model = resolveModel();
        String baseUrl = normalizeUrl(appProperties.getAi().getApiUrl(), DEFAULT_BASE_URL);
        String endpoint = baseUrl.endsWith("/chat/completions") ? baseUrl : baseUrl + "/chat/completions";

        List<Map<String, String>> messages = new ArrayList<>();
        messages.add(Map.of("role", "system", "content", PromptBuilder.systemInstruction()));
        if (request.history() != null) {
            for (LLMRequest.ConversationTurn turn : request.history()) {
                String role = "ASSISTANT".equalsIgnoreCase(turn.role()) ? "assistant" : "user";
                messages.add(Map.of("role", role, "content", turn.content()));
            }
        }
        messages.add(Map.of("role", "user", "content", PromptBuilder.buildUserPrompt(request)));

        Map<String, Object> body = new LinkedHashMap<>();
        body.put("model", model);
        body.put("temperature", 0.2);
        body.put("max_tokens", boundedMaxOutputTokens());
        body.put("messages", messages);

        long start = System.currentTimeMillis();
        RestClient client = createClient();
        JsonNode response = executeSafely("OpenAI", () ->
            client.post()
                .uri(endpoint)
                .contentType(MediaType.APPLICATION_JSON)
                .header("Authorization", "Bearer " + apiKey)
                .body(body)
                .retrieve()
                .body(JsonNode.class)
        );
        long latencyMs = System.currentTimeMillis() - start;

        String reply = response != null
            ? response.path("choices").path(0).path("message").path("content").asText("")
            : "";
        if (reply.isBlank()) {
            throw new AiProviderUnavailableException("OpenAI returned an empty completion payload.");
        }
        return new LLMResponse(reply.trim(), getName(), model, latencyMs);
    }
}
