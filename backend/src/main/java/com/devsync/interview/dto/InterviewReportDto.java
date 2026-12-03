package com.devsync.interview.dto;

import com.devsync.interview.model.InterviewRecommendation;
import com.devsync.interview.model.InterviewRole;
import com.devsync.interview.model.InterviewStatus;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record InterviewReportDto(
    UUID sessionId,
    String title,
    String roomCode,
    String problemTitle,
    String defaultLanguage,
    InterviewStatus status,
    InterviewRole viewerRole,
    int durationSeconds,
    int elapsedSeconds,
    int submissionCount,
    InterviewRecommendation recommendation,
    Integer overallScore,
    String summaryText,
    List<InterviewParticipantDto> participants,
    List<InterviewSubmissionDto> submissions,
    List<InterviewNoteDto> privateNotes,
    Instant startedAt,
    Instant endedAt,
    Instant createdAt
) {}
