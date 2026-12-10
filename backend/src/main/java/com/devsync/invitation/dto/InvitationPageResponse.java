package com.devsync.invitation.dto;

import java.util.List;

public record InvitationPageResponse(
    List<InvitationResponse> items,
    int page,
    int size,
    long totalItems,
    int totalPages
) {}
