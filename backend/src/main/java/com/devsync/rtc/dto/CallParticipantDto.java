package com.devsync.rtc.dto;

import java.time.Instant;
import java.util.UUID;

public record CallParticipantDto(
    UUID userId,
    String username,
    String fullName,
    boolean audioEnabled,
    boolean videoEnabled,
    boolean screenSharing,
    Instant joinedAt
) {}
