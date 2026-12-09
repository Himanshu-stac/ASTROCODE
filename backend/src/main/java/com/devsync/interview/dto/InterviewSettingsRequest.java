package com.devsync.interview.dto;

import com.devsync.interview.model.InterviewDifficulty;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;
import java.util.List;

public record InterviewSettingsRequest(
    Boolean allowCandidateAi,
    @Min(500) @Max(20000) Integer executionTimeLimitMs,
    @Min(16384) @Max(1048576) Integer memoryLimitKb,
    List<@Size(max = 30) String> allowedLanguages,
    InterviewDifficulty difficulty
) {}
