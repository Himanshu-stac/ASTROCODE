package com.devsync.interview.dto;

import com.devsync.interview.model.InterviewDifficulty;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.List;

public record CreateInterviewRequest(
    @NotBlank(message = "Interview title is required")
    @Size(max = 180)
    String title,

    @NotBlank(message = "Problem title is required")
    @Size(max = 200)
    String problemTitle,

    @NotBlank(message = "Problem description is required")
    String problemDescription,

    @Size(max = 40)
    String defaultLanguage,

    String starterCode,

    @Min(5)
    @Max(240)
    Integer durationMinutes,

    @Size(max = 160)
    String invitedEmail,

    @Size(max = 2000)
    String description,

    InterviewDifficulty difficulty,

    List<@Size(max = 30) String> allowedLanguages,

    Instant scheduledAt,

    Boolean startImmediately,

    Boolean allowCandidateAi,

    @Min(500) @Max(20000)
    Integer executionTimeLimitMs,

    @Min(16384) @Max(1048576)
    Integer memoryLimitKb,

    List<@Valid InterviewTestCaseRequest> testCases
) {}
