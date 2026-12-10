package com.devsync.auth.event;

import java.util.UUID;

public record UserEmailVerifiedEvent(UUID userId, String email) {
}
