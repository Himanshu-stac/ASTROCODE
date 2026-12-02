package com.devsync.version.dto;

import java.util.List;
import java.util.UUID;

public record VersionComparisonDto(
    UUID projectId,
    int baseVersionNumber,
    String baseLabel,
    Integer targetVersionNumber,
    String targetLabel,
    int totalAdditions,
    int totalDeletions,
    List<FileDiffDto> files
) {}
