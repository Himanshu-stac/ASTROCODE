package com.devsync.interview.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record InterviewNoteRequest(
    @Size(max = 40)
    String category,

    @NotBlank(message = "Note content is required")
    @Size(max = 10000)
    String content
) {}
