package com.devsync.ai.repository;

import com.devsync.ai.model.AIConversation;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface AIConversationRepository extends JpaRepository<AIConversation, UUID> {

    List<AIConversation> findTop25ByUserIdOrderByUpdatedAtDesc(UUID userId);

    List<AIConversation> findTop25ByUserIdAndProjectIdOrderByUpdatedAtDesc(UUID userId, UUID projectId);

    @Query("SELECT DISTINCT c FROM AIConversation c LEFT JOIN FETCH c.messages WHERE c.id = :id")
    Optional<AIConversation> findByIdWithMessages(@Param("id") UUID id);
}
