package com.devsync.collaboration.dto;

import jakarta.validation.constraints.NotBlank;

public record CompactDocumentRequest(
    @NotBlank(message = "Encoded Yjs state is required")
    String stateBase64,
    String content
) {}
