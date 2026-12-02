package com.devsync.version.service;

import com.devsync.version.dto.DiffLineDto;
import java.util.ArrayList;
import java.util.List;

public final class TextDiffUtils {

    private static final int MAX_LCS_LINES = 600;

    private TextDiffUtils() {}

    public record DiffStats(int additions, int deletions, List<DiffLineDto> lines) {}

    public static DiffStats computeLineDiff(String baseText, String targetText) {
        String[] oldLines = splitLines(baseText);
        String[] newLines = splitLines(targetText);

        if (oldLines.length == 0 && newLines.length == 0) {
            return new DiffStats(0, 0, List.of());
        }

        if (oldLines.length <= MAX_LCS_LINES && newLines.length <= MAX_LCS_LINES) {
            return computeLcsDiff(oldLines, newLines);
        }
        return computeFallbackDiff(oldLines, newLines);
    }

    private static DiffStats computeLcsDiff(String[] a, String[] b) {
        int m = a.length;
        int n = b.length;
        int[][] dp = new int[m + 1][n + 1];
        for (int i = m - 1; i >= 0; i--) {
            for (int j = n - 1; j >= 0; j--) {
                if (a[i].equals(b[j])) {
                    dp[i][j] = dp[i + 1][j + 1] + 1;
                } else {
                    dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
                }
            }
        }

        List<DiffLineDto> lines = new ArrayList<>();
        int additions = 0;
        int deletions = 0;
        int i = 0;
        int j = 0;
        while (i < m && j < n) {
            if (a[i].equals(b[j])) {
                lines.add(new DiffLineDto("CONTEXT", i + 1, j + 1, a[i]));
                i++;
                j++;
            } else if (dp[i + 1][j] >= dp[i][j + 1]) {
                lines.add(new DiffLineDto("REMOVED", i + 1, null, a[i]));
                deletions++;
                i++;
            } else {
                lines.add(new DiffLineDto("ADDED", null, j + 1, b[j]));
                additions++;
                j++;
            }
        }
        while (i < m) {
            lines.add(new DiffLineDto("REMOVED", i + 1, null, a[i]));
            deletions++;
            i++;
        }
        while (j < n) {
            lines.add(new DiffLineDto("ADDED", null, j + 1, b[j]));
            additions++;
            j++;
        }
        return new DiffStats(additions, deletions, lines);
    }

    private static DiffStats computeFallbackDiff(String[] a, String[] b) {
        List<DiffLineDto> lines = new ArrayList<>();
        for (int i = 0; i < a.length; i++) {
            lines.add(new DiffLineDto("REMOVED", i + 1, null, a[i]));
        }
        for (int j = 0; j < b.length; j++) {
            lines.add(new DiffLineDto("ADDED", null, j + 1, b[j]));
        }
        return new DiffStats(b.length, a.length, lines);
    }

    private static String[] splitLines(String text) {
        if (text == null || text.isEmpty()) {
            return new String[0];
        }
        return text.split("\\R", -1);
    }
}
