package com.devsync.interview.dto;

public record JoinInterviewRequest(
    String token,
    String roomCode
) {}
