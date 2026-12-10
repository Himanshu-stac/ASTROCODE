package com.devsync.email.model;

public enum EmailDeliveryStatus {
    QUEUED,
    PROCESSING,
    SENT,
    RETRYING,
    FAILED
}
