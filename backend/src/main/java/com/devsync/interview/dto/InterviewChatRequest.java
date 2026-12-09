package com.devsync.interview.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record InterviewChatRequest(
    @NotBlank(message = "Chat message cannot be blank")
    @Size(max = 2000)
    String content
) {}
