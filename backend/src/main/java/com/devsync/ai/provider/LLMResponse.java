package com.devsync.ai.provider;

public record LLMResponse(
    String content,
    String provider,
    String model,
    long latencyMs,
    Integer promptTokens,
    Integer completionTokens,
    Integer totalTokens,
    boolean fallbackUsed,
    int retryCount
) {
    public LLMResponse(String content, String provider, String model, long latencyMs) {
        this(content, provider, model, latencyMs, null, null, null, false, 0);
    }
}
