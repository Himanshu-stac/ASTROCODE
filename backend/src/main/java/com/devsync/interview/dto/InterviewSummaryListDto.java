package com.devsync.interview.dto;

import com.devsync.interview.model.InterviewDifficulty;
import com.devsync.interview.model.InterviewRole;
import com.devsync.interview.model.InterviewStatus;
import com.devsync.interview.model.TimerStatus;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record InterviewSummaryListDto(
    UUID id,
    UUID projectId,
    String title,
    String roomCode,
    String problemTitle,
    String defaultLanguage,
    InterviewStatus status,
    TimerStatus timerStatus,
    int durationSeconds,
    int remainingSeconds,
    InterviewRole currentUserRole,
    int participantCount,
    int submissionCount,
    Instant createdAt,
    Instant endedAt,
    InterviewDifficulty difficulty,
    Instant scheduledAt,
    List<String> allowedLanguages,
    boolean allowCandidateAi
) {}
