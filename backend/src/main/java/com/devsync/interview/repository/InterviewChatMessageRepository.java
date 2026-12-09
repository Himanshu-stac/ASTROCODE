package com.devsync.interview.repository;

import com.devsync.interview.model.InterviewChatMessage;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

public interface InterviewChatMessageRepository extends JpaRepository<InterviewChatMessage, UUID> {
    @Query("SELECT m FROM InterviewChatMessage m JOIN FETCH m.sender WHERE m.session.id = :sessionId ORDER BY m.createdAt ASC")
    List<InterviewChatMessage> findAllBySessionIdWithSender(UUID sessionId);
}
