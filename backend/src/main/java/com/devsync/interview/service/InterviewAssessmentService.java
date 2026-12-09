package com.devsync.interview.service;

import com.devsync.common.exception.BadRequestException;
import com.devsync.execution.client.OnlineCompilerClient;
import com.devsync.execution.dto.ExecutionProviderResult;
import com.devsync.execution.exception.ExecutionTimeoutException;
import com.devsync.interview.dto.InterviewTestCaseDto;
import com.devsync.interview.dto.InterviewTestCaseResultDto;
import com.devsync.interview.dto.InterviewTestSuiteRunDto;
import com.devsync.interview.model.InterviewRole;
import com.devsync.interview.model.InterviewSession;
import com.devsync.interview.model.InterviewTestCase;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.List;
import java.util.Locale;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

/**
 * Evaluates interview solutions against public and hidden test cases using OnlineCompiler.io,
 * classifies verdicts accurately, and guarantees hidden test inputs/outputs are redacted from candidates.
 */
@Service
public class InterviewAssessmentService {

    private static final Logger log = LoggerFactory.getLogger(InterviewAssessmentService.class);
    private static final TypeReference<List<InterviewTestCaseResultDto>> RESULT_LIST_TYPE = new TypeReference<>() {};

    private final OnlineCompilerClient onlineCompilerClient;
    private final ObjectMapper objectMapper;

    public InterviewAssessmentService(OnlineCompilerClient onlineCompilerClient, ObjectMapper objectMapper) {
        this.onlineCompilerClient = onlineCompilerClient;
        this.objectMapper = objectMapper;
    }

