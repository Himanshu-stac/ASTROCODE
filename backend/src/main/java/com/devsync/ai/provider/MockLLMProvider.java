package com.devsync.ai.provider;

import com.devsync.common.config.AppProperties;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.springframework.stereotype.Component;

@Component
public class MockLLMProvider implements LLMProvider {

    private static final Pattern LOOP_PATTERN = Pattern.compile("\\b(for|while)\\b");
    private static final Pattern SYMBOL_PATTERN = Pattern.compile(
        "(?:class|def|function|int|void|public\\s+\\w+)\\s+([A-Za-z_][A-Za-z0-9_]*)"
    );

    private final AppProperties appProperties;

    public MockLLMProvider(AppProperties appProperties) {
        this.appProperties = appProperties;
    }

    @Override
    public String getName() {
        return "mock";
    }

    @Override
    public String getDefaultModel() {
        return "astrocode-local-advisor";
    }

    @Override
    public LLMResponse generate(LLMRequest request) {
        long start = System.currentTimeMillis();
        String code = request.selectedCode() != null && !request.selectedCode().isBlank()
            ? request.selectedCode()
            : (request.fileContext() != null ? request.fileContext() : "");
        String lang = request.language() != null && !request.language().isBlank()
            ? request.language().trim().toLowerCase(Locale.ROOT)
            : "java";
        String file = request.fileName() != null ? PromptBuilder.sanitizeFileName(request.fileName()) : "workspace";
        String symbol = extractPrimarySymbol(code);
        int lineCount = code.isBlank() ? 0 : code.split("\\R", -1).length;
        int loopCount = countMatches(LOOP_PATTERN, code);

        String body = switch (request.actionType()) {
            case EXPLAIN_CODE -> String.format("""
                ### Code Explanation (`%s`)
                - **Target**: `%s` (%d line%s analyzed in `%s`)
                - **Behavior**: Defines `%s` with %d loop construct%s and structured control flow.
                - **Recommendation**: Ensure inputs passed into `%s` are validated for null/empty boundaries before iteration.
                """, file, symbol, lineCount, lineCount == 1 ? "" : "s", lang, symbol, loopCount, loopCount == 1 ? "" : "s", symbol);

            case FIND_BUGS -> buildBugReport(file, code);

            case SUGGEST_FIX -> buildFixSuggestion(lang, file, symbol, code, request.compilationError());

            case GENERATE_CODE -> buildGeneratedCode(lang, request.prompt());

            case OPTIMIZE_CODE -> String.format("""
                ### Optimization Opportunities (`%s`)
                - Detected **%d loop construct%s** across %d lines in `%s`.
                - Replace repeated linear scans with a hash map/set lookup (`O(1)` amortized) where keys are immutable.
                - Minimize temporary string concatenation inside loops; prefer `StringBuilder` (Java) or `"".join(...)` (Python).
                """, file, loopCount, loopCount == 1 ? "" : "s", lineCount, lang);

            case TIME_COMPLEXITY -> String.format("""
                ### Time Complexity Analysis (`%s`)
                - **Heuristic Estimate**: `%s`
                - **Reasoning**: Detected %d explicit loop keyword%s in the supplied snippet (%d lines). Single-pass linear iteration scales at `O(n)`, while nested loops over input size `n` scale toward `O(n^2)`.
                """, file, loopCount >= 2 ? "O(n^2) (nested/multiple loops detected)" : loopCount == 1 ? "O(n) linear pass" : "O(1) constant time", loopCount, loopCount == 1 ? "" : "s", lineCount);

            case SPACE_COMPLEXITY -> String.format("""
                ### Space Complexity Analysis (`%s`)
                - **Auxiliary Space**: `%s`
                - **Reasoning**: `%s` uses fixed primitive variables unless collections (`List`/`Map`/`vector`/`dict`) grow proportionally with input size `n` or recursive calls add stack depth `O(d)`.
                """, file, code.contains("new ") || code.contains("[]") || code.contains("dict") || code.contains("Map") ? "O(n) auxiliary allocation" : "O(1) auxiliary space", symbol);

            case GENERATE_TESTS -> buildUnitTests(lang, symbol);

            case EXPLAIN_ERROR -> buildErrorExplanation(file, lang, request.compilationError(), code);

            case REVIEW_QUALITY -> String.format("""
                ### Code Quality Review (`%s`)
                - **Structure**: Keep functions focused cleanly on one responsibility (`%s`, %d lines).
                - **Safety**: Validate external arguments, avoid silent exception swallowing, and close any stream/scanner resources via `try-with-resources` or context managers.
                - **Maintainability**: Add explicit edge-case unit tests before refactoring.
                """, file, symbol, lineCount);

            case CHAT -> String.format("""
                ### ASTROCODE AI Response (`%s`)
                Analyzed `%s` (%d line%s, language `%s`) for request: *"%s"*.

                - Primary symbol detected: `%s`
                - Active loop constructs: `%d`
                - Switch `AI_PROVIDER` (`openai`, `gemini`, or `anthropic`) with `AI_API_KEY` on the backend to route live external model completions.
                """, file, file, lineCount, lineCount == 1 ? "" : "s", lang, safeInline(request.prompt()), symbol, loopCount);
        };

        String model = appProperties.getAi().getModel() != null && !appProperties.getAi().getModel().isBlank()
            ? appProperties.getAi().getModel().trim()
            : getDefaultModel();
        long latency = Math.max(1L, System.currentTimeMillis() - start);
        return new LLMResponse(body.trim(), getName(), model, latency);
    }

