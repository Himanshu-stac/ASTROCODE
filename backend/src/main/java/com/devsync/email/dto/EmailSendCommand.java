package com.devsync.email.dto;

import com.devsync.email.model.EmailType;

public record EmailSendCommand(
    String recipientEmail,
    EmailType emailType,
    String templateIdentifier,
    String subject,
    String htmlBody,
    String textBody,
    String dedupeKey
) {
    public int priority() {
        return emailType.getPriority();
    }

    public boolean containsSensitiveToken() {
        return emailType.isSensitiveToken();
    }
}
