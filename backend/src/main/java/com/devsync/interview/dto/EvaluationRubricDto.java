package com.devsync.interview.dto;

import com.devsync.interview.model.InterviewRecommendation;

public record EvaluationRubricDto(
    Integer problemSolvingScore,
    Integer codeCorrectnessScore,
    Integer codeQualityScore,
    Integer complexityScore,
    Integer communicationScore,
    Integer testingDebuggingScore,
    Integer technicalUnderstandingScore,
    Integer overallScore,
    InterviewRecommendation recommendation,
    String feedbackText,
    String summaryText
) {}
