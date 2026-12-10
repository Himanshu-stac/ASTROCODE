package com.devsync.email.repository;

import com.devsync.email.model.EmailDeliveryStatus;
import com.devsync.email.model.EmailOutbox;
import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface EmailOutboxRepository extends JpaRepository<EmailOutbox, UUID> {

    @Query("""
        SELECT e FROM EmailOutbox e
        WHERE e.deliveryStatus IN :statuses
          AND e.nextRetryAt <= :now
        ORDER BY e.priority ASC, e.nextRetryAt ASC, e.createdAt ASC
        """)
    List<EmailOutbox> findReadyForDispatch(
        @Param("statuses") Collection<EmailDeliveryStatus> statuses,
        @Param("now") Instant now,
        Pageable pageable
    );

    @Query("""
        SELECT COUNT(e) FROM EmailOutbox e
        WHERE e.deliveryStatus = com.devsync.email.model.EmailDeliveryStatus.SENT
          AND e.sentAt >= :since
        """)
    long countSentSince(@Param("since") Instant since);

    @Query("""
        SELECT e FROM EmailOutbox e
        WHERE e.dedupeKey = :dedupeKey
          AND e.deliveryStatus IN ('QUEUED', 'PROCESSING', 'RETRYING')
        """)
    Optional<EmailOutbox> findActiveByDedupeKey(@Param("dedupeKey") String dedupeKey);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("""
        UPDATE EmailOutbox e
        SET e.deliveryStatus = com.devsync.email.model.EmailDeliveryStatus.PROCESSING,
            e.updatedAt = :now
        WHERE e.id = :id
          AND e.deliveryStatus IN ('QUEUED', 'RETRYING')
        """)
    int claimForProcessing(@Param("id") UUID id, @Param("now") Instant now);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("""
        UPDATE EmailOutbox e
        SET e.deliveryStatus = com.devsync.email.model.EmailDeliveryStatus.RETRYING,
            e.nextRetryAt = :now,
            e.updatedAt = :now
        WHERE e.deliveryStatus = com.devsync.email.model.EmailDeliveryStatus.PROCESSING
          AND e.updatedAt < :staleBefore
        """)
    int recoverStaleProcessing(@Param("staleBefore") Instant staleBefore, @Param("now") Instant now);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("""
        DELETE FROM EmailOutbox e
        WHERE e.deliveryStatus IN ('SENT', 'FAILED')
          AND e.updatedAt < :cutoff
        """)
    int purgeCompletedBefore(@Param("cutoff") Instant cutoff);
}
