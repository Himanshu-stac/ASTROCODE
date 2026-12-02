package com.devsync.ai.provider;

import com.devsync.ai.exception.AiProviderTimeoutException;
import com.devsync.ai.exception.AiProviderUnavailableException;
import com.devsync.common.config.AppProperties;
import java.net.SocketTimeoutException;
import java.net.http.HttpTimeoutException;
import java.util.function.Supplier;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;

public abstract class AbstractHttpLLMSupport implements LLMProvider {

    private static final Logger log = LoggerFactory.getLogger(AbstractHttpLLMSupport.class);

    protected final AppProperties appProperties;
    private final RestClient.Builder restClientBuilder;

    protected AbstractHttpLLMSupport(AppProperties appProperties, RestClient.Builder restClientBuilder) {
        this.appProperties = appProperties;
        this.restClientBuilder = restClientBuilder;
    }

    protected RestClient createClient() {
        AppProperties.Ai cfg = appProperties.getAi();
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(Math.max(500, cfg.getConnectTimeoutMs()));
        factory.setReadTimeout(Math.max(1000, cfg.getRequestTimeoutMs()));
        return restClientBuilder.requestFactory(factory).build();
    }

    protected String requireConfiguredApiKey(String providerLabel) {
        String key = appProperties.getAi().getApiKey();
        if (key == null || key.isBlank()) {
            throw new AiProviderUnavailableException(
                providerLabel + " API key is not configured. Set AI_API_KEY on the backend or use AI_PROVIDER=mock."
            );
        }
        return key.trim();
    }

    protected String resolveModel() {
        String configured = appProperties.getAi().getModel();
        return configured != null && !configured.isBlank() ? configured.trim() : getDefaultModel();
    }

    protected String normalizeUrl(String configuredUrl, String fallbackUrl) {
        String raw = configuredUrl != null && !configuredUrl.isBlank() ? configuredUrl.trim() : fallbackUrl;
        return raw.endsWith("/") ? raw.substring(0, raw.length() - 1) : raw;
    }

    protected <T> T executeSafely(String providerLabel, Supplier<T> call) {
        try {
            return call.get();
        } catch (AiProviderUnavailableException | AiProviderTimeoutException ex) {
            throw ex;
        } catch (RestClientResponseException ex) {
            int code = ex.getStatusCode().value();
            log.warn("{} returned HTTP status {}", providerLabel, code);
            if (code == 401 || code == 403) {
                throw new AiProviderUnavailableException(
                    providerLabel + " rejected the configured API credentials (HTTP " + code
                        + "). Verify AI_API_KEY on the backend."
                );
            }
            if (code == 429) {
                throw new AiProviderUnavailableException(
                    providerLabel + " rate limit or quota exceeded (HTTP 429). Please retry shortly."
                );
            }
            if (code == 504) {
                throw new AiProviderTimeoutException(providerLabel + " timed out waiting for a completion.");
            }
            throw new AiProviderUnavailableException(
                providerLabel + " failed to complete the request (HTTP " + code + ")."
            );
        } catch (ResourceAccessException ex) {
            if (isTimeoutCause(ex)) {
                throw new AiProviderTimeoutException(
                    providerLabel + " request timed out after " + appProperties.getAi().getRequestTimeoutMs() + " ms."
                );
            }
            log.warn("{} unreachable: {}", providerLabel, ex.getClass().getSimpleName());
            throw new AiProviderUnavailableException(
                providerLabel + " is currently unreachable. Check backend network connectivity or switch AI_PROVIDER=mock."
            );
        } catch (RestClientException ex) {
            if (isTimeoutCause(ex)) {
                throw new AiProviderTimeoutException(
                    providerLabel + " request timed out after " + appProperties.getAi().getRequestTimeoutMs() + " ms."
                );
            }
            log.warn("{} transport error: {}", providerLabel, ex.getClass().getSimpleName());
            throw new AiProviderUnavailableException(
                providerLabel + " could not process the request right now. Please try again later."
            );
        }
    }

    private boolean isTimeoutCause(Throwable ex) {
        Throwable cursor = ex;
        while (cursor != null) {
            if (cursor instanceof SocketTimeoutException || cursor instanceof HttpTimeoutException) {
                return true;
            }
            cursor = cursor.getCause();
        }
        return false;
    }
}
