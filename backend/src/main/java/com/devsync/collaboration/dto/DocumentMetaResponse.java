package com.devsync.collaboration.dto;

import java.util.UUID;

public record DocumentMetaResponse(
    UUID fileId,
    boolean hasCrdtState,
    long batchCount,
    boolean canEdit
) {}
