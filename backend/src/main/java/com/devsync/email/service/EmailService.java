package com.devsync.email.service;

import com.devsync.email.dto.EmailSendCommand;
import java.util.UUID;

public interface EmailService {

    boolean isDeliveryOperational();

    boolean isVerificationEnforced();

    UUID queueEmail(EmailSendCommand command);

    int processPendingOutbox();
}
