package com.devsync.version.dto;

import com.devsync.version.model.FileChangeType;
import java.util.UUID;

public record VersionChangedFileDto(
    UUID fileId,
    String filePath,
    String language,
    FileChangeType changeType,
    int additions,
    int deletions
) {}
