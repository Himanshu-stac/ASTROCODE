package com.devsync.execution.model;

import com.devsync.auth.model.User;
import com.devsync.project.model.Project;
import com.devsync.project.model.ProjectFile;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "execution_history")
public class ExecutionHistory {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "project_id")
    private Project project;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "file_id")
    private ProjectFile file;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id", nullable = false)
    private User user;

    @Column(nullable = false, length = 30)
    private String language;

    // Preserved legacy DB column mapping for V6__execution_history.sql schema compatibility
    @Column(name = "judge0_language_id", nullable = false)
    private int compilerLanguageCode;

    @Column(name = "source_code", nullable = false, columnDefinition = "TEXT")
    private String sourceCode;

    @Column(columnDefinition = "TEXT")
    private String stdin;

    // Preserved legacy DB column mapping for V6__execution_history.sql schema compatibility
    @Column(name = "judge0_token", length = 120)
    private String providerToken;

    @Column(name = "status_id")
    private Integer statusId;

    @Column(name = "status_description", nullable = false, length = 80)
    private String statusDescription;

    @Column(columnDefinition = "TEXT")
    private String stdout;

    @Column(columnDefinition = "TEXT")
    private String stderr;

    @Column(name = "compile_output", columnDefinition = "TEXT")
    private String compileOutput;

    @Column(name = "execution_time", length = 32)
    private String executionTime;

    @Column(name = "memory_usage_kb")
    private Integer memoryUsageKb;

    @Column(name = "timed_out", nullable = false)
    private boolean timedOut;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    protected ExecutionHistory() {}

    public ExecutionHistory(
        Project project,
        ProjectFile file,
        User user,
        String language,
        int compilerLanguageCode,
        String sourceCode,
        String stdin,
        String providerToken,
        Integer statusId,
        String statusDescription,
        String stdout,
        String stderr,
        String compileOutput,
        String executionTime,
        Integer memoryUsageKb,
        boolean timedOut
    ) {
        this.project = project;
        this.file = file;
        this.user = user;
        this.language = language;
        this.compilerLanguageCode = compilerLanguageCode;
        this.sourceCode = sourceCode;
        this.stdin = stdin;
        this.providerToken = providerToken;
        this.statusId = statusId;
        this.statusDescription = statusDescription;
        this.stdout = stdout;
        this.stderr = stderr;
        this.compileOutput = compileOutput;
        this.executionTime = executionTime;
        this.memoryUsageKb = memoryUsageKb;
        this.timedOut = timedOut;
    }

    @PrePersist
    void onCreate() {
        this.createdAt = Instant.now();
    }

    public UUID getId() {
        return id;
    }

    public Project getProject() {
        return project;
    }

    public ProjectFile getFile() {
        return file;
    }

    public User getUser() {
        return user;
    }

    public String getLanguage() {
        return language;
    }

    public int getCompilerLanguageCode() {
        return compilerLanguageCode;
    }

    public String getSourceCode() {
        return sourceCode;
    }

    public String getStdin() {
        return stdin;
    }

    public String getProviderToken() {
        return providerToken;
    }

    public Integer getStatusId() {
        return statusId;
    }

    public String getStatusDescription() {
        return statusDescription;
    }

    public String getStdout() {
        return stdout;
    }

    public String getStderr() {
        return stderr;
    }

    public String getCompileOutput() {
        return compileOutput;
    }

    public String getExecutionTime() {
        return executionTime;
    }

    public Integer getMemoryUsageKb() {
        return memoryUsageKb;
    }

    public boolean isTimedOut() {
        return timedOut;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }
}
