package com.devsync.ai.model;

public enum AIActionType {
    CHAT("General assistance"),
    EXPLAIN_CODE("Explain selected code"),
    FIND_BUGS("Find bugs"),
    SUGGEST_FIX("Suggest corrections"),
    GENERATE_CODE("Generate code"),
    OPTIMIZE_CODE("Optimize code"),
    TIME_COMPLEXITY("Explain time complexity"),
    SPACE_COMPLEXITY("Explain space complexity"),
    GENERATE_TESTS("Generate test cases"),
    EXPLAIN_ERROR("Explain compilation errors"),
    REVIEW_QUALITY("Review code quality");

    private final String description;

    AIActionType(String description) {
        this.description = description;
    }

    public String getDescription() {
        return description;
    }
}
