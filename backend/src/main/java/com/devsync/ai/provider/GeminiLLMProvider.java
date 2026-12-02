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
public class GeminiLLMProvider extends AbstractHttpLLMSupport {

    private static final String DEFAULT_BASE_URL = "https://generativelanguage.googleapis.com/v1beta";

    public GeminiLLMProvider(AppProperties appProperties, RestClient.Builder restClientBuilder) {
        super(appProperties, restClientBuilder);
    }

    @Override
    public String getName() {
        return "gemini";
    }

    @Override
    public String getDefaultModel() {
        return "gemini-2.5-flash";
    }

    @Override
    public LLMResponse generate(LLMRequest request) {
        String apiKey = requireConfiguredApiKey("Gemini");
        String model = resolveModel();
        String baseUrl = normalizeUrl(appProperties.getAi().getApiUrl(), DEFAULT_BASE_URL);
        String endpoint = baseUrl.contains(":generateContent")
            ? baseUrl
            : baseUrl + "/models/" + model + ":generateContent";

        List<Map<String, Object>> contents = new ArrayList<>();
        if (request.history() != null) {
            for (LLMRequest.ConversationTurn turn : request.history()) {
                String role = "ASSISTANT".equalsIgnoreCase(turn.role()) ? "model" : "user";
                contents.add(Map.of("role", role, "parts", List.of(Map.of("text", turn.content()))));
            }
        }
        contents.add(Map.of(
            "role", "user",
            "parts", List.of(Map.of("text", PromptBuilder.buildUserPrompt(request)))
        ));

        Map<String, Object> body = new LinkedHashMap<>();
        body.put("systemInstruction", Map.of("parts", List.of(Map.of("text", PromptBuilder.systemInstruction()))));
        body.put("contents", contents);

        long start = System.currentTimeMillis();
        RestClient client = createClient();
        JsonNode response = executeSafely("Gemini", () ->
            client.post()
                .uri(endpoint)
                .contentType(MediaType.APPLICATION_JSON)
                .header("x-goog-api-key", apiKey)
                .body(body)
                .retrieve()
                .body(JsonNode.class)
        );
        long latencyMs = System.currentTimeMillis() - start;

        String reply = response != null
            ? response.path("candidates").path(0).path("content").path("parts").path(0).path("text").asText("")
            : "";
        if (reply.isBlank()) {
            throw new AiProviderUnavailableException("Gemini returned an empty completion payload.");
        }
        return new LLMResponse(reply.trim(), getName(), model, latencyMs);
    }
}
