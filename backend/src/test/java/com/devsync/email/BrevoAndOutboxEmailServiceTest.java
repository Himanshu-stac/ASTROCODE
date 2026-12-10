package com.devsync.email;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.devsync.common.config.AppProperties;
import com.devsync.email.dto.EmailProviderResult;
import com.devsync.email.dto.EmailSendCommand;
import com.devsync.email.model.EmailDeliveryStatus;
import com.devsync.email.model.EmailOutbox;
import com.devsync.email.model.EmailType;
import com.devsync.email.provider.BrevoEmailProvider;
import com.devsync.email.provider.EmailProvider;
import com.devsync.email.provider.MockEmailProvider;
import com.devsync.email.repository.EmailOutboxRepository;
import com.devsync.email.security.EmailPayloadCryptoService;
import com.devsync.email.service.OutboxEmailService;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.Test;
import org.springframework.data.domain.Pageable;

class BrevoAndOutboxEmailServiceTest {

    @Test
    void brevoProviderHandlesSuccessAuthError429RetryAfter503AndTimeout() throws Exception {
        AtomicInteger statusCode = new AtomicInteger(201);
        AtomicReference<String> responseBody = new AtomicReference<>("{\"messageId\":\"<brevo-msg-1>\"}");
        AtomicReference<String> retryAfterHeader = new AtomicReference<>(null);
        AtomicReference<String> capturedApiKeyHeader = new AtomicReference<>(null);
        AtomicInteger delayMs = new AtomicInteger(0);

        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/v3/smtp/email", exchange -> {
            capturedApiKeyHeader.set(exchange.getRequestHeaders().getFirst("api-key"));
            if (delayMs.get() > 0) {
                try {
                    Thread.sleep(delayMs.get());
                } catch (InterruptedException ignored) {
                    Thread.currentThread().interrupt();
                }
            }
            if (retryAfterHeader.get() != null) {
                exchange.getResponseHeaders().add("Retry-After", retryAfterHeader.get());
            }
            byte[] bytes = responseBody.get().getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(statusCode.get(), bytes.length);
            try (OutputStream os = exchange.getResponseBody()) {
                os.write(bytes);
            }
        });
        server.start();

        try {
            AppProperties props = new AppProperties();
            props.getEmail().setEnabled(true);
            props.getEmail().setProvider("brevo");
            props.getEmail().setBrevoApiKey("xkeysib-test-secret-key-12345");
            props.getEmail().setBrevoApiUrl("http://127.0.0.1:" + server.getAddress().getPort());
            props.getEmail().setFromAddress("noreply@astrocode.test");
            props.getEmail().setFromName("ASTROCODE");
            props.getEmail().setConnectTimeoutMs(500);
            props.getEmail().setRequestTimeoutMs(300);

            BrevoEmailProvider provider = new BrevoEmailProvider(props, new ObjectMapper());
            EmailSendCommand cmd = new EmailSendCommand(
                "dev@astrocode.test",
                EmailType.VERIFICATION,
                "verify-email",
                "Verify your email",
                "<p>Verify</p>",
                "Verify",
                null
            );

            // 1. Success
            EmailProviderResult ok = provider.send(cmd);
            assertThat(ok.accepted()).isTrue();
            assertThat(ok.providerMessageId()).isEqualTo("<brevo-msg-1>");
            assertThat(capturedApiKeyHeader.get()).isEqualTo("xkeysib-test-secret-key-12345");

            // 2. Permanent 401 auth failure -> not retryable, API key never echoed in error
            statusCode.set(401);
            responseBody.set("{\"message\":\"Key not found\"}");
            EmailProviderResult unauthorized = provider.send(cmd);
            assertThat(unauthorized.accepted()).isFalse();
            assertThat(unauthorized.retryable()).isFalse();
            assertThat(unauthorized.httpStatus()).isEqualTo(401);
            assertThat(unauthorized.sanitizedError()).doesNotContain("xkeysib-test-secret-key");

            // 3. HTTP 429 with Retry-After -> retryable and respects delay
            statusCode.set(429);
            retryAfterHeader.set("45");
            responseBody.set("{\"message\":\"Rate limited\"}");
            EmailProviderResult rateLimited = provider.send(cmd);
            assertThat(rateLimited.accepted()).isFalse();
            assertThat(rateLimited.retryable()).isTrue();
            assertThat(rateLimited.retryAfterSeconds()).isEqualTo(45);

            // 4. HTTP 503 transient failure -> retryable
            retryAfterHeader.set(null);
            statusCode.set(503);
            responseBody.set("{\"message\":\"Service unavailable\"}");
            EmailProviderResult unavailable = provider.send(cmd);
            assertThat(unavailable.accepted()).isFalse();
            assertThat(unavailable.retryable()).isTrue();
            assertThat(unavailable.httpStatus()).isEqualTo(503);

            // 5. Timeout -> retryable controlled error without exception crash
            delayMs.set(2500);
            EmailProviderResult timedOut = provider.send(cmd);
            assertThat(timedOut.accepted()).isFalse();
            assertThat(timedOut.retryable()).isTrue();
            assertThat(timedOut.sanitizedError()).containsIgnoringCase("timed out");
        } finally {
            server.stop(0);
        }
    }

    @Test
    void outboxEncryptsSensitivePayloadRedactsAfterSendAndRespectsRetries() throws Exception {
        AppProperties props = new AppProperties();
        props.getEmail().setEnabled(true);
        props.getEmail().setProvider("mock");
        props.getEmail().setOutboxEncryptionKey("0123456789abcdef0123456789abcdef");
        props.getEmail().setMaxRetries(2);
        props.getEmail().setDailyLimit(25);
        props.getJwt().setSecret("fallback-jwt-secret-key-for-tests-1234567890");

        EmailPayloadCryptoService cryptoService = new EmailPayloadCryptoService(props);
        String rawSecretToken = "SECRET_VERIFY_TOKEN_XYZ987";
        String encrypted = cryptoService.encrypt(
            "{\"subject\":\"Verify\",\"htmlBody\":\"" + rawSecretToken + "\",\"textBody\":\"Verify\"}"
        );
        assertThat(encrypted).doesNotContain(rawSecretToken);
        assertThat(cryptoService.decrypt(encrypted)).contains(rawSecretToken);

        EmailOutboxRepository repo = mock(EmailOutboxRepository.class);
        when(repo.save(any(EmailOutbox.class))).thenAnswer(inv -> inv.getArgument(0));
        when(repo.countSentSince(any())).thenReturn(0L);
        when(repo.claimForProcessing(any(), any())).thenReturn(1);

        EmailProvider flakyProvider = mock(EmailProvider.class);
        when(flakyProvider.getName()).thenReturn("mock");
        when(flakyProvider.isConfigured()).thenReturn(true);
        when(flakyProvider.send(any()))
            .thenReturn(EmailProviderResult.retryableFailure(503, 10, "Upstream 503"))
            .thenReturn(EmailProviderResult.accepted("msg-retry-ok", 201));

        AtomicReference<OutboxEmailService> selfHolder = new AtomicReference<>();
        OutboxEmailService helper = new OutboxEmailService(
            props, repo, cryptoService, new ObjectMapper(), List.of(flakyProvider), null
        );
        selfHolder.set(helper);
        OutboxEmailService service = new OutboxEmailService(
            props, repo, cryptoService, new ObjectMapper(), List.of(flakyProvider), helper
        );

        UUID rowId = UUID.randomUUID();
        EmailOutbox row = new EmailOutbox(
            "alice@astrocode.test",
            EmailType.VERIFICATION,
            "verify-email",
            1,
            encrypted,
            null
        );
        when(repo.findReadyForDispatch(any(), any(), any(Pageable.class))).thenReturn(List.of(row), List.of(row));
        when(repo.findById(any())).thenReturn(Optional.of(row));

        // Attempt 1 -> 503 transient failure -> transitions to RETRYING
        boolean sent1 = service.processOutboxEntry(rowId);
        assertThat(sent1).isFalse();
        assertThat(row.getDeliveryStatus()).isEqualTo(EmailDeliveryStatus.RETRYING);
        assertThat(row.getAttemptCount()).isEqualTo(1);
        assertThat(row.getNextRetryAt()).isAfter(Instant.now().minusSeconds(1));

        // Attempt 2 -> succeeds -> SENT and encrypted payload redacted
        boolean sent2 = service.processOutboxEntry(rowId);
        assertThat(sent2).isTrue();
        assertThat(row.getDeliveryStatus()).isEqualTo(EmailDeliveryStatus.SENT);
        assertThat(row.getProviderMessageId()).isEqualTo("msg-retry-ok");
        assertThat(row.getEncryptedPayload()).isNull();
    }

    @Test
    void mockProviderClearsAndCapturesUrlsSafely() {
        MockEmailProvider mockProvider = new MockEmailProvider();
        assertThat(mockProvider.isConfigured()).isTrue();
        EmailProviderResult res = mockProvider.send(new EmailSendCommand(
            "bob@astrocode.test",
            EmailType.PASSWORD_RESET,
            "password-reset",
            "Reset your ASTROCODE password",
            "<a href=\"http://localhost:5173/reset-password?token=abc\">Reset</a>",
            "http://localhost:5173/reset-password?token=abc",
            null
        ));
        assertThat(res.accepted()).isTrue();
        assertThat(mockProvider.getSentEmails())
            .anyMatch(e -> "bob@astrocode.test".equals(e.to())
                && "http://localhost:5173/reset-password?token=abc".equals(e.primaryUrl()));
        mockProvider.clear();
        assertThat(mockProvider.getSentEmails()).isEmpty();
    }
}
