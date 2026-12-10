package com.devsync.common.exception;

public class EmailVerificationRequiredException extends RuntimeException {

    private final String maskedEmail;

    public EmailVerificationRequiredException(String message, String maskedEmail) {
        super(message);
        this.maskedEmail = maskedEmail;
    }

    public String getMaskedEmail() {
        return maskedEmail;
    }
}
