package com.devsync.interview.repository;

import com.devsync.interview.model.InterviewSubmission;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface InterviewSubmissionRepository extends JpaRepository<InterviewSubmission, UUID> {

    @Query("""
        SELECT sub FROM InterviewSubmission sub
        JOIN FETCH sub.submittedBy u
        WHERE sub.session.id = :sessionId
        ORDER BY sub.submittedAt DESC
        """)
    List<InterviewSubmission> findAllBySessionIdWithUser(@Param("sessionId") UUID sessionId);
}