    public InterviewTestSuiteRunDto evaluateTestCases(
        InterviewSession session,
        String normalizedLanguage,
        String sourceCode,
        List<InterviewTestCase> testCases,
        boolean publicOnly,
        InterviewRole viewerRole
    ) {
        List<InterviewTestCase> targetCases = publicOnly
            ? testCases.stream().filter(tc -> !tc.isHidden()).toList()
            : testCases;

        if (targetCases.isEmpty()) {
            throw new BadRequestException(
                publicOnly
                    ? "No public test cases are configured for this interview problem"
                    : "No test cases are configured for this interview problem"
            );
        }

        List<InterviewTestCaseResultDto> rawResults = new ArrayList<>();
        int passed = 0;
        int maxTimeMs = 0;
        Integer maxMemoryKb = null;
        String compileOutput = null;
        String firstStderr = null;
        String aggregateVerdict = "Accepted";
        boolean stopRemaining = false;

        int timeLimitMs = Math.max(500, session.getExecutionTimeLimitMs());
        int memoryLimitKb = Math.max(16384, session.getMemoryLimitKb());

        for (InterviewTestCase tc : targetCases) {
            if (stopRemaining) {
                rawResults.add(new InterviewTestCaseResultDto(
                    tc.getId(),
                    tc.getTitle(),
                    tc.isHidden(),
                    false,
                    aggregateVerdict,
                    tc.getInput(),
                    tc.getExpectedOutput(),
                    "",
                    null,
                    null,
                    null
                ));
                continue;
            }

            ExecutionProviderResult exec;
            try {
                exec = onlineCompilerClient.execute(normalizedLanguage, sourceCode, tc.getInput());
            } catch (ExecutionTimeoutException ex) {
                aggregateVerdict = "Time Limit Exceeded";
                rawResults.add(new InterviewTestCaseResultDto(
                    tc.getId(),
                    tc.getTitle(),
                    tc.isHidden(),
                    false,
                    "Time Limit Exceeded",
                    tc.getInput(),
                    tc.getExpectedOutput(),
                    "",
                    "Execution exceeded configured time limit.",
                    timeLimitMs,
                    null
                ));
                continue;
            }

            Integer execMs = parseExecutionTimeMs(exec.executionTime());
            if (execMs != null) {
                maxTimeMs = Math.max(maxTimeMs, execMs);
            }
            if (exec.memoryUsageKb() != null) {
                maxMemoryKb = maxMemoryKb == null ? exec.memoryUsageKb() : Math.max(maxMemoryKb, exec.memoryUsageKb());
            }

            if (isCompilationError(exec)) {
                compileOutput = firstNonBlank(exec.compileOutput(), exec.stderr());
                aggregateVerdict = "Compilation Error";
                stopRemaining = true;
                rawResults.add(new InterviewTestCaseResultDto(
                    tc.getId(),
                    tc.getTitle(),
                    tc.isHidden(),
                    false,
                    "Compilation Error",
                    tc.getInput(),
                    tc.getExpectedOutput(),
                    exec.stdout(),
                    exec.stderr(),
                    execMs,
                    exec.memoryUsageKb()
                ));
                continue;
            }

            if (exec.timedOut() || (execMs != null && execMs > timeLimitMs)) {
                if ("Accepted".equals(aggregateVerdict) || "Wrong Answer".equals(aggregateVerdict)) {
                    aggregateVerdict = "Time Limit Exceeded";
                }
                rawResults.add(new InterviewTestCaseResultDto(
                    tc.getId(),
                    tc.getTitle(),
                    tc.isHidden(),
                    false,
                    "Time Limit Exceeded",
                    tc.getInput(),
                    tc.getExpectedOutput(),
                    exec.stdout(),
                    exec.stderr(),
                    execMs != null ? execMs : timeLimitMs,
                    exec.memoryUsageKb()
                ));
                continue;
            }

            if (exec.memoryUsageKb() != null && exec.memoryUsageKb() > memoryLimitKb) {
                if ("Accepted".equals(aggregateVerdict) || "Wrong Answer".equals(aggregateVerdict)) {
                    aggregateVerdict = "Memory Limit Exceeded";
                }
                rawResults.add(new InterviewTestCaseResultDto(
                    tc.getId(),
                    tc.getTitle(),
                    tc.isHidden(),
                    false,
                    "Memory Limit Exceeded",
                    tc.getInput(),
                    tc.getExpectedOutput(),
                    exec.stdout(),
                    exec.stderr(),
                    execMs,
                    exec.memoryUsageKb()
                ));
                continue;
            }

            if (isRuntimeError(exec)) {
                if (firstStderr == null) {
                    firstStderr = exec.stderr();
                }
                if ("Accepted".equals(aggregateVerdict) || "Wrong Answer".equals(aggregateVerdict)) {
                    aggregateVerdict = "Runtime Error";
                }
                rawResults.add(new InterviewTestCaseResultDto(
                    tc.getId(),
                    tc.getTitle(),
                    tc.isHidden(),
                    false,
                    "Runtime Error",
                    tc.getInput(),
                    tc.getExpectedOutput(),
                    exec.stdout(),
                    exec.stderr(),
                    execMs,
                    exec.memoryUsageKb()
                ));
                continue;
            }

            String actual = exec.stdout() != null ? exec.stdout() : "";
            boolean matched = outputsMatch(tc.getExpectedOutput(), actual);
            if (matched) {
                passed++;
            } else if ("Accepted".equals(aggregateVerdict)) {
                aggregateVerdict = "Wrong Answer";
            }

            rawResults.add(new InterviewTestCaseResultDto(
                tc.getId(),
                tc.getTitle(),
                tc.isHidden(),
                matched,
                matched ? "Accepted" : "Wrong Answer",
                tc.getInput(),
                tc.getExpectedOutput(),
                actual,
                exec.stderr(),
                execMs,
                exec.memoryUsageKb()
            ));
        }

        List<InterviewTestCaseResultDto> visibleResults = redactResultsForRole(rawResults, viewerRole);
        return new InterviewTestSuiteRunDto(
            aggregateVerdict,
            passed,
            rawResults.size(),
            maxTimeMs > 0 ? maxTimeMs : null,
            maxMemoryKb,
            compileOutput,
            firstStderr,
            visibleResults
        );
    }

