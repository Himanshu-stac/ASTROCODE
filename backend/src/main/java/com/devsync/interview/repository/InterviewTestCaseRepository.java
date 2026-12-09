package com.devsync.interview.repository;

import com.devsync.interview.model.InterviewTestCase;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface InterviewTestCaseRepository extends JpaRepository<InterviewTestCase, UUID> {
    List<InterviewTestCase> findAllBySessionIdOrderByOrderIndexAscCreatedAtAsc(UUID sessionId);
    void deleteAllBySessionId(UUID sessionId);
}
