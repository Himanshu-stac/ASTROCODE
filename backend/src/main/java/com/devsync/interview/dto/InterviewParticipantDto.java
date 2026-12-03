package com.devsync.interview.dto;

import com.devsync.interview.model.InterviewRole;
import java.time.Instant;
import java.util.UUID;

public record InterviewParticipantDto(
    UUID userId,
    String username,
    String fullName,
    InterviewRole role,
    boolean online,
    Instant joinedAt
) {}