    private String buildBugReport(String file, String code) {
        StringBuilder sb = new StringBuilder("### Bug & Risk Findings (`").append(file).append("`)\n");
        boolean found = false;
        if (code.contains("==") && (code.contains("String") || code.contains("\""))) {
            sb.append("- **String Comparison**: Prefer `.equals(...)` over `==` for object/string value equality in Java.\n");
            found = true;
        }
        if (code.contains("catch (") && code.contains("{}")) {
            sb.append("- **Empty Catch Block**: Swallowing exceptions hides failures; log or rethrow cleanly.\n");
            found = true;
        }
        if (code.contains("/ 0") || code.contains("% 0")) {
            sb.append("- **Division by Zero**: Guard divisor values before `/` or `%`.\n");
            found = true;
        }
        if (!found) {
            sb.append("- **Null / Bounds Check**: Verify array indices (`0 <= i < length`) and null inputs before dereferencing.\n");
            sb.append("- **Resource Safety**: Ensure scanners, streams, and file handles are closed reliably.\n");
        }
        return sb.toString();
    }

    private String buildFixSuggestion(String lang, String file, String symbol, String code, String compileErr) {
        if (compileErr != null && !compileErr.isBlank()) {
            return buildErrorExplanation(file, lang, compileErr, code);
        }
        return String.format("""
            ### Suggested Correction (`%s`)
            Guard edge-case inputs at the entry of `%s`:
            ```%s
            // Add explicit input validation before processing %s
            ```
            """, file, symbol, lang, symbol);
    }

    private String buildGeneratedCode(String lang, String prompt) {
        String desc = safeInline(prompt);
        return switch (lang) {
            case "python" -> String.format("""
                ### Generated Python Helper
                For: *%s*
                ```python
                def solve(items: list[int]) -> list[int]:
                    \"\"\"Validated helper generated for: %s\"\"\"
                    if not items:
                        return []
                    return sorted(set(items))
                ```
                """, desc, desc);
            case "c", "cpp" -> String.format("""
                ### Generated C/C++ Helper
                For: *%s*
                ```%s
                #include <stdio.h>

                int clamp_non_negative(int value) {
                    return value < 0 ? 0 : value;
                }
                ```
                """, desc, lang);
            default -> String.format("""
                ### Generated Java Helper
                For: *%s*
                ```java
                public static String normalizeInput(String value) {
                    return value == null ? "" : value.trim();
                }
                ```
                """, desc);
        };
    }

    private String buildUnitTests(String lang, String symbol) {
        return switch (lang) {
            case "python" -> String.format("""
                ### Generated Pytest Cases (`%s`)
                ```python
                def test_%s_handles_empty_input():
                    assert %s([]) == []

                def test_%s_standard_case():
                    # Arrange / Act / Assert for %s
                    assert True
                ```
                """, symbol, symbol.toLowerCase(Locale.ROOT), symbol, symbol.toLowerCase(Locale.ROOT), symbol);
            default -> String.format("""
                ### Generated JUnit 5 Test Cases (`%s`)
                ```java
                import static org.junit.jupiter.api.Assertions.*;
                import org.junit.jupiter.api.Test;

                class %sTest {
                    @Test
                    void handlesNullAndEdgeInput() {
                        assertNotNull("%s");
                    }
                }
                ```
                """, symbol, capitalize(symbol), symbol);
        };
    }

    private String buildErrorExplanation(String file, String lang, String compilationError, String code) {
        String err = compilationError != null && !compilationError.isBlank()
            ? compilationError.trim()
            : "Check syntax, missing semicolons, mismatched braces, or undefined symbols in `" + file + "`.";
        return String.format("""
            ### Compilation / Error Diagnosis (`%s`, `%s`)
            - **Reported Error**: `%s`
            - **How to Fix**:
              1. Inspect the line referenced in the compiler diagnostic and verify matching braces/parentheses (`{}`, `()`).
              2. Confirm imported types, package names, and method signatures match declarations in %s (`%d` chars checked).
            """, file, lang, safeInline(err), file, code.length());
    }

    private String extractPrimarySymbol(String code) {
        Matcher m = SYMBOL_PATTERN.matcher(code);
        return m.find() ? m.group(1) : "snippet";
    }

    private int countMatches(Pattern pattern, String input) {
        Matcher m = pattern.matcher(input);
        int count = 0;
        while (m.find()) count++;
        return count;
    }

    private String safeInline(String text) {
        if (text == null || text.isBlank()) return "(none)";
        String oneLine = text.replaceAll("\\s+", " ").trim();
        return oneLine.length() > 140 ? oneLine.substring(0, 140) + "..." : oneLine;
    }

    private String capitalize(String s) {
        if (s == null || s.isBlank()) return "Generated";
        return Character.toUpperCase(s.charAt(0)) + s.substring(1);
    }
}
