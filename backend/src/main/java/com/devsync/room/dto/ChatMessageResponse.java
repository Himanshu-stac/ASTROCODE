package com.devsync.room.dto;

import com.devsync.room.model.ChatMessage;
import com.devsync.room.model.ChatMessageType;
import java.time.Instant;
import java.util.UUID;

public record ChatMessageResponse(
    UUID id,
    UUID roomId,
    UUID senderId,
    String senderUsername,
    String senderName,
    ChatMessageType messageType,
    String content,
    Instant createdAt
) {
    public static ChatMessageResponse from(ChatMessage msg) {
        return new ChatMessageResponse(
            msg.getId(),
            msg.getRoom().getId(),
            msg.getSender() != null ? msg.getSender().getId() : null,
            msg.getSenderUsername(),
            msg.getSenderName(),
            msg.getMessageType(),
            msg.getContent(),
            msg.getCreatedAt()
        );
    }
}
