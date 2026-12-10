package com.devsync.email.provider;

import com.devsync.email.dto.EmailProviderResult;
import com.devsync.email.dto.EmailSendCommand;
import com.devsync.email.model.EmailType;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.atomic.AtomicReference;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.springframework.stereotype.Component;

@Component
public class MockEmailProvider implements EmailProvider {

    private static final Pattern LINK_PATTERN = Pattern.compile("(https?://[^\\s\"'<>]+)");

    public record SentEmailRecord(
        String id,
        String to,
        EmailType emailType,
        String templateIdentifier,
        String subject,
        String htmlBody,
        String textBody,
        String primaryUrl,
        Instant acceptedAt
    ) {}

    private record SimulatedFailure(int httpStatus, Integer retryAfterSeconds, boolean permanent, String error) {}

    private final CopyOnWriteArrayList<SentEmailRecord> sentEmails = new CopyOnWriteArrayList<>();
    private final AtomicReference<SimulatedFailure> nextFailure = new AtomicReference<>();

    @Override
    public String getName() {
        return "mock";
    }

    @Override
    public boolean isConfigured() {
        return true;
    }

    @Override
    public EmailProviderResult send(EmailSendCommand command) {
        SimulatedFailure failure = nextFailure.getAndSet(null);
        if (failure != null) {
            if (failure.permanent()) {
                return EmailProviderResult.permanentFailure(failure.httpStatus(), failure.error());
            }
            return EmailProviderResult.retryableFailure(failure.httpStatus(), failure.retryAfterSeconds(), failure.error());
        }

        String msgId = "mock-" + UUID.randomUUID();
        String primaryUrl = extractFirstUrl(command.textBody());
        sentEmails.add(new SentEmailRecord(
            msgId,
            command.recipientEmail(),
            command.emailType(),
            command.templateIdentifier(),
            command.subject(),
            command.htmlBody(),
            command.textBody(),
            primaryUrl,
            Instant.now()
        ));
        return EmailProviderResult.accepted(msgId, 201);
    }

    public void simulateNextRetryableError(int httpStatus, Integer retryAfterSeconds, String error) {
        nextFailure.set(new SimulatedFailure(httpStatus, retryAfterSeconds, false, error));
    }

    public void simulateNextPermanentError(int httpStatus, String error) {
        nextFailure.set(new SimulatedFailure(httpStatus, null, true, error));
    }

    public List<SentEmailRecord> getSentEmails() {
        return List.copyOf(sentEmails);
    }

    public List<SentEmailRecord> getSentEmailsFor(String recipientEmail) {
        if (recipientEmail == null) return List.of();
        return sentEmails.stream()
            .filter(e -> e.to().equalsIgnoreCase(recipientEmail.trim()))
            .toList();
    }

    public void clear() {
        nextFailure.set(null);
        sentEmails.clear();
    }

    private static String extractFirstUrl(String text) {
        if (text == null) return null;
        Matcher matcher = LINK_PATTERN.matcher(text);
        return matcher.find() ? matcher.group(1) : null;
    }
}
