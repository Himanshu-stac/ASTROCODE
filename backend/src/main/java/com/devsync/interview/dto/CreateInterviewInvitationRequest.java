package com.devsync.interview.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;

public record CreateInterviewInvitationRequest(
    @Size(max = 160)
    String invitedEmail,

    @Min(1)
    @Max(168)
    Integer expiresInHours
) {}
