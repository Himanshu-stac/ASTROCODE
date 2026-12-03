package com.devsync.interview.dto;

import com.devsync.interview.model.InterviewRecommendation;
import com.devsync.interview.model.InterviewRole;
import com.devsync.interview.model.InterviewStatus;
import com.devsync.interview.model.TimerStatus;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record InterviewDetailDto(
    UUID id,
    UUID projectId,
    UUID solutionFileId,
    String title,
    String roomCode,
    String problemTitle,
    String problemDescription,
    String defaultLanguage,
    InterviewStatus status,
    TimerStatus timerStatus,
    int durationSeconds,
    int remainingSeconds,
    Instant timerStartedAt,
    InterviewRole currentUserRole,
    InterviewRecommendation recommendation,
    Integer overallScore,
    String summaryText,
    List<InterviewParticipantDto> participants,
    List<InterviewInvitationDto> invitations,
    List<InterviewSubmissionDto> submissions,
    List<InterviewNoteDto> notes,
    Instant startedAt,
    Instant endedAt,
    Instant createdAt
) {}
