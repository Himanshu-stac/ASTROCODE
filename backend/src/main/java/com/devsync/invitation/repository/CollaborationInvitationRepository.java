package com.devsync.invitation.repository;

import com.devsync.invitation.model.CollaborationInvitation;
import com.devsync.invitation.model.CollaborationInvitationStatus;
import jakarta.persistence.LockModeType;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface CollaborationInvitationRepository extends JpaRepository<CollaborationInvitation, UUID> {

    @Query("""
        SELECT i FROM CollaborationInvitation i
        JOIN FETCH i.project
        JOIN FETCH i.inviter
        LEFT JOIN FETCH i.recipientUser
        WHERE i.id = :id
        """)
    Optional<CollaborationInvitation> findByIdWithDetails(@Param("id") UUID id);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT i FROM CollaborationInvitation i WHERE i.id = :id")
    Optional<CollaborationInvitation> findByIdForUpdate(@Param("id") UUID id);

    boolean existsByProjectIdAndRecipientEmailIgnoreCaseAndStatus(
        UUID projectId,
        String recipientEmail,
        CollaborationInvitationStatus status
    );

    @Query(
        value = """
            SELECT i FROM CollaborationInvitation i
            JOIN FETCH i.project
            JOIN FETCH i.inviter
            LEFT JOIN FETCH i.recipientUser
            WHERE (i.recipientUser.id = :userId OR LOWER(i.recipientEmail) = LOWER(:email))
              AND (:status IS NULL OR i.status = :status)
              AND (:search IS NULL OR LOWER(i.project.name) LIKE :search OR LOWER(i.inviter.username) LIKE :search)
            ORDER BY i.createdAt DESC
            """,
        countQuery = """
            SELECT COUNT(i) FROM CollaborationInvitation i
            WHERE (i.recipientUser.id = :userId OR LOWER(i.recipientEmail) = LOWER(:email))
              AND (:status IS NULL OR i.status = :status)
              AND (:search IS NULL OR LOWER(i.project.name) LIKE :search OR LOWER(i.inviter.username) LIKE :search)
            """
    )
    Page<CollaborationInvitation> findReceived(
        @Param("userId") UUID userId,
        @Param("email") String email,
        @Param("status") CollaborationInvitationStatus status,
        @Param("search") String searchPattern,
        Pageable pageable
    );

    @Query(
        value = """
            SELECT i FROM CollaborationInvitation i
            JOIN FETCH i.project
            JOIN FETCH i.inviter
            LEFT JOIN FETCH i.recipientUser
            WHERE i.inviter.id = :inviterId
              AND (:status IS NULL OR i.status = :status)
              AND (:search IS NULL OR LOWER(i.project.name) LIKE :search OR LOWER(i.recipientEmail) LIKE :search)
            ORDER BY i.createdAt DESC
            """,
        countQuery = """
            SELECT COUNT(i) FROM CollaborationInvitation i
            WHERE i.inviter.id = :inviterId
              AND (:status IS NULL OR i.status = :status)
              AND (:search IS NULL OR LOWER(i.project.name) LIKE :search OR LOWER(i.recipientEmail) LIKE :search)
            """
    )
    Page<CollaborationInvitation> findSent(
        @Param("inviterId") UUID inviterId,
        @Param("status") CollaborationInvitationStatus status,
        @Param("search") String searchPattern,
        Pageable pageable
    );

    @Query(
        value = """
            SELECT i FROM CollaborationInvitation i
            JOIN FETCH i.project
            JOIN FETCH i.inviter
            LEFT JOIN FETCH i.recipientUser
            WHERE i.project.id = :projectId
              AND (:status IS NULL OR i.status = :status)
            ORDER BY i.createdAt DESC
            """,
        countQuery = """
            SELECT COUNT(i) FROM CollaborationInvitation i
            WHERE i.project.id = :projectId
              AND (:status IS NULL OR i.status = :status)
            """
    )
    Page<CollaborationInvitation> findByProjectIdAndOptionalStatus(
        @Param("projectId") UUID projectId,
        @Param("status") CollaborationInvitationStatus status,
        Pageable pageable
    );

    @Query("""
        SELECT i FROM CollaborationInvitation i
        JOIN FETCH i.project
        JOIN FETCH i.inviter
        WHERE i.recipientUser IS NULL
          AND LOWER(i.recipientEmail) = LOWER(:email)
          AND i.status = com.devsync.invitation.model.CollaborationInvitationStatus.PENDING
        """)
    List<CollaborationInvitation> findUnlinkedPendingByEmail(@Param("email") String email);

    @Query("""
        SELECT i FROM CollaborationInvitation i
        JOIN FETCH i.project
        JOIN FETCH i.inviter
        LEFT JOIN FETCH i.recipientUser
        WHERE i.status = com.devsync.invitation.model.CollaborationInvitationStatus.PENDING
          AND i.expiresAt < :now
        """)
    List<CollaborationInvitation> findExpiredPending(@Param("now") Instant now);
}
