package com.devsync.collaboration.event;

import java.util.Set;
import java.util.UUID;

public record ProjectVersionRestoredEvent(
    UUID projectId,
    Set<UUID> restoredFileIds,
    Set<UUID> deletedFileIds,
    int versionNumber,
    String restoredByUsername
) {}
