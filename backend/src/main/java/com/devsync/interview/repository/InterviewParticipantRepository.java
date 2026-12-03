package com.devsync.interview.repository;

import com.devsync.interview.model.InterviewParticipant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface InterviewParticipantRepository extends JpaRepository<InterviewParticipant, UUID> {

    Optional<InterviewParticipant> findBySessionIdAndUserId(UUID sessionId, UUID userId);

    @Query("""
        SELECT p FROM InterviewParticipant p
        JOIN FETCH p.user u
        WHERE p.session.id = :sessionId AND p.user.id = :userId
        """)
    Optional<InterviewParticipant> findBySessionIdAndUserIdWithUser(
        @Param("sessionId") UUID sessionId,
        @Param("userId") UUID userId
    );

    @Query("""
        SELECT p FROM InterviewParticipant p
        JOIN FETCH p.user u
        WHERE p.session.id = :sessionId
        ORDER BY p.joinedAt ASC
        """)
    List<InterviewParticipant> findAllBySessionIdWithUser(@Param("sessionId") UUID sessionId);
}
