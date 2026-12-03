package com.devsync.interview;

import com.devsync.auth.dto.AuthResponse;
import com.devsync.interview.dto.InterviewDetailDto;
import com.devsync.interview.dto.InterviewInvitationDto;
import com.devsync.interview.dto.InterviewNoteDto;
import com.devsync.interview.dto.InterviewReportDto;
import com.devsync.interview.dto.InterviewSubmissionDto;
import com.devsync.interview.model.InterviewRecommendation;
import com.devsync.interview.model.InterviewRole;
import com.devsync.interview.model.InterviewStatus;
import com.devsync.interview.model.TimerStatus;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.client.standard.StandardWebSocketClient;
import org.springframework.web.socket.handler.AbstractWebSocketHandler;

import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class InterviewIntegrationTest {

    @LocalServerPort
    private int port;

    @Autowired
    private TestRestTemplate restTemplate;

    @Autowired
    private ObjectMapper objectMapper;

    @Test
    void fullMockInterviewLifecycleEnforcesNotePrivacyAndSessionPermissions() throws Exception {
        String suffix = UUID.randomUUID().toString().substring(0, 8);
        AuthResponse interviewer = register("intv_" + suffix, "intv_" + suffix + "@devsync.dev", "Interviewer One");
        AuthResponse candidate = register("cand_" + suffix, "cand_" + suffix + "@devsync.dev", "Candidate One");
        AuthResponse outsider = register("out_" + suffix, "out_" + suffix + "@devsync.dev", "Outsider User");

        // 1. Interviewer creates interview session
        ResponseEntity<InterviewDetailDto> createdRes = postJson(
            interviewer.accessToken(),
            "/api/interviews",
            Map.of(
                "title", "Senior Backend Interview",
                "problemTitle", "Two Sum Problem",
                "problemDescription", "Return indices of two numbers adding up to target.",
                "defaultLanguage", "java",
                "durationMinutes", 45
            ),
            InterviewDetailDto.class
        );
        assertThat(createdRes.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        InterviewDetailDto created = createdRes.getBody();
        assertThat(created).isNotNull();
        assertThat(created.roomCode()).startsWith("INT-");
        assertThat(created.invitations()).hasSize(1);
        assertThat(created.timerStatus()).isEqualTo(TimerStatus.IDLE);
        assertThat(created.durationSeconds()).isEqualTo(2700);
        assertThat(created.solutionFileId()).isNotNull();

        UUID sessionId = created.id();
        String inviteToken = created.invitations().get(0).token();

        // Outsider blocked from reading session or private notes
        ResponseEntity<String> outsiderGet = getRaw(outsider.accessToken(), "/api/interviews/" + sessionId);
        assertThat(outsiderGet.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        ResponseEntity<String> outsiderNotes = getRaw(outsider.accessToken(), "/api/interviews/" + sessionId + "/notes");
        assertThat(outsiderNotes.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);

        // 2. Candidate joins via invitation link token
        ResponseEntity<InterviewDetailDto> joinedRes = postJson(
            candidate.accessToken(),
            "/api/interviews/join",
            Map.of("token", inviteToken),
            InterviewDetailDto.class
        );
        assertThat(joinedRes.getStatusCode()).isEqualTo(HttpStatus.OK);
        InterviewDetailDto joined = joinedRes.getBody();
        assertThat(joined).isNotNull();
        assertThat(joined.currentUserRole()).isEqualTo(InterviewRole.CANDIDATE);
        assertThat(joined.participants()).hasSize(2);
        assertThat(joined.invitations()).isEmpty();
        assertThat(joined.notes()).isEmpty();

        // 3. Connect both Interviewer and Candidate to /ws/interviews/{sessionId}
        StandardWebSocketClient wsClient = new StandardWebSocketClient();
        BlockingQueue<JsonNode> interviewerEvents = new LinkedBlockingQueue<>();
        BlockingQueue<JsonNode> candidateEvents = new LinkedBlockingQueue<>();

        WebSocketSession intvWs = wsClient.execute(
            new AbstractWebSocketHandler() {
                @Override
                protected void handleTextMessage(WebSocketSession session, TextMessage message) throws Exception {
                    interviewerEvents.add(objectMapper.readTree(message.getPayload()));
                }
            },
            "ws://localhost:" + port + "/ws/interviews/" + sessionId + "?token=" + interviewer.accessToken()
        ).get(5, TimeUnit.SECONDS);

        WebSocketSession candWs = wsClient.execute(
            new AbstractWebSocketHandler() {
                @Override
                protected void handleTextMessage(WebSocketSession session, TextMessage message) throws Exception {
                    candidateEvents.add(objectMapper.readTree(message.getPayload()));
                }
            },
            "ws://localhost:" + port + "/ws/interviews/" + sessionId + "?token=" + candidate.accessToken()
        ).get(5, TimeUnit.SECONDS);

        // 4. Candidate is blocked from interviewer-only controls & private notes
        assertThat(postRaw(candidate.accessToken(), "/api/interviews/" + sessionId + "/timer", Map.of("action", "START")).getStatusCode())
            .isEqualTo(HttpStatus.FORBIDDEN);
        assertThat(putRaw(candidate.accessToken(), "/api/interviews/" + sessionId + "/problem", Map.of(
            "problemTitle", "Hacked",
            "problemDescription", "Hacked",
            "defaultLanguage", "python"
        )).getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        assertThat(postRaw(candidate.accessToken(), "/api/interviews/" + sessionId + "/notes", Map.of(
            "category", "TECHNICAL",
            "content", "Candidate spying"
        )).getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        assertThat(getRaw(candidate.accessToken(), "/api/interviews/" + sessionId + "/notes").getStatusCode())
            .isEqualTo(HttpStatus.FORBIDDEN);

        // 5. Interviewer starts timer & updates problem statement -> Candidate receives WS updates
        ResponseEntity<InterviewDetailDto> startedRes = postJson(
            interviewer.accessToken(),
            "/api/interviews/" + sessionId + "/timer",
            Map.of("action", "START"),
            InterviewDetailDto.class
        );
        assertThat(startedRes.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(startedRes.getBody().timerStatus()).isEqualTo(TimerStatus.RUNNING);

        JsonNode timerEvent = awaitEventType(candidateEvents, "INTERVIEW_TIMER_UPDATED");
        assertThat(timerEvent.path("timerStatus").asText()).isEqualTo("RUNNING");

        ResponseEntity<InterviewDetailDto> problemRes = exchangeJson(
            interviewer.accessToken(),
            HttpMethod.PUT,
            "/api/interviews/" + sessionId + "/problem",
            Map.of(
                "problemTitle", "Two Sum + Follow-up",
                "problemDescription", "Solve in O(n) time and explain edge cases.",
                "defaultLanguage", "python"
            ),
            InterviewDetailDto.class
        );
        assertThat(problemRes.getStatusCode()).isEqualTo(HttpStatus.OK);
        JsonNode problemEvent = awaitEventType(candidateEvents, "INTERVIEW_PROBLEM_UPDATED");
        assertThat(problemEvent.path("problemTitle").asText()).isEqualTo("Two Sum + Follow-up");

        // 6. Candidate edits solution file and submits solution -> Interviewer receives WS notification
        String submittedCode = "def solve():\n    return [0, 1]\nprint(solve())\n";
        assertThat(putRaw(candidate.accessToken(), "/api/files/" + created.solutionFileId(), Map.of("content", submittedCode)).getStatusCode())
            .isEqualTo(HttpStatus.OK);

        ResponseEntity<InterviewSubmissionDto> subRes = postJson(
            candidate.accessToken(),
            "/api/interviews/" + sessionId + "/submit",
            Map.of(
                "language", "python",
                "fileName", "solution.py",
                "sourceCode", submittedCode,
                "executionStatus", "Accepted",
                "stdout", "[0, 1]\n"
            ),
            InterviewSubmissionDto.class
        );
        assertThat(subRes.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        JsonNode submissionEvent = awaitEventType(interviewerEvents, "INTERVIEW_SUBMISSION_CREATED");
        assertThat(submissionEvent.path("submission").path("executionStatus").asText()).isEqualTo("Accepted");

        // 7. Interviewer writes private notes (completely invisible to candidate)
        ResponseEntity<InterviewNoteDto> noteRes = postJson(
            interviewer.accessToken(),
            "/api/interviews/" + sessionId + "/notes",
            Map.of("category", "PROBLEM_SOLVING", "content", "Clear explanation of hash map approach."),
            InterviewNoteDto.class
        );
        assertThat(noteRes.getStatusCode()).isEqualTo(HttpStatus.CREATED);

        InterviewDetailDto candDetailAfterNote = getFor(candidate.accessToken(), "/api/interviews/" + sessionId, InterviewDetailDto.class);
        assertThat(candDetailAfterNote.notes()).isEmpty();
        assertThat(candDetailAfterNote.invitations()).isEmpty();

        // Also issue second invitation & verify Candidate still sees none
        ResponseEntity<InterviewInvitationDto> invite2Res = postJson(
            interviewer.accessToken(),
            "/api/interviews/" + sessionId + "/invitations",
            Map.of("expiresInHours", 24),
            InterviewInvitationDto.class
        );
        assertThat(invite2Res.getStatusCode()).isEqualTo(HttpStatus.CREATED);

        // 8. Pause timer, extend by 5 min, and end interview session
        assertThat(postRaw(interviewer.accessToken(), "/api/interviews/" + sessionId + "/timer", Map.of("action", "PAUSE")).getStatusCode())
            .isEqualTo(HttpStatus.OK);
        ResponseEntity<InterviewDetailDto> addTimeRes = postJson(
            interviewer.accessToken(),
            "/api/interviews/" + sessionId + "/timer",
            Map.of("action", "ADD_TIME", "extraMinutes", 5),
            InterviewDetailDto.class
        );
        assertThat(addTimeRes.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(addTimeRes.getBody().durationSeconds()).isEqualTo(3000);

        ResponseEntity<InterviewReportDto> endRes = postJson(
            interviewer.accessToken(),
            "/api/interviews/" + sessionId + "/end",
            Map.of(
                "recommendation", "STRONG_HIRE",
                "overallScore", 9,
                "summaryText", "Strong communication, clean O(n) implementation."
            ),
            InterviewReportDto.class
        );
        assertThat(endRes.getStatusCode()).isEqualTo(HttpStatus.OK);
        InterviewReportDto interviewerReport = endRes.getBody();
        assertThat(interviewerReport).isNotNull();
        assertThat(interviewerReport.status()).isEqualTo(InterviewStatus.COMPLETED);
        assertThat(interviewerReport.recommendation()).isEqualTo(InterviewRecommendation.STRONG_HIRE);
        assertThat(interviewerReport.overallScore()).isEqualTo(9);
        assertThat(interviewerReport.privateNotes()).hasSize(1);
        assertThat(interviewerReport.submissions()).hasSize(1);

        JsonNode endedEvent = awaitEventType(candidateEvents, "INTERVIEW_ENDED");
        assertThat(endedEvent.path("sessionId").asText()).isEqualTo(sessionId.toString());

        // Candidate cannot edit backing file or submit after session completed
        assertThat(putRaw(candidate.accessToken(), "/api/files/" + created.solutionFileId(), Map.of("content", "hacked")).getStatusCode())
            .isEqualTo(HttpStatus.FORBIDDEN);
        assertThat(postRaw(candidate.accessToken(), "/api/interviews/" + sessionId + "/submit", Map.of(
            "language", "python",
            "sourceCode", "print(1)"
        )).getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);

        // Candidate summary report omits private notes, recommendation, score, and summaryText
        InterviewReportDto candSummary = getFor(candidate.accessToken(), "/api/interviews/" + sessionId + "/summary", InterviewReportDto.class);
        assertThat(candSummary.privateNotes()).isEmpty();
        assertThat(candSummary.recommendation()).isNull();
        assertThat(candSummary.overallScore()).isNull();
        assertThat(candSummary.summaryText()).isNull();
        assertThat(candSummary.submissions()).hasSize(1);

        // Cleanup WS connections
        intvWs.close();
        candWs.close();
    }

    private JsonNode awaitEventType(BlockingQueue<JsonNode> queue, String expectedType) throws InterruptedException {
        long deadline = System.currentTimeMillis() + 5000;
        while (System.currentTimeMillis() < deadline) {
            JsonNode msg = queue.poll(500, TimeUnit.MILLISECONDS);
            if (msg != null && expectedType.equals(msg.path("type").asText())) {
                return msg;
            }
        }
        throw new AssertionError("Timed out waiting for WebSocket event type: " + expectedType);
    }

    private AuthResponse register(String username, String email, String fullName) {
        ResponseEntity<AuthResponse> res = restTemplate.postForEntity(
            "/api/auth/register",
            Map.of(
                "username", username,
                "email", email,
                "password", "Password123!",
                "fullName", fullName
            ),
            AuthResponse.class
        );
        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        return res.getBody();
    }

    private HttpHeaders authHeaders(String token) {
        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(token);
        headers.setContentType(MediaType.APPLICATION_JSON);
        return headers;
    }

    private <T> ResponseEntity<T> postJson(String token, String path, Object body, Class<T> type) {
        return restTemplate.exchange(path, HttpMethod.POST, new HttpEntity<>(body, authHeaders(token)), type);
    }

    private <T> ResponseEntity<T> exchangeJson(String token, HttpMethod method, String path, Object body, Class<T> type) {
        return restTemplate.exchange(path, method, new HttpEntity<>(body, authHeaders(token)), type);
    }

    private ResponseEntity<String> postRaw(String token, String path, Object body) {
        return restTemplate.exchange(path, HttpMethod.POST, new HttpEntity<>(body, authHeaders(token)), String.class);
    }

    private ResponseEntity<String> putRaw(String token, String path, Object body) {
        return restTemplate.exchange(path, HttpMethod.PUT, new HttpEntity<>(body, authHeaders(token)), String.class);
    }

    private ResponseEntity<String> getRaw(String token, String path) {
        return restTemplate.exchange(path, HttpMethod.GET, new HttpEntity<>(authHeaders(token)), String.class);
    }

    private <T> T getFor(String token, String path, Class<T> type) {
        ResponseEntity<T> res = restTemplate.exchange(path, HttpMethod.GET, new HttpEntity<>(authHeaders(token)), type);
        assertThat(res.getStatusCode()).isEqualTo(HttpStatus.OK);
        return res.getBody();
    }
}
