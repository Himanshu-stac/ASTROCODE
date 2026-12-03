package com.devsync.interview.repository;

import com.devsync.interview.model.InterviewSession;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface InterviewSessionRepository extends JpaRepository<InterviewSession, UUID> {

    @Query("""
        SELECT DISTINCT s
        FROM InterviewSession s
        JOIN InterviewParticipant p ON p.session.id = s.id
        WHERE p.user.id = :userId
        ORDER BY s.createdAt DESC
        """)
    List<InterviewSession> findAllByParticipantUserId(@Param("userId") UUID userId);

    Optional<InterviewSession> findByRoomCodeIgnoreCase(String roomCode);
}
