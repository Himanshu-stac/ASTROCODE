package com.devsync.email.model;

public enum EmailType {
    VERIFICATION(1, true),
    PASSWORD_RESET(1, true),
    PASSWORD_CHANGED(3, false),
    SECURITY_ALERT(3, false),
    COLLABORATION_INVITATION(5, false),
    INVITATION_ACCEPTED(5, false),
    INVITATION_DECLINED(5, false),
    WELCOME(10, false);

    private final int priority;
    private final boolean sensitiveToken;

    EmailType(int priority, boolean sensitiveToken) {
        this.priority = priority;
        this.sensitiveToken = sensitiveToken;
    }

    public int getPriority() {
        return priority;
    }

    public boolean isSensitiveToken() {
        return sensitiveToken;
    }
}
