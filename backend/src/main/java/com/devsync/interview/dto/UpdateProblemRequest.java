package com.devsync.interview.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record UpdateProblemRequest(
    @NotBlank(message = "Problem title is required")
    @Size(max = 200)
    String problemTitle,

    @NotBlank(message = "Problem description is required")
    String problemDescription,

    @Size(max = 40)
    String defaultLanguage
) {}
