package com.devsync.version.dto;

import com.devsync.version.model.SnapshotType;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record VersionSummaryDto(
    UUID id,
    UUID projectId,
    int versionNumber,
    String description,
    SnapshotType snapshotType,
    boolean fullSnapshot,
    int changedFilesCount,
    UUID contributorId,
    String contributorUsername,
    String contributorName,
    Instant createdAt,
    List<VersionChangedFileDto> changedFiles
) {}
