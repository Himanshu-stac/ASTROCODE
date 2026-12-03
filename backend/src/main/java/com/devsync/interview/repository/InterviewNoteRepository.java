package com.devsync.interview.repository;

import com.devsync.interview.model.InterviewNote;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface InterviewNoteRepository extends JpaRepository<InterviewNote, UUID> {

    @Query("""
        SELECT n FROM InterviewNote n
        JOIN FETCH n.author a
        WHERE n.session.id = :sessionId
        ORDER BY n.createdAt DESC
        """)
    List<InterviewNote> findAllBySessionIdWithAuthor(@Param("sessionId") UUID sessionId);

    Optional<InterviewNote> findByIdAndSessionId(UUID id, UUID sessionId);
}
