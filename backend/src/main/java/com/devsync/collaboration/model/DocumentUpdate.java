package com.devsync.collaboration.model;

import com.devsync.auth.model.User;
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
@Table(name = "document_updates")
public class DocumentUpdate {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "file_id", nullable = false)
    private ProjectFile file;

    @Column(name = "batch_seq", nullable = false)
    private long batchSeq;

    @Column(name = "update_data", nullable = false, columnDefinition = "BYTEA")
    private byte[] updateData;

    @Column(name = "is_compacted", nullable = false)
    private boolean compacted = false;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "created_by")
    private User createdBy;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    protected DocumentUpdate() {}

    public DocumentUpdate(
        ProjectFile file,
        long batchSeq,
        byte[] updateData,
        boolean compacted,
        User createdBy
    ) {
        this.file = file;
        this.batchSeq = batchSeq;
        this.updateData = updateData;
        this.compacted = compacted;
        this.createdBy = createdBy;
    }

    @PrePersist
    void onCreate() {
        this.createdAt = Instant.now();
    }

    public UUID getId() {
        return id;
    }

    public ProjectFile getFile() {
        return file;
    }

    public long getBatchSeq() {
        return batchSeq;
    }

    public byte[] getUpdateData() {
        return updateData;
    }

    public boolean isCompacted() {
        return compacted;
    }

    public User getCreatedBy() {
        return createdBy;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }
}
