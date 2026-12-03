package com.devsync.ai.provider;

import com.devsync.ai.model.AIActionType;

public final class PromptBuilder {

    private PromptBuilder() {}

    public static String systemInstruction() {
        return """
            You are ASTROCODE AI ("CHILL, PILL and CODE"), a concise, accurate software engineering assistant inside a collaborative cloud IDE.
            Focus strictly on the supplied code context, compilation output, and developer question.
            Provide actionable fixes, complexity analysis (Big-O time & space where requested), unit test code,
            or quality review notes in clean Markdown with fenced code blocks. Do not invent unprovided files or secrets.
            """;
    }

    public static String actionDirective(AIActionType actionType) {
        return switch (actionType) {
            case EXPLAIN_CODE -> "Explain clearly what the supplied code does step-by-step, inputs/outputs, and key control flow.";
            case FIND_BUGS -> "Identify logic errors, edge-case bugs, null/bounds hazards, concurrency issues, or resource leaks.";
            case SUGGEST_FIX -> "Identify root causes of issues and provide corrected, drop-in replacement code.";
            case GENERATE_CODE -> "Generate clean, idiomatic code matching the developer request and current language.";
            case OPTIMIZE_CODE -> "Propose concrete algorithmic and readability optimizations while preserving behavior.";
            case TIME_COMPLEXITY -> "Analyze worst-case, average-case, and best-case time complexity in Big-O notation with justification.";
            case SPACE_COMPLEXITY -> "Analyze auxiliary and total memory/space complexity in Big-O notation (stack frames, allocations).";
            case GENERATE_TESTS -> "Generate runnable unit tests covering normal cases, boundary inputs, and error cases.";
            case EXPLAIN_ERROR -> "Explain the compilation or runtime error root cause and show how to fix it.";
            case REVIEW_QUALITY -> "Perform a structured code quality review covering clarity, maintainability, edge cases, and security.";
            case CHAT -> "Answer the developer question using the supplied minimal coding context.";
        };
    }

    public static String buildUserPrompt(LLMRequest request) {
        StringBuilder sb = new StringBuilder();
        sb.append("Task: ").append(actionDirective(request.actionType())).append("\n");
        if (request.language() != null && !request.language().isBlank()) {
            sb.append("Language: ").append(request.language().trim()).append("\n");
        }
        if (request.fileName() != null && !request.fileName().isBlank()) {
            sb.append("File: ").append(sanitizeFileName(request.fileName())).append("\n");
        }
        if (request.prompt() != null && !request.prompt().isBlank()) {
            sb.append("\nDeveloper Request:\n").append(request.prompt().trim()).append("\n");
        }
        if (request.selectedCode() != null && !request.selectedCode().isBlank()) {
            sb.append("\nSelected Code:\n```")
                .append(safeLang(request.language()))
                .append("\n")
                .append(request.selectedCode())
                .append("\n```\n");
        } else if (request.fileContext() != null && !request.fileContext().isBlank()) {
            sb.append("\nActive File Snippet:\n```")
                .append(safeLang(request.language()))
                .append("\n")
                .append(request.fileContext())
                .append("\n```\n");
        }
        if (request.compilationError() != null && !request.compilationError().isBlank()) {
            sb.append("\nCompiler / Execution Output:\n```text\n")
                .append(request.compilationError().trim())
                .append("\n```\n");
        }
        return sb.toString();
    }

    public static String sanitizeFileName(String rawName) {
        if (rawName == null) return null;
        String normalized = rawName.replace('\\', '/').trim();
        int slash = normalized.lastIndexOf('/');
        String base = slash >= 0 ? normalized.substring(slash + 1) : normalized;
        return base.length() > 120 ? base.substring(0, 120) : base;
    }

    private static String safeLang(String lang) {
        return lang != null ? lang.trim() : "";
    }
}
