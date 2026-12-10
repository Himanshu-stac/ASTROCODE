package com.devsync.email.controller;

import com.devsync.email.provider.MockEmailProvider;
import com.devsync.email.provider.MockEmailProvider.SentEmailRecord;
import java.util.List;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Profile;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * Controlled development/testing endpoint active ONLY outside production and ONLY when
 * {@code app.email.provider=mock}. Allows Playwright E2E scenarios to inspect verification and
 * password reset emails without database tampering or live external SMTP quotas.
 */
@RestController
@RequestMapping("/api/dev/mock-emails")
@Profile("!prod")
@ConditionalOnProperty(prefix = "app.email", name = "provider", havingValue = "mock")
public class MockEmailDebugController {

    private final MockEmailProvider mockEmailProvider;

    public MockEmailDebugController(MockEmailProvider mockEmailProvider) {
        this.mockEmailProvider = mockEmailProvider;
    }

    @GetMapping
    public ResponseEntity<List<SentEmailRecord>> listEmails(@RequestParam(required = false) String recipient) {
        if (recipient != null && !recipient.isBlank()) {
            return ResponseEntity.ok(mockEmailProvider.getSentEmailsFor(recipient));
        }
        return ResponseEntity.ok(mockEmailProvider.getSentEmails());
    }

    @DeleteMapping
    public ResponseEntity<Void> clearEmails() {
        mockEmailProvider.clear();
        return ResponseEntity.noContent().build();
    }
}
