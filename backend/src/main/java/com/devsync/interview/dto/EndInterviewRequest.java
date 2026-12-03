package com.devsync.interview.dto;

import com.devsync.interview.model.InterviewRecommendation;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;

public record EndInterviewRequest(
    InterviewRecommendation recommendation,

    @Min(1)
    @Max(10)
    Integer overallScore,

    @Size(max = 5000)
    String summaryText
) {}
