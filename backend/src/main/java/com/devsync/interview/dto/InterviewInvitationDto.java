package com.devsync.interview.dto;

import java.time.Instant;
import java.util.UUID;

public record InterviewInvitationDto(
    UUID id,
    String token,
    String invitedEmail,
    boolean revoked,
    Instant usedAt,
    Instant expiresAt,
    Instant createdAt
) {}
