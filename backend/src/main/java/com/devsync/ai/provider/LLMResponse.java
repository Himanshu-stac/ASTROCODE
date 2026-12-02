package com.devsync.ai.provider;

public record LLMResponse(
    String content,
    String provider,
    String model,
    long latencyMs
) {}
