package com.devsync.interview.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.time.Instant;

public record InterviewLifecycleRequest(
    @NotBlank(message = "Lifecycle action is required")
    String action,
    Instant scheduledAt,
    @Min(5) @Max(240) Integer durationMinutes,
    @Size(max = 500) String cancelReason
) {}
