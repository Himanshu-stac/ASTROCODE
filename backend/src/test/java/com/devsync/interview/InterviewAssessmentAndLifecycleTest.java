package com.devsync.interview;

import com.devsync.ai.dto.AIChatResponse;
import com.devsync.ai.provider.GeminiLLMProvider;
import com.devsync.ai.provider.LLMResponse;
import com.devsync.ai.provider.MockLLMProvider;
import com.devsync.auth.dto.AuthResponse;
import com.devsync.execution.client.OnlineCompilerClient;
import com.devsync.execution.dto.ExecutionProviderResult;
import com.devsync.execution.exception.ExecutionTimeoutException;
import com.devsync.interview.dto.EvaluationRubricDto;
import com.devsync.interview.dto.InterviewAiAdvisorResponse;
import com.devsync.interview.dto.InterviewChatMessageDto;
import com.devsync.interview.dto.InterviewDetailDto;
import com.devsync.interview.dto.InterviewInvitationDto;
import com.devsync.interview.dto.InterviewReportDto;
import com.devsync.interview.dto.InterviewSubmissionDto;
import com.devsync.interview.dto.InterviewTestCaseDto;
import com.devsync.interview.dto.InterviewTestSuiteRunDto;
import com.devsync.interview.model.InterviewDifficulty;
import com.devsync.interview.model.InterviewRecommendation;
import com.devsync.interview.model.InterviewStatus;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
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
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.client.standard.StandardWebSocketClient;
import org.springframework.web.socket.handler.AbstractWebSocketHandler;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.reset;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class InterviewAssessmentAndLifecycleTest {

    @LocalServerPort
    private int port;

    @Autowired
    private TestRestTemplate restTemplate;

    @Autowired
    private ObjectMapper objectMapper;

    @MockitoBean
    private OnlineCompilerClient onlineCompilerClient;

    @MockitoSpyBean
    private GeminiLLMProvider geminiLLMProvider;

    @MockitoSpyBean
    private MockLLMProvider mockLLMProvider;

    @Test
    void lifecycleAssessmentRubricAiRestrictionAndSecurityWorkEndToEnd() throws Exception {
        LLMResponse mockAiReply = new LLMResponse(
            "Clean O(1) arithmetic; handles negative numbers well.",
            "gemini",
            "gemini-3.5-flash-lite",
            120L
        );
        doReturn(mockAiReply).when(geminiLLMProvider).generate(any());
        doReturn(mockAiReply).when(mockLLMProvider).generate(any());

        String suffix = UUID.randomUUID().toString().substring(0, 8);
        AuthResponse interviewer = register("intv2_" + suffix, "intv2_" + suffix + "@astrocode.dev", "Interviewer Two");
        AuthResponse candidate = register("cand2_" + suffix, "cand2_" + suffix + "@astrocode.dev", "Candidate Two");
        AuthResponse invitee2 = register("cand3_" + suffix, "cand3_" + suffix + "@astrocode.dev", "Candidate Three");

        // 1. Create a SCHEDULED interview with HARD difficulty, restricted AI, public + hidden tests
        String scheduledAt = Instant.now().plus(1, ChronoUnit.HOURS).toString();
        ResponseEntity<InterviewDetailDto> createdRes = postJson(
            interviewer.accessToken(),
            "/api/interviews",
            Map.ofEntries(
                Map.entry("title", "Algorithms Deep Dive"),
                Map.entry("description", "Focus on optimal time and edge cases."),
                Map.entry("difficulty", "HARD"),
                Map.entry("problemTitle", "Sum Two Numbers"),
                Map.entry("problemDescription", "Read two integers and print their sum."),
                Map.entry("defaultLanguage", "python"),
                Map.entry("allowedLanguages", List.of("python", "java")),
                Map.entry("durationMinutes", 60),
                Map.entry("startImmediately", false),
                Map.entry("scheduledAt", scheduledAt),
                Map.entry("allowCandidateAi", false),
                Map.entry("executionTimeLimitMs", 5000),
                Map.entry("memoryLimitKb", 262144),
                Map.entry("testCases", List.of(
                    Map.of("title", "Public Case 1", "input", "2 3", "expectedOutput", "5", "hidden", false),
                    Map.of("title", "Hidden Edge Case", "input", "-10 4", "expectedOutput", "-6", "hidden", true)
                ))
            ),
            InterviewDetailDto.class
        );
        assertThat(createdRes.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        InterviewDetailDto created = createdRes.getBody();
        assertThat(created).isNotNull();
        assertThat(created.status()).isEqualTo(InterviewStatus.SCHEDULED);
        assertThat(created.difficulty()).isEqualTo(InterviewDifficulty.HARD);
        assertThat(created.allowCandidateAi()).isFalse();
        assertThat(created.testCases()).hasSize(2);

        UUID sessionId = created.id();
        String inviteToken = created.invitations().get(0).token();

        // 2. Candidate joins scheduled session -> hidden test details redacted, editing locked
        InterviewDetailDto joined = postJson(
            candidate.accessToken(),
            "/api/interviews/join",
            Map.of("token", inviteToken),
            InterviewDetailDto.class
        ).getBody();
        assertThat(joined).isNotNull();
        List<InterviewTestCaseDto> candCases = joined.testCases();
        assertThat(candCases).hasSize(2);
        InterviewTestCaseDto publicCase = candCases.stream().filter(t -> !t.hidden()).findFirst().orElseThrow();
        InterviewTestCaseDto hiddenCase = candCases.stream().filter(InterviewTestCaseDto::hidden).findFirst().orElseThrow();
        assertThat(publicCase.input()).isEqualTo("2 3");
        assertThat(publicCase.expectedOutput()).isEqualTo("5");
        assertThat(hiddenCase.input()).isNull();
        assertThat(hiddenCase.expectedOutput()).isNull();

        // Candidate cannot edit backing file or submit while SCHEDULED
        assertThat(putRaw(candidate.accessToken(), "/api/files/" + created.solutionFileId(), Map.of("content", "print(1)")).getStatusCode())
            .isEqualTo(HttpStatus.FORBIDDEN);
        assertThat(postRaw(candidate.accessToken(), "/api/interviews/" + sessionId + "/submit", Map.of(
            "language", "python",
            "sourceCode", "print(1)"
        )).getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);

        // 3. Connect WebSocket for Candidate, start session, test PAUSE/RESUME + WS reconnect
        StandardWebSocketClient wsClient = new StandardWebSocketClient();
        BlockingQueue<JsonNode> candidateEvents = new LinkedBlockingQueue<>();
        WebSocketSession candWs = connectWs(wsClient, sessionId, candidate.accessToken(), candidateEvents);

        InterviewDetailDto started = postJson(
            interviewer.accessToken(),
            "/api/interviews/" + sessionId + "/lifecycle",
            Map.of("action", "START"),
            InterviewDetailDto.class
        ).getBody();
        assertThat(started).isNotNull();
        assertThat(started.status()).isEqualTo(InterviewStatus.ACTIVE);
        assertThat(awaitEventType(candidateEvents, "INTERVIEW_LIFECYCLE_UPDATED").path("status").asText())
            .isEqualTo("ACTIVE");

        // Now candidate CAN edit backing file
        assertThat(putRaw(candidate.accessToken(), "/api/files/" + created.solutionFileId(), Map.of("content", "print(5)")).getStatusCode())
            .isEqualTo(HttpStatus.OK);

        // PAUSE locks candidate edits & submissions; RESUME unlocks
        InterviewDetailDto paused = postJson(
            interviewer.accessToken(),
            "/api/interviews/" + sessionId + "/lifecycle",
            Map.of("action", "PAUSE"),
            InterviewDetailDto.class
        ).getBody();
        assertThat(paused.status()).isEqualTo(InterviewStatus.PAUSED);
        assertThat(putRaw(candidate.accessToken(), "/api/files/" + created.solutionFileId(), Map.of("content", "hacked")).getStatusCode())
            .isEqualTo(HttpStatus.FORBIDDEN);

        InterviewDetailDto resumed = postJson(
            interviewer.accessToken(),
            "/api/interviews/" + sessionId + "/lifecycle",
            Map.of("action", "RESUME"),
            InterviewDetailDto.class
        ).getBody();
        assertThat(resumed.status()).isEqualTo(InterviewStatus.ACTIVE);

        // Reconnect WS cleanly
        candWs.close();
        BlockingQueue<JsonNode> reconnectedEvents = new LinkedBlockingQueue<>();
        WebSocketSession candWs2 = connectWs(wsClient, sessionId, candidate.accessToken(), reconnectedEvents);

        // 4. Invitation creation + revocation
        InterviewInvitationDto revocableInv = postJson(
            interviewer.accessToken(),
            "/api/interviews/" + sessionId + "/invitations",
            Map.of("expiresInHours", 12),
            InterviewInvitationDto.class
        ).getBody();
        assertThat(revocableInv).isNotNull();
        ResponseEntity<Void> delRes = restTemplate.exchange(
            "/api/interviews/" + sessionId + "/invitations/" + revocableInv.id(),
            HttpMethod.DELETE,
            new HttpEntity<>(authHeaders(interviewer.accessToken())),
            Void.class
        );
        assertThat(delRes.getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);
        assertThat(postRaw(invitee2.accessToken(), "/api/interviews/join", Map.of("token", revocableInv.token())).getStatusCode())
            .isEqualTo(HttpStatus.BAD_REQUEST);

        // 5. Assessment test execution verdicts (Accepted, Wrong Answer, Compilation Error, TLE) & Hidden protection
        doAnswer(inv -> {
            String stdin = inv.getArgument(2, String.class);
            if ("2 3".equals(stdin)) {
                return new ExecutionProviderResult("t1", 3, "Accepted", "5\n", "", "", "0.02", 12000, 0, false);
            }
            return new ExecutionProviderResult("t2", 3, "Accepted", "-6\n", "", "", "0.03", 12400, 0, false);
        }).when(onlineCompilerClient).execute(anyString(), anyString(), anyString());

        // Candidate runs public tests -> only 1 public test returned
        InterviewTestSuiteRunDto candPublicRun = postJson(
            candidate.accessToken(),
            "/api/interviews/" + sessionId + "/run-tests",
            Map.of("language", "python", "sourceCode", "a,b=map(int,input().split());print(a+b)", "publicOnly", true),
            InterviewTestSuiteRunDto.class
        ).getBody();
        assertThat(candPublicRun).isNotNull();
        assertThat(candPublicRun.verdict()).isEqualTo("Accepted");
        assertThat(candPublicRun.totalTests()).isEqualTo(1);
        assertThat(candPublicRun.passedTests()).isEqualTo(1);

        // Candidate requesting publicOnly=false interactively is STILL restricted to public tests (prevents hidden oracle probing)
        InterviewTestSuiteRunDto candAllRun = postJson(
            candidate.accessToken(),
            "/api/interviews/" + sessionId + "/run-tests",
            Map.of("language", "python", "sourceCode", "a,b=map(int,input().split());print(a+b)", "publicOnly", false),
            InterviewTestSuiteRunDto.class
        ).getBody();
        assertThat(candAllRun.totalTests()).isEqualTo(1);

        // Interviewer runs full suite -> sees all 2 tests including hidden inputs/outputs
        InterviewTestSuiteRunDto intvAllRun = postJson(
            interviewer.accessToken(),
            "/api/interviews/" + sessionId + "/run-tests",
            Map.of("language", "python", "sourceCode", "a,b=map(int,input().split());print(a+b)", "publicOnly", false),
            InterviewTestSuiteRunDto.class
        ).getBody();
        assertThat(intvAllRun.totalTests()).isEqualTo(2);
        assertThat(intvAllRun.results().get(1).hidden()).isTrue();
        assertThat(intvAllRun.results().get(1).expectedOutput()).isEqualTo("-6");

        // Wrong Answer
        doReturn(new ExecutionProviderResult("t3", 3, "Accepted", "999\n", "", "", "0.01", 8000, 0, false))
            .when(onlineCompilerClient).execute(anyString(), anyString(), anyString());
        InterviewTestSuiteRunDto wrongRun = postJson(
            interviewer.accessToken(),
            "/api/interviews/" + sessionId + "/run-tests",
            Map.of("language", "python", "sourceCode", "print(999)", "publicOnly", false),
            InterviewTestSuiteRunDto.class
        ).getBody();
        assertThat(wrongRun.verdict()).isEqualTo("Wrong Answer");
        assertThat(wrongRun.passedTests()).isEqualTo(0);

        // Compilation Error
        doReturn(new ExecutionProviderResult("t4", 6, "Compilation Error", "", "", "SyntaxError: bad", null, null, 1, false))
            .when(onlineCompilerClient).execute(anyString(), anyString(), anyString());
        InterviewTestSuiteRunDto compileErrRun = postJson(
            interviewer.accessToken(),
            "/api/interviews/" + sessionId + "/run-tests",
            Map.of("language", "python", "sourceCode", "def (", "publicOnly", false),
            InterviewTestSuiteRunDto.class
        ).getBody();
        assertThat(compileErrRun.verdict()).isEqualTo("Compilation Error");

        // Time Limit Exceeded
        doThrow(new ExecutionTimeoutException("Exceeded 5s"))
            .when(onlineCompilerClient).execute(anyString(), anyString(), anyString());
        InterviewTestSuiteRunDto tleRun = postJson(
            interviewer.accessToken(),
            "/api/interviews/" + sessionId + "/run-tests",
            Map.of("language", "python", "sourceCode", "while True: pass", "publicOnly", false),
            InterviewTestSuiteRunDto.class
        ).getBody();
        assertThat(tleRun.verdict()).isEqualTo("Time Limit Exceeded");

        // 6. Auto-graded Submission + Duplicate Submission Protection
        reset(onlineCompilerClient);
        doAnswer(inv -> {
            String stdin = inv.getArgument(2, String.class);
            if ("2 3".equals(stdin)) {
                return new ExecutionProviderResult("s1", 3, "Accepted", "5\n", "", "", "0.02", 11000, 0, false);
            }
            return new ExecutionProviderResult("s2", 3, "Accepted", "-6\n", "", "", "0.02", 11200, 0, false);
        }).when(onlineCompilerClient).execute(anyString(), anyString(), anyString());

        String solutionSrc = "a,b=map(int,input().split())\nprint(a+b)";
        InterviewSubmissionDto sub1 = postJson(
            candidate.accessToken(),
            "/api/interviews/" + sessionId + "/submit",
            Map.of("language", "python", "fileName", "Solution.py", "sourceCode", solutionSrc),
            InterviewSubmissionDto.class
        ).getBody();
        assertThat(sub1).isNotNull();
        assertThat(sub1.executionStatus()).isEqualTo("Accepted");
        assertThat(sub1.passedTests()).isEqualTo(2);
        assertThat(sub1.totalTests()).isEqualTo(2);
        // Hidden test details inside candidate submission response must still be redacted!
        assertThat(sub1.testResults()).hasSize(2);
        assertThat(sub1.testResults().get(1).hidden()).isTrue();
        assertThat(sub1.testResults().get(1).input()).isNull();

        // Immediate duplicate submission rejected
        assertThat(postRaw(
            candidate.accessToken(),
            "/api/interviews/" + sessionId + "/submit",
            Map.of("language", "python", "fileName", "Solution.py", "sourceCode", solutionSrc)
        ).getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);

        // 7. Disallowed language rejected
        assertThat(postRaw(
            candidate.accessToken(),
            "/api/interviews/" + sessionId + "/run-tests",
            Map.of("language", "cpp", "sourceCode", "int main(){}", "publicOnly", true)
        ).getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);

        // 8. Candidate AI restriction & Interviewer AI evaluation advisor
        assertThat(postRaw(
            candidate.accessToken(),
            "/api/interviews/" + sessionId + "/ai-assist",
            Map.of("actionType", "CHAT", "prompt", "Solve this for me", "language", "python")
        ).getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);

        assertThat(postRaw(
            candidate.accessToken(),
            "/api/interviews/" + sessionId + "/ai-evaluate",
            Map.of("action", "CODE_QUALITY")
        ).getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);

        InterviewAiAdvisorResponse advisor = postJson(
            interviewer.accessToken(),
            "/api/interviews/" + sessionId + "/ai-evaluate",
            Map.of("action", "CODE_QUALITY", "sourceCode", solutionSrc, "language", "python", "saveAsNote", true),
            InterviewAiAdvisorResponse.class
        ).getBody();
        assertThat(advisor).isNotNull();
        assertThat(advisor.advisory()).isTrue();
        assertThat(advisor.savedNoteId()).isNotNull();

        // Interviewer enables candidate AI via settings -> candidate AI now succeeds
        exchangeJson(
            interviewer.accessToken(),
            HttpMethod.PATCH,
            "/api/interviews/" + sessionId + "/settings",
            Map.of("allowCandidateAi", true),
            InterviewDetailDto.class
        );
        ResponseEntity<AIChatResponse> candAiRes = postJson(
            candidate.accessToken(),
            "/api/interviews/" + sessionId + "/ai-assist",
            Map.of("actionType", "CHAT", "prompt", "How do I split stdin?", "language", "python"),
            AIChatResponse.class
        );
        assertThat(candAiRes.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(candAiRes.getBody().assistantMessage().content()).contains("O(1)");

        // 9. Persistent Interview Chat + WS event
        InterviewChatMessageDto sentChat = postJson(
            interviewer.accessToken(),
            "/api/interviews/" + sessionId + "/chat",
            Map.of("content", "Please walk through edge cases."),
            InterviewChatMessageDto.class
        ).getBody();
        assertThat(sentChat).isNotNull();
        assertThat(awaitEventType(reconnectedEvents, "INTERVIEW_CHAT_MESSAGE").path("message").path("content").asText())
            .isEqualTo("Please walk through edge cases.");

        // 10. 7-category Rubric Evaluation + Complete + Private Report Isolation
        EvaluationRubricDto savedRubric = exchangeJson(
            interviewer.accessToken(),
            HttpMethod.PUT,
            "/api/interviews/" + sessionId + "/evaluation",
            Map.ofEntries(
                Map.entry("problemSolvingScore", 9),
                Map.entry("codeCorrectnessScore", 10),
                Map.entry("codeQualityScore", 8),
                Map.entry("complexityScore", 9),
                Map.entry("communicationScore", 9),
                Map.entry("testingDebuggingScore", 8),
                Map.entry("technicalUnderstandingScore", 9),
                Map.entry("overallScore", 9),
                Map.entry("recommendation", "STRONG_HIRE"),
                Map.entry("feedbackText", "Great clarity."),
                Map.entry("summaryText", "Strong candidate across all rubric dimensions.")
            ),
            EvaluationRubricDto.class
        ).getBody();
        assertThat(savedRubric).isNotNull();
        assertThat(savedRubric.recommendation()).isEqualTo(InterviewRecommendation.STRONG_HIRE);
        assertThat(savedRubric.technicalUnderstandingScore()).isEqualTo(9);

        InterviewReportDto endedReport = postJson(
            interviewer.accessToken(),
            "/api/interviews/" + sessionId + "/end",
            Map.of(),
            InterviewReportDto.class
        ).getBody();
        assertThat(endedReport).isNotNull();
        assertThat(endedReport.status()).isEqualTo(InterviewStatus.COMPLETED);
        assertThat(endedReport.evaluation().codeCorrectnessScore()).isEqualTo(10);
        assertThat(endedReport.privateNotes()).hasSize(1);
        // Interviewer sees unredacted hidden test details in report
        assertThat(endedReport.testCases().stream().filter(InterviewTestCaseDto::hidden).findFirst().orElseThrow().expectedOutput())
            .isEqualTo("-6");

        // Invalid transition after completion rejected cleanly
        assertThat(postRaw(interviewer.accessToken(), "/api/interviews/" + sessionId + "/lifecycle", Map.of("action", "PAUSE")).getStatusCode())
            .isEqualTo(HttpStatus.BAD_REQUEST);

        // Candidate summary report omits evaluation rubric, notes, and hidden test expected outputs
        InterviewReportDto candSummary = getFor(candidate.accessToken(), "/api/interviews/" + sessionId + "/summary", InterviewReportDto.class);
        assertThat(candSummary.evaluation()).isNull();
        assertThat(candSummary.recommendation()).isNull();
        assertThat(candSummary.overallScore()).isNull();
        assertThat(candSummary.privateNotes()).isEmpty();
        assertThat(candSummary.testCases().stream().filter(InterviewTestCaseDto::hidden).findFirst().orElseThrow().expectedOutput())
            .isNull();

        candWs2.close();
    }

    private WebSocketSession connectWs(
        StandardWebSocketClient wsClient,
        UUID sessionId,
        String token,
        BlockingQueue<JsonNode> sink
    ) throws Exception {
        return wsClient.execute(
            new AbstractWebSocketHandler() {
                @Override
                protected void handleTextMessage(WebSocketSession session, TextMessage message) throws Exception {
                    sink.add(objectMapper.readTree(message.getPayload()));
                }
            },
            "ws://localhost:" + port + "/ws/interviews/" + sessionId + "?token=" + token
        ).get(5, TimeUnit.SECONDS);
    }

    private JsonNode awaitEventType(BlockingQueue<JsonNode> queue, String expectedType) throws InterruptedException {
        long deadline = System.currentTimeMillis() + 5000;
        while (System.currentTimeMillis() < deadline) {
            JsonNode msg = queue.poll(400, TimeUnit.MILLISECONDS);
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
