package com.devsync.auth.event;

import java.util.UUID;

public record UserSessionsRevokedEvent(UUID userId, String reason) {
}
