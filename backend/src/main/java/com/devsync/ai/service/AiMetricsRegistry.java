package com.devsync.ai.service;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicLong;
import org.springframework.stereotype.Component;

/**
 * Sanitized in-memory telemetry for AI requests, retries, fallbacks, failures, and token consumption.
 * Never stores prompts, source code, filenames, user identifiers, or API credentials.
 */
@Component
public class AiMetricsRegistry {

    public record ModelStats(
        long successes,
        long failures,
        long retries,
        long totalLatencyMs,
        long totalTokens
    ) {}

    public record Snapshot(
        long totalRequests,
        long successfulRequests,
        long failedRequests,
        long rateLimitedRequests,
        long circuitBreakerRejections,
        long retryAttempts,
        long fallbackAttempts,
        long timeoutFailures,
        long duplicateRejections,
        long averageLatencyMs,
        long promptTokensTotal,
        long completionTokensTotal,
        long totalTokensTotal,
        Map<String, ModelStats> models
    ) {}

    private static final class MutableModelStats {
        final AtomicLong successes = new AtomicLong();
        final AtomicLong failures = new AtomicLong();
        final AtomicLong retries = new AtomicLong();
        final AtomicLong latencyMs = new AtomicLong();
        final AtomicLong tokens = new AtomicLong();
    }

    private final AtomicLong totalRequests = new AtomicLong();
    private final AtomicLong successfulRequests = new AtomicLong();
    private final AtomicLong failedRequests = new AtomicLong();
    private final AtomicLong rateLimitedRequests = new AtomicLong();
    private final AtomicLong circuitBreakerRejections = new AtomicLong();
    private final AtomicLong retryAttempts = new AtomicLong();
    private final AtomicLong fallbackAttempts = new AtomicLong();
    private final AtomicLong timeoutFailures = new AtomicLong();
    private final AtomicLong duplicateRejections = new AtomicLong();
    private final AtomicLong totalLatencyMs = new AtomicLong();
    private final AtomicLong promptTokensTotal = new AtomicLong();
    private final AtomicLong completionTokensTotal = new AtomicLong();
    private final AtomicLong totalTokensTotal = new AtomicLong();
    private final ConcurrentHashMap<String, MutableModelStats> perModel = new ConcurrentHashMap<>();

    public void recordAttemptStarted() {
        totalRequests.incrementAndGet();
    }

    public void recordSuccess(
        String modelKey,
        long latencyMs,
        Integer promptTokens,
        Integer completionTokens,
        Integer totalTokens
    ) {
        successfulRequests.incrementAndGet();
        long safeLatency = Math.max(0L, latencyMs);
        totalLatencyMs.addAndGet(safeLatency);
        long p = promptTokens != null ? Math.max(0, promptTokens) : 0L;
        long c = completionTokens != null ? Math.max(0, completionTokens) : 0L;
        long t = totalTokens != null ? Math.max(0, totalTokens) : (p + c);
        promptTokensTotal.addAndGet(p);
        completionTokensTotal.addAndGet(c);
        totalTokensTotal.addAndGet(t);

        MutableModelStats stats = perModel.computeIfAbsent(safeKey(modelKey), ignored -> new MutableModelStats());
        stats.successes.incrementAndGet();
        stats.latencyMs.addAndGet(safeLatency);
        stats.tokens.addAndGet(t);
    }

    public void recordFailure(String modelKey, boolean isTimeout) {
        failedRequests.incrementAndGet();
        if (isTimeout) {
            timeoutFailures.incrementAndGet();
        }
        if (modelKey != null && !modelKey.isBlank()) {
            perModel.computeIfAbsent(safeKey(modelKey), ignored -> new MutableModelStats()).failures.incrementAndGet();
        }
    }

    public void recordRetry(String modelKey) {
        retryAttempts.incrementAndGet();
        if (modelKey != null && !modelKey.isBlank()) {
            perModel.computeIfAbsent(safeKey(modelKey), ignored -> new MutableModelStats()).retries.incrementAndGet();
        }
    }

    public void recordFallback() {
        fallbackAttempts.incrementAndGet();
    }

    public void recordRateLimited() {
        rateLimitedRequests.incrementAndGet();
    }

    public void recordCircuitBreakerRejection() {
        circuitBreakerRejections.incrementAndGet();
    }

    public void recordDuplicateRejection() {
        duplicateRejections.incrementAndGet();
    }

    public Snapshot snapshot() {
        long succ = successfulRequests.get();
        long avgLatency = succ > 0 ? totalLatencyMs.get() / succ : 0L;
        Map<String, ModelStats> modelMap = new LinkedHashMap<>();
        perModel.forEach((k, v) -> modelMap.put(
            k,
            new ModelStats(v.successes.get(), v.failures.get(), v.retries.get(), v.latencyMs.get(), v.tokens.get())
        ));
        return new Snapshot(
            totalRequests.get(),
            succ,
            failedRequests.get(),
            rateLimitedRequests.get(),
            circuitBreakerRejections.get(),
            retryAttempts.get(),
            fallbackAttempts.get(),
            timeoutFailures.get(),
            duplicateRejections.get(),
            avgLatency,
            promptTokensTotal.get(),
            completionTokensTotal.get(),
            totalTokensTotal.get(),
            modelMap
        );
    }

    public void reset() {
        totalRequests.set(0);
        successfulRequests.set(0);
        failedRequests.set(0);
        rateLimitedRequests.set(0);
        circuitBreakerRejections.set(0);
        retryAttempts.set(0);
        fallbackAttempts.set(0);
        timeoutFailures.set(0);
        duplicateRejections.set(0);
        totalLatencyMs.set(0);
        promptTokensTotal.set(0);
        completionTokensTotal.set(0);
        totalTokensTotal.set(0);
        perModel.clear();
    }

    private String safeKey(String key) {
        return key == null || key.isBlank() ? "unknown" : key.trim();
    }
}
