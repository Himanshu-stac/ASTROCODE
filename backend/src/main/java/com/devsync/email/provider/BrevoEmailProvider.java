package com.devsync.email.provider;

import com.devsync.common.config.AppProperties;
import com.devsync.email.dto.EmailProviderResult;
import com.devsync.email.dto.EmailSendCommand;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.HttpTimeoutException;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

@Component
public class BrevoEmailProvider implements EmailProvider {

    private static final Logger log = LoggerFactory.getLogger(BrevoEmailProvider.class);

    private final AppProperties appProperties;
    private final ObjectMapper objectMapper;
    private volatile HttpClient httpClient;

    public BrevoEmailProvider(AppProperties appProperties, ObjectMapper objectMapper) {
        this.appProperties = appProperties;
        this.objectMapper = objectMapper;
        this.httpClient = buildClient(appProperties);
    }

    protected HttpClient buildClient(AppProperties properties) {
        return HttpClient.newBuilder()
            .connectTimeout(Duration.ofMillis(Math.max(1000, properties.getEmail().getConnectTimeoutMs())))
            .build();
    }

    @Override
    public String getName() {
        return "brevo";
    }

    @Override
    public boolean isConfigured() {
        AppProperties.Email cfg = appProperties.getEmail();
        return cfg.getBrevoApiKey() != null
            && !cfg.getBrevoApiKey().isBlank()
            && cfg.getFromAddress() != null
            && !cfg.getFromAddress().isBlank();
    }

    @Override
    public EmailProviderResult send(EmailSendCommand command) {
        AppProperties.Email cfg = appProperties.getEmail();
        if (!isConfigured()) {
            return EmailProviderResult.permanentFailure(
                503,
                "Email provider credentials or sender address are not configured"
            );
        }

        try {
            String baseUrl = cfg.getBrevoApiUrl().endsWith("/")
                ? cfg.getBrevoApiUrl().substring(0, cfg.getBrevoApiUrl().length() - 1)
                : cfg.getBrevoApiUrl();

            Map<String, Object> body = new LinkedHashMap<>();
            body.put("sender", Map.of(
                "name", cfg.getFromName(),
                "email", cfg.getFromAddress().trim()
            ));
            body.put("to", List.of(Map.of("email", command.recipientEmail())));
            body.put("subject", command.subject());
            body.put("htmlContent", command.htmlBody());
            body.put("textContent", command.textBody());
            body.put("headers", Map.of(
                "X-Mailin-Track", "0",
                "X-Mailin-Track-Links", "0"
            ));

            HttpRequest request = HttpRequest.newBuilder()
                .uri(URI.create(baseUrl + "/v3/smtp/email"))
                .timeout(Duration.ofMillis(Math.max(2000, cfg.getRequestTimeoutMs())))
                .header("accept", "application/json")
                .header("content-type", "application/json")
                .header("api-key", cfg.getBrevoApiKey().trim())
                .POST(HttpRequest.BodyPublishers.ofString(objectMapper.writeValueAsString(body)))
                .build();

            HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
            int status = response.statusCode();

            if (status >= 200 && status < 300) {
                String messageId = extractMessageId(response.body());
                return EmailProviderResult.accepted(messageId, status);
            }

            if (status == 401 || status == 403) {
                log.error("Brevo rejected transactional email authentication (HTTP {})", status);
                return EmailProviderResult.permanentFailure(status, "Email provider authentication failed");
            }

            if (status == 400 || status == 422) {
                log.warn("Brevo rejected email payload/recipient (HTTP {}) for template {}", status, command.templateIdentifier());
                return EmailProviderResult.permanentFailure(status, "Email payload or recipient rejected by provider (HTTP " + status + ")");
            }

            if (status == 429) {
                Integer retryAfter = parseRetryAfter(response);
                log.warn("Brevo rate limit reached (HTTP 429), retryAfter={}s", retryAfter);
                return EmailProviderResult.retryableFailure(status, retryAfter, "Email provider rate limit exceeded");
            }

            if (status >= 500) {
                Integer retryAfter = parseRetryAfter(response);
                log.warn("Brevo temporary server failure (HTTP {})", status);
                return EmailProviderResult.retryableFailure(status, retryAfter, "Email provider temporarily unavailable (HTTP " + status + ")");
            }

            return EmailProviderResult.permanentFailure(status, "Unexpected email provider response (HTTP " + status + ")");
        } catch (HttpTimeoutException ex) {
            log.warn("Brevo request timed out for template {}", command.templateIdentifier());
            return EmailProviderResult.retryableFailure(504, null, "Email provider request timed out");
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            return EmailProviderResult.retryableFailure(503, null, "Email dispatch interrupted");
        } catch (IOException ex) {
            log.warn("Brevo transport failure for template {}: {}", command.templateIdentifier(), ex.getClass().getSimpleName());
            return EmailProviderResult.retryableFailure(503, null, "Network error communicating with email provider");
        } catch (Exception ex) {
            log.error("Unexpected error preparing Brevo email for template {}: {}", command.templateIdentifier(), ex.getClass().getSimpleName());
            return EmailProviderResult.permanentFailure(500, "Failed to prepare transactional email");
        }
    }

    private String extractMessageId(String responseBody) {
        if (responseBody == null || responseBody.isBlank()) {
            return null;
        }
        try {
            JsonNode node = objectMapper.readTree(responseBody);
            if (node.hasNonNull("messageId")) {
                return node.get("messageId").asText();
            }
        } catch (Exception ignored) {
            // Keep null messageId if provider returned a custom 2xx body.
        }
        return null;
    }

    private Integer parseRetryAfter(HttpResponse<?> response) {
        return response.headers().firstValue("Retry-After")
            .map(String::trim)
            .map(raw -> {
                try {
                    int sec = Integer.parseInt(raw);
                    return Math.max(1, Math.min(sec, 3600));
                } catch (NumberFormatException ex) {
                    return null;
                }
            })
            .orElse(null);
    }
}
