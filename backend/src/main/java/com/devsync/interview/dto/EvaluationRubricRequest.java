package com.devsync.interview.dto;

import com.devsync.interview.model.InterviewRecommendation;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;

public record EvaluationRubricRequest(
    @Min(1) @Max(10) Integer problemSolvingScore,
    @Min(1) @Max(10) Integer codeCorrectnessScore,
    @Min(1) @Max(10) Integer codeQualityScore,
    @Min(1) @Max(10) Integer complexityScore,
    @Min(1) @Max(10) Integer communicationScore,
    @Min(1) @Max(10) Integer testingDebuggingScore,
    @Min(1) @Max(10) Integer technicalUnderstandingScore,
    @Min(1) @Max(10) Integer overallScore,
    InterviewRecommendation recommendation,
    @Size(max = 5000) String feedbackText,
    @Size(max = 5000) String summaryText
) {}
