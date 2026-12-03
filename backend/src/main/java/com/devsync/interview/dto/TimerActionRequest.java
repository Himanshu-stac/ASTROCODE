package com.devsync.interview.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;

public record TimerActionRequest(
    @NotBlank(message = "Timer action is required")
    String action,

    @Min(1)
    @Max(120)
    Integer extraMinutes
) {}
