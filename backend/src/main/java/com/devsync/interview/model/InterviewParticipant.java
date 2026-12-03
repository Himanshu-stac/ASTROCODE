package com.devsync.interview.model;

import com.devsync.auth.model.User;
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
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "interview_participants")
public class InterviewParticipant {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "session_id", nullable = false)
    private InterviewSession session;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id", nullable = false)
    private User user;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 30)
    private InterviewRole role;

    @Column(name = "joined_at", nullable = false, updatable = false)
    private Instant joinedAt;

    public InterviewParticipant() {}

    public InterviewParticipant(InterviewSession session, User user, InterviewRole role) {
        this.session = session;
        this.user = user;
        this.role = role;
    }

    @PrePersist
    void onCreate() {
        if (this.joinedAt == null) this.joinedAt = Instant.now();
    }

    public UUID getId() { return id; }
    public InterviewSession getSession() { return session; }
    public User getUser() { return user; }
    public InterviewRole getRole() { return role; }
    public void setRole(InterviewRole role) { this.role = role; }
    public Instant getJoinedAt() { return joinedAt; }
}
