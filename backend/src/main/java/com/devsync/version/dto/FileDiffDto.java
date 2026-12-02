package com.devsync.version.dto;

import com.devsync.version.model.FileChangeType;
import java.util.List;

public record FileDiffDto(
    String filePath,
    String language,
    FileChangeType changeType,
    int additions,
    int deletions,
    String baseContent,
    String targetContent,
    List<DiffLineDto> lines
) {}
