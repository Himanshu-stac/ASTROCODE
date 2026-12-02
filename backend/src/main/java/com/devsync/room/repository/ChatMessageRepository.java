package com.devsync.room.repository;

import com.devsync.room.model.ChatMessage;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ChatMessageRepository extends JpaRepository<ChatMessage, UUID> {

    List<ChatMessage> findTop100ByRoomIdOrderByCreatedAtAsc(UUID roomId);
}
