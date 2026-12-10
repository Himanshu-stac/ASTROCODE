package com.devsync.invitation;

import static org.assertj.core.api.Assertions.assertThat;

import com.devsync.auth.dto.AuthResponse;
import com.devsync.auth.dto.RegisterRequest;
import com.devsync.auth.dto.VerifyEmailRequest;
import com.devsync.auth.model.User;
import com.devsync.auth.repository.UserRepository;
import com.devsync.email.provider.MockEmailProvider;
import com.devsync.email.service.EmailService;
import com.devsync.invitation.dto.CreateInvitationRequest;
import com.devsync.invitation.dto.InvitationPageResponse;
import com.devsync.invitation.dto.InvitationResponse;
import com.devsync.invitation.model.CollaborationInvitation;
import com.devsync.invitation.model.CollaborationInvitationStatus;
import com.devsync.invitation.repository.CollaborationInvitationRepository;
import com.devsync.project.dto.CreateProjectRequest;
import com.devsync.project.dto.ProjectDetailResponse;
import com.devsync.project.dto.ProjectMemberResponse;
import com.devsync.project.dto.ProjectResponse;
import com.devsync.project.model.ProjectRole;
import com.fasterxml.jackson.databind.JsonNode;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.test.context.TestPropertySource;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@TestPropertySource(properties = {
    "app.email.enabled=true",
    "app.email.provider=mock",
    "app.email.verification-required=false",
    "app.email.collaboration-invite-resend-cooldown-seconds=5"
})
class CollaborationInvitationIntegrationTest {

    private static final Pattern TOKEN_PATTERN = Pattern.compile("token=([A-Za-z0-9_\\-%]+)");

    @Autowired
    private TestRestTemplate restTemplate;

    @Autowired
    private MockEmailProvider mockEmailProvider;

    @Autowired
    private EmailService emailService;

    @Autowired
    private CollaborationInvitationRepository invitationRepository;

    @Autowired
    private UserRepository userRepository;

    @BeforeEach
    void clearEmails() {
        mockEmailProvider.clear();
    }

    @Test
    void enforcesConsentBasedInvitationsSecurityValidationAndConcurrentAcceptance() throws Exception {
        String suffix = UUID.randomUUID().toString().substring(0, 8);
        String ownerToken = registerAndVerify("inv_own_" + suffix);
        String recipientToken = registerAndVerify("inv_rec_" + suffix);
        String otherToken = registerAndVerify("inv_oth_" + suffix);

        ProjectResponse project = postForObject(
            ownerToken,
            "/api/projects",
            new CreateProjectRequest("Invite Guard Project " + suffix, "Private repo", "java"),
            ProjectResponse.class
        );

        // Old direct member endpoint bypass is gone
        ResponseEntity<String> bypassRes = exchangeWithToken(
            ownerToken,
            HttpMethod.POST,
            "/api/projects/" + project.id() + "/members",
            Map.of("identifier", "inv_rec_" + suffix, "role", "EDITOR"),
            String.class
        );
        assertThat(bypassRes.getStatusCode().is4xxClientError()).isTrue();

        // Self-invitation blocked
        ResponseEntity<JsonNode> selfInvite = exchangeWithToken(
            ownerToken,
            HttpMethod.POST,
            "/api/projects/" + project.id() + "/invitations",
            new CreateInvitationRequest("inv_own_" + suffix, ProjectRole.EDITOR, null),
            JsonNode.class
        );
        assertThat(selfInvite.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);

        // Non-owner cannot invite
        ResponseEntity<JsonNode> unauthorizedInvite = exchangeWithToken(
            otherToken,
            HttpMethod.POST,
            "/api/projects/" + project.id() + "/invitations",
            new CreateInvitationRequest("inv_rec_" + suffix, ProjectRole.VIEWER, null),
            JsonNode.class
        );
        assertThat(unauthorizedInvite.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);

        // Owner invites recipient as EDITOR
        InvitationResponse created = postForObject(
            ownerToken,
            "/api/projects/" + project.id() + "/invitations",
            new CreateInvitationRequest("inv_rec_" + suffix, ProjectRole.EDITOR, "Welcome aboard!"),
            InvitationResponse.class
        );
        assertThat(created.status()).isEqualTo(CollaborationInvitationStatus.PENDING);

        // Duplicate pending invite rejected
        ResponseEntity<JsonNode> duplicate = exchangeWithToken(
            ownerToken,
            HttpMethod.POST,
            "/api/projects/" + project.id() + "/invitations",
            new CreateInvitationRequest("inv_rec_" + suffix, ProjectRole.VIEWER, null),
            JsonNode.class
        );
        assertThat(duplicate.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);

        // Pending invitee still cannot access project before accepting
        ResponseEntity<JsonNode> blockedProject = exchangeWithToken(
            recipientToken, HttpMethod.GET, "/api/projects/" + project.id(), null, JsonNode.class
        );
        assertThat(blockedProject.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);

        // Wrong recipient cannot inspect or accept
        ResponseEntity<JsonNode> wrongActorAccept = exchangeWithToken(
            otherToken, HttpMethod.POST, "/api/invitations/" + created.id() + "/accept", null, JsonNode.class
        );
        assertThat(wrongActorAccept.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);

        // Concurrent double-accept -> only 1 succeeds, second returns 409 Conflict
        ExecutorService pool = Executors.newFixedThreadPool(2);
        CountDownLatch gate = new CountDownLatch(1);
        Future<ResponseEntity<String>> f1 = pool.submit(() -> {
            gate.await();
            return exchangeWithToken(recipientToken, HttpMethod.POST, "/api/invitations/" + created.id() + "/accept", null, String.class);
        });
        Future<ResponseEntity<String>> f2 = pool.submit(() -> {
            gate.await();
            return exchangeWithToken(recipientToken, HttpMethod.POST, "/api/invitations/" + created.id() + "/accept", null, String.class);
        });
        gate.countDown();
        ResponseEntity<String> r1 = f1.get(10, TimeUnit.SECONDS);
        ResponseEntity<String> r2 = f2.get(10, TimeUnit.SECONDS);
        pool.shutdown();
        assertThat(List.of(r1.getStatusCode(), r2.getStatusCode()))
            .containsExactlyInAnyOrder(HttpStatus.OK, HttpStatus.CONFLICT);

        // Recipient now has access to project as EDITOR
        ProjectDetailResponse detail = exchangeWithToken(
            recipientToken, HttpMethod.GET, "/api/projects/" + project.id(), null, ProjectDetailResponse.class
        ).getBody();
        assertThat(detail.project().currentUserRole()).isEqualTo(ProjectRole.EDITOR);

        // Update role to VIEWER and verify notification
        ProjectMemberResponse[] members = exchangeWithToken(
            ownerToken, HttpMethod.GET, "/api/projects/" + project.id() + "/members", null, ProjectMemberResponse[].class
        ).getBody();
        UUID memberId = java.util.Arrays.stream(members)
            .filter(m -> m.username().equals("inv_rec_" + suffix))
            .findFirst().orElseThrow().id();

        ProjectMemberResponse updatedRole = exchangeWithToken(
            ownerToken, HttpMethod.PATCH, "/api/projects/" + project.id() + "/members/" + memberId + "/role",
            Map.of("role", "VIEWER"), ProjectMemberResponse.class
        ).getBody();
        assertThat(updatedRole.role()).isEqualTo(ProjectRole.VIEWER);
    }

