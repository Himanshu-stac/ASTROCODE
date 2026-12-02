package com.devsync.version.dto;

import java.util.UUID;

public record CreateVersionResponse(
    boolean created,
    VersionSummaryDto version
) {}
