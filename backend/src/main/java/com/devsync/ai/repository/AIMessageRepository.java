package com.devsync.ai.repository;

import com.devsync.ai.model.AIMessage;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface AIMessageRepository extends JpaRepository<AIMessage, UUID> {

    List<AIMessage> findByConversationIdOrderByCreatedAtAsc(UUID conversationId);
}
