package com.devsync.room.dto;

import java.util.List;

public record RoomDetailResponse(
    RoomResponse room,
    List<RoomMemberResponse> participants,
    List<RoomInvitationResponse> invitations,
    List<ChatMessageResponse> messages
) {}
