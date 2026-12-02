package com.devsync.collaboration.event;

import java.util.UUID;

public record ProjectMemberRemovedEvent(UUID projectId, UUID userId) {}
