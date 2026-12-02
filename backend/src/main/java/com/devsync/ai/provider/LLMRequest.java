package com.devsync.ai.provider;

import com.devsync.ai.model.AIActionType;
import java.util.List;

public record LLMRequest(
    AIActionType actionType,
    String prompt,
    String language,
    String fileName,
    String selectedCode,
    String fileContext,
    String compilationError,
    List<ConversationTurn> history
) {
    public record ConversationTurn(String role, String content) {}
}
