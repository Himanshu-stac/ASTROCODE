package com.devsync.room.dto;

public record JoinRoomRequest(
    String roomIdentifier,
    String inviteToken
) {}
