package com.devsync.version.dto;

import java.util.UUID;

public record RestoreVersionResponse(
    UUID projectId,
    int restoredToVersionNumber,
    int restoredFilesCount,
    int deletedFilesCount,
    VersionSummaryDto restoreSnapshot,
    VersionSummaryDto preRestoreSnapshot
) {}