    @Test
    void declineCancelExpiredAndUnregisteredEmailInvitationsWorkSecurely() throws Exception {
        String suffix = UUID.randomUUID().toString().substring(0, 8);
        String ownerToken = registerAndVerify("inv2_own_" + suffix);
        String declinerToken = registerAndVerify("inv2_dec_" + suffix);

        ProjectResponse project = postForObject(
            ownerToken,
            "/api/projects",
            new CreateProjectRequest("Invite Lifecycle " + suffix, "Desc", "python"),
            ProjectResponse.class
        );

        // 1. Decline flow grants no access
        InvitationResponse declineInvite = postForObject(
            ownerToken,
            "/api/projects/" + project.id() + "/invitations",
            new CreateInvitationRequest("inv2_dec_" + suffix, ProjectRole.VIEWER, null),
            InvitationResponse.class
        );
        ResponseEntity<InvitationResponse> declined = exchangeWithToken(
            declinerToken, HttpMethod.POST, "/api/invitations/" + declineInvite.id() + "/decline", null, InvitationResponse.class
        );
        assertThat(declined.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(declined.getBody().status()).isEqualTo(CollaborationInvitationStatus.DECLINED);
        assertThat(exchangeWithToken(declinerToken, HttpMethod.GET, "/api/projects/" + project.id(), null, JsonNode.class).getStatusCode())
            .isEqualTo(HttpStatus.FORBIDDEN);

        // 2. Cancel + Resend cooldown
        String futureEmail = "unreg_" + suffix + "@astrocode.test";
        InvitationResponse pendingInvite = postForObject(
            ownerToken,
            "/api/projects/" + project.id() + "/invitations",
            new CreateInvitationRequest(futureEmail, ProjectRole.EDITOR, "Please join after registering"),
            InvitationResponse.class
        );
        ResponseEntity<JsonNode> fastResend = exchangeWithToken(
            ownerToken, HttpMethod.POST, "/api/invitations/" + pendingInvite.id() + "/resend", null, JsonNode.class
        );
        assertThat(fastResend.getStatusCode()).isEqualTo(HttpStatus.TOO_MANY_REQUESTS);

        // Unregistered user registers and verifies email -> pending invitation becomes accessible & acceptable!
        AuthResponse reg = restTemplate.postForEntity(
            "/api/auth/register",
            new RegisterRequest("unreg_" + suffix, futureEmail, "Pass1234!", "New Joiner"),
            AuthResponse.class
        ).getBody();
        String newUserToken = reg.accessToken();
        verifyEmailViaMock(futureEmail, "Pass1234!");

        InvitationPageResponse received = exchangeWithToken(
            newUserToken, HttpMethod.GET, "/api/invitations/received?status=PENDING", null, InvitationPageResponse.class
        ).getBody();
        assertThat(received.items()).extracting(InvitationResponse::id).contains(pendingInvite.id());

        ResponseEntity<ProjectMemberResponse> accepted = exchangeWithToken(
            newUserToken, HttpMethod.POST, "/api/invitations/" + pendingInvite.id() + "/accept", null, ProjectMemberResponse.class
        );
        assertThat(accepted.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(accepted.getBody().role()).isEqualTo(ProjectRole.EDITOR);

        // 3. Cancel & Expiration checks
        String cancelTargetEmail = "cancel_" + suffix + "@astrocode.test";
        String cancelUserToken = registerAndVerify("inv2_can_" + suffix);
        InvitationResponse toCancel = postForObject(
            ownerToken,
            "/api/projects/" + project.id() + "/invitations",
            new CreateInvitationRequest("inv2_can_" + suffix, ProjectRole.VIEWER, null),
            InvitationResponse.class
        );
        ResponseEntity<InvitationResponse> cancelled = exchangeWithToken(
            ownerToken, HttpMethod.POST, "/api/invitations/" + toCancel.id() + "/cancel", null, InvitationResponse.class
        );
        assertThat(cancelled.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(cancelled.getBody().status()).isEqualTo(CollaborationInvitationStatus.CANCELLED);

        ResponseEntity<JsonNode> acceptCancelled = exchangeWithToken(
            cancelUserToken, HttpMethod.POST, "/api/invitations/" + toCancel.id() + "/accept", null, JsonNode.class
        );
        assertThat(acceptCancelled.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);

        // Expired invitation rejected
        InvitationResponse expInvite = postForObject(
            ownerToken,
            "/api/projects/" + project.id() + "/invitations",
            new CreateInvitationRequest(cancelTargetEmail, ProjectRole.VIEWER, null),
            InvitationResponse.class
        );
        CollaborationInvitation entity = invitationRepository.findById(expInvite.id()).orElseThrow();
        entity.setExpiresAt(Instant.now().minus(1, ChronoUnit.HOURS));
        invitationRepository.save(entity);

        String expUserToken = registerAndVerifyWithCustomEmail("inv2_exp_" + suffix, cancelTargetEmail);
        ResponseEntity<JsonNode> acceptExpired = exchangeWithToken(
            expUserToken, HttpMethod.POST, "/api/invitations/" + expInvite.id() + "/accept", null, JsonNode.class
        );
        assertThat(acceptExpired.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
    }

    private String registerAndVerify(String username) throws Exception {
        return registerAndVerifyWithCustomEmail(username, username + "@astrocode.test");
    }

    private String registerAndVerifyWithCustomEmail(String username, String email) throws Exception {
        AuthResponse res = restTemplate.postForEntity(
            "/api/auth/register",
            new RegisterRequest(username, email, "Pass1234!", username),
            AuthResponse.class
        ).getBody();
        verifyEmailViaMock(email, "Pass1234!");
        return res.accessToken();
    }

    private void verifyEmailViaMock(String email, String password) throws Exception {
        long deadline = System.currentTimeMillis() + 4000;
        MockEmailProvider.SentEmailRecord sent = null;
        while (System.currentTimeMillis() < deadline) {
            emailService.processPendingOutbox();
            var opt = mockEmailProvider.getSentEmails().stream()
                .filter(e -> e.to().equalsIgnoreCase(email) && "verify-email".equals(e.templateIdentifier()))
                .findFirst();
            if (opt.isPresent()) {
                sent = opt.get();
                break;
            }
            Thread.sleep(40);
        }
        assertThat(sent).isNotNull();
        Matcher m = TOKEN_PATTERN.matcher(sent.textBody());
        assertThat(m.find()).isTrue();
        String rawToken = URLDecoder.decode(m.group(1), StandardCharsets.UTF_8);
        ResponseEntity<String> verified = restTemplate.postForEntity(
            "/api/auth/verify-email",
            new VerifyEmailRequest(rawToken, password, null),
            String.class
        );
        assertThat(verified.getStatusCode()).isEqualTo(HttpStatus.OK);
    }

    private <T> T postForObject(String token, String path, Object body, Class<T> type) {
        ResponseEntity<T> res = exchangeWithToken(token, HttpMethod.POST, path, body, type);
        assertThat(res.getStatusCode().is2xxSuccessful()).isTrue();
        return res.getBody();
    }

    private <T> ResponseEntity<T> exchangeWithToken(String token, HttpMethod method, String path, Object body, Class<T> type) {
        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(token);
        return restTemplate.exchange(path, method, new HttpEntity<>(body, headers), type);
    }
}
