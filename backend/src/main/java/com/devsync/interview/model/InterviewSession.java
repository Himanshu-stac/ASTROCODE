package com.devsync.interview.model;

import com.devsync.auth.model.User;
import com.devsync.project.model.Project;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.PrePersist;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "interview_sessions")
public class InterviewSession {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "project_id", nullable = false)
    private Project project;

    @Column(name = "solution_file_id")
    private UUID solutionFileId;

    @Column(nullable = false, length = 180)
    private String title;

    @Column(name = "room_code", nullable = false, unique = true, length = 20)
    private String roomCode;

    @Column(name = "problem_title", nullable = false, length = 200)
    private String problemTitle;

    @Column(name = "problem_description", nullable = false, columnDefinition = "TEXT")
    private String problemDescription;

    @Column(name = "default_language", nullable = false, length = 40)
    private String defaultLanguage = "java";

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 30)
    private InterviewStatus status = InterviewStatus.ACTIVE;

    @Enumerated(EnumType.STRING)
    @Column(name = "timer_status", nullable = false, length = 20)
    private TimerStatus timerStatus = TimerStatus.IDLE;

    @Column(name = "duration_seconds", nullable = false)
    private int durationSeconds = 2700;

    @Column(name = "remaining_seconds_snapshot", nullable = false)
    private int remainingSecondsSnapshot = 2700;

    @Column(name = "timer_started_at")
    private Instant timerStartedAt;

    @Enumerated(EnumType.STRING)
    @Column(length = 30)
    private InterviewRecommendation recommendation;

    @Column(name = "overall_score")
    private Integer overallScore;

    @Column(name = "summary_text", columnDefinition = "TEXT")
    private String summaryText;

    @Column(columnDefinition = "TEXT")
    private String description;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private InterviewDifficulty difficulty = InterviewDifficulty.MEDIUM;

    @Column(name = "allowed_languages", nullable = false, columnDefinition = "TEXT")
    private String allowedLanguages = "java,python,cpp,c,javascript,typescript";

    @Column(name = "scheduled_at")
    private Instant scheduledAt;

    @Column(name = "paused_at")
    private Instant pausedAt;

    @Column(name = "cancelled_at")
    private Instant cancelledAt;

    @Column(name = "cancel_reason", length = 500)
    private String cancelReason;

    @Column(name = "allow_candidate_ai", nullable = false)
    private boolean allowCandidateAi = false;

    @Column(name = "execution_time_limit_ms", nullable = false)
    private int executionTimeLimitMs = 5000;

    @Column(name = "memory_limit_kb", nullable = false)
    private int memoryLimitKb = 262144;

    @Column(name = "problem_solving_score")
    private Integer problemSolvingScore;

    @Column(name = "code_correctness_score")
    private Integer codeCorrectnessScore;

    @Column(name = "code_quality_score")
    private Integer codeQualityScore;

    @Column(name = "complexity_score")
    private Integer complexityScore;

    @Column(name = "communication_score")
    private Integer communicationScore;

    @Column(name = "testing_debugging_score")
    private Integer testingDebuggingScore;

    @Column(name = "technical_understanding_score")
    private Integer technicalUnderstandingScore;

    @Column(name = "feedback_text", columnDefinition = "TEXT")
    private String feedbackText;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "created_by_id", nullable = false)
    private User createdBy;

    @Column(name = "started_at")
    private Instant startedAt;

    @Column(name = "ended_at")
    private Instant endedAt;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    public InterviewSession() {}

    @PrePersist
    void onCreate() {
        Instant now = Instant.now();
        if (this.createdAt == null) this.createdAt = now;
        this.updatedAt = now;
    }

    @PreUpdate
    void onUpdate() {
        this.updatedAt = Instant.now();
    }

    public UUID getId() { return id; }
    public Project getProject() { return project; }
    public void setProject(Project project) { this.project = project; }
    public UUID getSolutionFileId() { return solutionFileId; }
    public void setSolutionFileId(UUID solutionFileId) { this.solutionFileId = solutionFileId; }
    public String getTitle() { return title; }
    public void setTitle(String title) { this.title = title; }
    public String getRoomCode() { return roomCode; }
    public void setRoomCode(String roomCode) { this.roomCode = roomCode; }
    public String getProblemTitle() { return problemTitle; }
    public void setProblemTitle(String problemTitle) { this.problemTitle = problemTitle; }
    public String getProblemDescription() { return problemDescription; }
    public void setProblemDescription(String problemDescription) { this.problemDescription = problemDescription; }
    public String getDefaultLanguage() { return defaultLanguage; }
    public void setDefaultLanguage(String defaultLanguage) { this.defaultLanguage = defaultLanguage; }
    public InterviewStatus getStatus() { return status; }
    public void setStatus(InterviewStatus status) { this.status = status; }
    public TimerStatus getTimerStatus() { return timerStatus; }
    public void setTimerStatus(TimerStatus timerStatus) { this.timerStatus = timerStatus; }
    public int getDurationSeconds() { return durationSeconds; }
    public void setDurationSeconds(int durationSeconds) { this.durationSeconds = durationSeconds; }
    public int getRemainingSecondsSnapshot() { return remainingSecondsSnapshot; }
    public void setRemainingSecondsSnapshot(int remainingSecondsSnapshot) {
        this.remainingSecondsSnapshot = remainingSecondsSnapshot;
    }
    public Instant getTimerStartedAt() { return timerStartedAt; }
    public void setTimerStartedAt(Instant timerStartedAt) { this.timerStartedAt = timerStartedAt; }
    public InterviewRecommendation getRecommendation() { return recommendation; }
    public void setRecommendation(InterviewRecommendation recommendation) { this.recommendation = recommendation; }
    public Integer getOverallScore() { return overallScore; }
    public void setOverallScore(Integer overallScore) { this.overallScore = overallScore; }
    public String getSummaryText() { return summaryText; }
    public void setSummaryText(String summaryText) { this.summaryText = summaryText; }
    public String getDescription() { return description; }
    public void setDescription(String description) { this.description = description; }
    public InterviewDifficulty getDifficulty() { return difficulty; }
    public void setDifficulty(InterviewDifficulty difficulty) { this.difficulty = difficulty; }
    public String getAllowedLanguages() { return allowedLanguages; }
    public void setAllowedLanguages(String allowedLanguages) { this.allowedLanguages = allowedLanguages; }
    public Instant getScheduledAt() { return scheduledAt; }
    public void setScheduledAt(Instant scheduledAt) { this.scheduledAt = scheduledAt; }
    public Instant getPausedAt() { return pausedAt; }
    public void setPausedAt(Instant pausedAt) { this.pausedAt = pausedAt; }
    public Instant getCancelledAt() { return cancelledAt; }
    public void setCancelledAt(Instant cancelledAt) { this.cancelledAt = cancelledAt; }
    public String getCancelReason() { return cancelReason; }
    public void setCancelReason(String cancelReason) { this.cancelReason = cancelReason; }
    public boolean isAllowCandidateAi() { return allowCandidateAi; }
    public void setAllowCandidateAi(boolean allowCandidateAi) { this.allowCandidateAi = allowCandidateAi; }
    public int getExecutionTimeLimitMs() { return executionTimeLimitMs; }
    public void setExecutionTimeLimitMs(int executionTimeLimitMs) { this.executionTimeLimitMs = executionTimeLimitMs; }
    public int getMemoryLimitKb() { return memoryLimitKb; }
    public void setMemoryLimitKb(int memoryLimitKb) { this.memoryLimitKb = memoryLimitKb; }
    public Integer getProblemSolvingScore() { return problemSolvingScore; }
    public void setProblemSolvingScore(Integer problemSolvingScore) { this.problemSolvingScore = problemSolvingScore; }
    public Integer getCodeCorrectnessScore() { return codeCorrectnessScore; }
    public void setCodeCorrectnessScore(Integer codeCorrectnessScore) { this.codeCorrectnessScore = codeCorrectnessScore; }
    public Integer getCodeQualityScore() { return codeQualityScore; }
    public void setCodeQualityScore(Integer codeQualityScore) { this.codeQualityScore = codeQualityScore; }
    public Integer getComplexityScore() { return complexityScore; }
    public void setComplexityScore(Integer complexityScore) { this.complexityScore = complexityScore; }
    public Integer getCommunicationScore() { return communicationScore; }
    public void setCommunicationScore(Integer communicationScore) { this.communicationScore = communicationScore; }
    public Integer getTestingDebuggingScore() { return testingDebuggingScore; }
    public void setTestingDebuggingScore(Integer testingDebuggingScore) { this.testingDebuggingScore = testingDebuggingScore; }
    public Integer getTechnicalUnderstandingScore() { return technicalUnderstandingScore; }
    public void setTechnicalUnderstandingScore(Integer technicalUnderstandingScore) { this.technicalUnderstandingScore = technicalUnderstandingScore; }
    public String getFeedbackText() { return feedbackText; }
    public void setFeedbackText(String feedbackText) { this.feedbackText = feedbackText; }
    public User getCreatedBy() { return createdBy; }
    public void setCreatedBy(User createdBy) { this.createdBy = createdBy; }
    public Instant getStartedAt() { return startedAt; }
    public void setStartedAt(Instant startedAt) { this.startedAt = startedAt; }
    public Instant getEndedAt() { return endedAt; }
    public void setEndedAt(Instant endedAt) { this.endedAt = endedAt; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
}
