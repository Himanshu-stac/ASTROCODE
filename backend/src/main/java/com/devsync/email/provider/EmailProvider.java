package com.devsync.email.provider;

import com.devsync.email.dto.EmailProviderResult;
import com.devsync.email.dto.EmailSendCommand;

public interface EmailProvider {

    String getName();

    boolean isConfigured();

    EmailProviderResult send(EmailSendCommand command);
}
