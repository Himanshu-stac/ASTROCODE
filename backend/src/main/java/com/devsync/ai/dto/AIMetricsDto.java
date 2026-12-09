package com.devsync.ai.dto;

import com.devsync.ai.service.AiCircuitBreakerRegistry;
import com.devsync.ai.service.AiMetricsRegistry;
import java.util.Map;

public record AIMetricsDto(
    String provider,
    String primaryModel,
    AiMetricsRegistry.Snapshot metrics,
    Map<String, AiCircuitBreakerRegistry.CircuitSnapshot> circuits
) {}
