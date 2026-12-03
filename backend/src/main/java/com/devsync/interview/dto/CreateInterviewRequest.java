package com.devsync.interview.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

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
    String invitedEmail
) {}
