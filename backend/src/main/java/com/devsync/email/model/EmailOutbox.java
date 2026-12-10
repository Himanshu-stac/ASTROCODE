package com.devsync.email.model;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "email_outbox")
public class EmailOutbox {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "recipient_email", nullable = false, length = 255)
    private String recipientEmail;

    @Enumerated(EnumType.STRING)
    @Column(name = "email_type", nullable = false, length = 50)
    private EmailType emailType;

    @Column(name = "template_identifier", nullable = false, length = 80)
    private String templateIdentifier;

    @Column(nullable = false)
    private int priority = 5;

    @Column(name = "encrypted_payload", columnDefinition = "TEXT")
    private String encryptedPayload;

    @Column(name = "dedupe_key", length = 128)
    private String dedupeKey;

    @Enumerated(EnumType.STRING)
    @Column(name = "delivery_status", nullable = false, length = 20)
    private EmailDeliveryStatus deliveryStatus = EmailDeliveryStatus.QUEUED;

    @Column(name = "attempt_count", nullable = false)
    private int attemptCount = 0;

    @Column(name = "next_retry_at", nullable = false)
    private Instant nextRetryAt;

    @Column(name = "provider_message_id", length = 255)
    private String providerMessageId;

    @Column(name = "sanitized_last_error", length = 500)
    private String sanitizedLastError;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "sent_at")
    private Instant sentAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    protected EmailOutbox() {}

    public EmailOutbox(
        String recipientEmail,
        EmailType emailType,
        String templateIdentifier,
        int priority,
        String encryptedPayload,
        String dedupeKey
    ) {
        this.recipientEmail = recipientEmail;
        this.emailType = emailType;
        this.templateIdentifier = templateIdentifier;
        this.priority = priority;
        this.encryptedPayload = encryptedPayload;
        this.dedupeKey = dedupeKey;
        this.deliveryStatus = EmailDeliveryStatus.QUEUED;
        this.nextRetryAt = Instant.now();
    }

    @PrePersist
    void onCreate() {
        Instant now = Instant.now();
        if (this.nextRetryAt == null) {
            this.nextRetryAt = now;
        }
        this.createdAt = now;
        this.updatedAt = now;
    }

    @PreUpdate
    void onUpdate() {
        this.updatedAt = Instant.now();
    }

    public UUID getId() { return id; }
    public String getRecipientEmail() { return recipientEmail; }
    public EmailType getEmailType() { return emailType; }
    public String getTemplateIdentifier() { return templateIdentifier; }
    public int getPriority() { return priority; }
    public String getEncryptedPayload() { return encryptedPayload; }
    public void setEncryptedPayload(String encryptedPayload) { this.encryptedPayload = encryptedPayload; }
    public String getDedupeKey() { return dedupeKey; }
    public EmailDeliveryStatus getDeliveryStatus() { return deliveryStatus; }
    public void setDeliveryStatus(EmailDeliveryStatus deliveryStatus) { this.deliveryStatus = deliveryStatus; }
    public int getAttemptCount() { return attemptCount; }
    public void setAttemptCount(int attemptCount) { this.attemptCount = attemptCount; }
    public Instant getNextRetryAt() { return nextRetryAt; }
    public void setNextRetryAt(Instant nextRetryAt) { this.nextRetryAt = nextRetryAt; }
    public String getProviderMessageId() { return providerMessageId; }
    public void setProviderMessageId(String providerMessageId) { this.providerMessageId = providerMessageId; }
    public String getSanitizedLastError() { return sanitizedLastError; }
    public void setSanitizedLastError(String sanitizedLastError) { this.sanitizedLastError = sanitizedLastError; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getSentAt() { return sentAt; }
    public void setSentAt(Instant sentAt) { this.sentAt = sentAt; }
    public Instant getUpdatedAt() { return updatedAt; }
}