    public InterviewTestCaseDto toTestCaseDto(InterviewTestCase tc, InterviewRole viewerRole) {
        boolean reveal = viewerRole == InterviewRole.INTERVIEWER || !tc.isHidden();
        return new InterviewTestCaseDto(
            tc.getId(),
            tc.getTitle(),
            reveal ? tc.getInput() : null,
            reveal ? tc.getExpectedOutput() : null,
            tc.isHidden(),
            tc.getOrderIndex()
        );
    }

    public List<InterviewTestCaseResultDto> redactResultsForRole(
        List<InterviewTestCaseResultDto> results,
        InterviewRole viewerRole
    ) {
        if (results == null || results.isEmpty()) {
            return List.of();
        }
        if (viewerRole == InterviewRole.INTERVIEWER) {
            return results;
        }
        return results.stream()
            .map(r -> r.hidden()
                ? new InterviewTestCaseResultDto(
                    r.testCaseId(),
                    r.title(),
                    true,
                    r.passed(),
                    r.verdict(),
                    null,
                    null,
                    null,
                    r.passed() ? null : r.verdict(),
                    r.executionTimeMs(),
                    r.memoryUsageKb()
                )
                : r)
            .toList();
    }

    public String serializeResults(List<InterviewTestCaseResultDto> results) {
        if (results == null || results.isEmpty()) {
            return null;
        }
        try {
            return objectMapper.writeValueAsString(results);
        } catch (Exception ex) {
            log.warn("Failed serializing interview test results", ex);
            return null;
        }
    }

    public List<InterviewTestCaseResultDto> deserializeResults(String json, InterviewRole viewerRole) {
        if (json == null || json.isBlank()) {
            return List.of();
        }
        try {
            List<InterviewTestCaseResultDto> parsed = objectMapper.readValue(json, RESULT_LIST_TYPE);
            return redactResultsForRole(parsed, viewerRole);
        } catch (Exception ex) {
            log.warn("Failed deserializing interview test results", ex);
            return List.of();
        }
    }

    public String hashSubmission(String language, String sourceCode) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            md.update((language != null ? language : "").getBytes(StandardCharsets.UTF_8));
            md.update((byte) '|');
            md.update((sourceCode != null ? sourceCode : "").getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(md.digest());
        } catch (NoSuchAlgorithmException ex) {
            return Integer.toHexString((language + "|" + sourceCode).hashCode());
        }
    }

    public boolean outputsMatch(String expected, String actual) {
        return normalizeOutput(expected).equals(normalizeOutput(actual));
    }

    private String normalizeOutput(String raw) {
        if (raw == null) return "";
        String[] lines = raw.replace("\r\n", "\n").replace("\r", "\n").split("\n", -1);
        List<String> trimmedLines = new ArrayList<>(lines.length);
        for (String line : lines) {
            trimmedLines.add(line.stripTrailing());
        }
        int end = trimmedLines.size();
        while (end > 0 && trimmedLines.get(end - 1).isEmpty()) {
            end--;
        }
        return String.join("\n", trimmedLines.subList(0, end));
    }

    private boolean isCompilationError(ExecutionProviderResult exec) {
        if (exec.statusId() != null && exec.statusId() == 6) return true;
        String desc = exec.statusDescription() != null ? exec.statusDescription().toLowerCase(Locale.ROOT) : "";
        return desc.contains("compilation");
    }

    private boolean isRuntimeError(ExecutionProviderResult exec) {
        if (exec.statusId() != null && exec.statusId() == 11) return true;
        String desc = exec.statusDescription() != null ? exec.statusDescription().toLowerCase(Locale.ROOT) : "";
        return desc.contains("runtime error");
    }

    private Integer parseExecutionTimeMs(String executionTime) {
        if (executionTime == null || executionTime.isBlank()) return null;
        try {
            double seconds = Double.parseDouble(executionTime.trim());
            return Math.max(0, (int) Math.round(seconds * 1000.0));
        } catch (NumberFormatException ex) {
            return null;
        }
    }

    private String firstNonBlank(String first, String second) {
        if (first != null && !first.isBlank()) return first;
        if (second != null && !second.isBlank()) return second;
        return null;
    }
}
