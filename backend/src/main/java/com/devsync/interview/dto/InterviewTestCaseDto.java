package com.devsync.interview.dto;

import java.util.UUID;

public record InterviewTestCaseDto(
    UUID id,
    String title,
    String input,
    String expectedOutput,
    boolean hidden,
    int orderIndex
) {}
