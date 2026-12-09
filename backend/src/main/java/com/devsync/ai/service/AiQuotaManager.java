package com.devsync.ai.service;

import com.devsync.common.config.AppProperties;
import com.devsync.execution.exception.RateLimitExceededException;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;
import org.springframework.stereotype.Component;

/**
 * Enforces multi-tier free-tier protection across AI requests:
 * - in-flight duplicate-submission prevention per user+request signature
 * - global concurrency cap
 * - per-user sliding 60-second RPM cap
 * - global sliding 60-second RPM cap
 * - per-user & global UTC-day RPD caps
 */
@Component
public class AiQuotaManager {

    public record QuotaSnapshot(
        int userMinuteRemaining,
        int userMinuteLimit,
        int userDailyRemaining,
        int userDailyLimit,
        int globalMinuteRemaining,
        int globalMinuteLimit,
        int globalDailyRemaining,
        int globalDailyLimit,
        int concurrentActive,
        int concurrentLimit
    ) {}

    public interface QuotaLease extends AutoCloseable {
        @Override
        void close();
    }

    private static final class DailyCounter {
        LocalDate day = LocalDate.now(ZoneOffset.UTC);
        int count = 0;

        synchronized int currentCount(LocalDate today) {
            if (!day.equals(today)) {
                day = today;
                count = 0;
            }
            return count;
        }

        synchronized boolean tryIncrement(LocalDate today, int limit) {
            if (!day.equals(today)) {
                day = today;
                count = 0;
            }
            if (count >= limit) {
                return false;
            }
            count++;
            return true;
        }
    }

    private final AppProperties appProperties;
    private final AiMetricsRegistry metricsRegistry;

    private final ConcurrentHashMap<UUID, Deque<Instant>> userMinuteWindows = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<UUID, DailyCounter> userDailyCounters = new ConcurrentHashMap<>();
    private final Deque<Instant> globalMinuteWindow = new ArrayDeque<>();
    private final DailyCounter globalDailyCounter = new DailyCounter();
    private final AtomicInteger activeConcurrent = new AtomicInteger(0);
    private final Set<String> inFlightSignatures = ConcurrentHashMap.newKeySet();

    public AiQuotaManager(AppProperties appProperties, AiMetricsRegistry metricsRegistry) {
        this.appProperties = appProperties;
        this.metricsRegistry = metricsRegistry;
    }

    public QuotaLease acquire(UUID userId, String requestSignature) {
        AppProperties.Ai cfg = appProperties.getAi();
        String dedupKey = userId + ":" + requestSignature;
        if (!inFlightSignatures.add(dedupKey)) {
            metricsRegistry.recordDuplicateRejection();
            throw new RateLimitExceededException(
                "An identical AI request is already in progress. Please wait for it to finish.",
                2
            );
        }

        int maxConcurrent = Math.max(1, cfg.getMaxConcurrentRequests());
        boolean concurrencyAcquired = false;
        try {
            if (!tryAcquireConcurrency(maxConcurrent)) {
                metricsRegistry.recordRateLimited();
                throw new RateLimitExceededException(
                    "AI assistant is currently handling maximum concurrent requests. Please retry in a few seconds.",
                    3
                );
            }
            concurrencyAcquired = true;

            Instant now = Instant.now();
            Instant minuteCutoff = now.minusSeconds(60);
            LocalDate today = LocalDate.now(ZoneOffset.UTC);

            int userRpmLimit = Math.max(1, cfg.getRateLimitPerMinute());
            int globalRpmLimit = Math.max(userRpmLimit, cfg.getGlobalRateLimitPerMinute());
            int userDailyLimit = Math.max(1, cfg.getPerUserDailyLimit());
            int globalDailyLimit = Math.max(userDailyLimit, cfg.getGlobalDailyLimit());

            // Check per-user daily quota before consuming minute tokens
            DailyCounter userDaily = userDailyCounters.computeIfAbsent(userId, ignored -> new DailyCounter());
            if (userDaily.currentCount(today) >= userDailyLimit) {
                metricsRegistry.recordRateLimited();
                throw new RateLimitExceededException(
                    "Daily AI request limit reached (" + userDailyLimit + " requests/day). Limit resets at 00:00 UTC.",
                    secondsUntilUtcMidnight(now)
                );
            }
            if (globalDailyCounter.currentCount(today) >= globalDailyLimit) {
                metricsRegistry.recordRateLimited();
                throw new RateLimitExceededException(
                    "ASTROCODE global daily AI quota reached to stay within free-tier limits. Please try again tomorrow.",
                    secondsUntilUtcMidnight(now)
                );
            }

            // Check per-user RPM window
            Deque<Instant> userWindow = userMinuteWindows.computeIfAbsent(userId, ignored -> new ArrayDeque<>());
            synchronized (userWindow) {
                pruneWindow(userWindow, minuteCutoff);
                if (userWindow.size() >= userRpmLimit) {
                    metricsRegistry.recordRateLimited();
                    int retryAfter = computeWindowRetryAfter(userWindow, now);
                    throw new RateLimitExceededException(
                        "You have reached the AI limit of " + userRpmLimit + " requests per minute. Please wait " + retryAfter + "s before trying again.",
                        retryAfter
                    );
                }

                // Check global RPM window inside same atomic sequence before recording timestamp
                synchronized (globalMinuteWindow) {
                    pruneWindow(globalMinuteWindow, minuteCutoff);
                    if (globalMinuteWindow.size() >= globalRpmLimit) {
                        metricsRegistry.recordRateLimited();
                        int retryAfter = computeWindowRetryAfter(globalMinuteWindow, now);
                        throw new RateLimitExceededException(
                            "AI service is experiencing high traffic on the free tier. Please wait " + retryAfter + "s and retry.",
                            retryAfter
                        );
                    }
                    if (!userDaily.tryIncrement(today, userDailyLimit)) {
                        metricsRegistry.recordRateLimited();
                        throw new RateLimitExceededException(
                            "Daily AI request limit reached (" + userDailyLimit + " requests/day).",
                            secondsUntilUtcMidnight(now)
                        );
                    }
                    if (!globalDailyCounter.tryIncrement(today, globalDailyLimit)) {
                        metricsRegistry.recordRateLimited();
                        throw new RateLimitExceededException(
                            "Global daily AI quota reached. Please try again after 00:00 UTC.",
                            secondsUntilUtcMidnight(now)
                        );
                    }
                    userWindow.addLast(now);
                    globalMinuteWindow.addLast(now);
                }
            }

            return () -> {
                activeConcurrent.decrementAndGet();
                inFlightSignatures.remove(dedupKey);
            };
        } catch (RuntimeException ex) {
            if (concurrencyAcquired) {
                activeConcurrent.decrementAndGet();
            }
            inFlightSignatures.remove(dedupKey);
            throw ex;
        }
    }

    public QuotaSnapshot snapshotForUser(UUID userId) {
        AppProperties.Ai cfg = appProperties.getAi();
        Instant now = Instant.now();
        Instant cutoff = now.minusSeconds(60);
        LocalDate today = LocalDate.now(ZoneOffset.UTC);

        int userRpmLimit = Math.max(1, cfg.getRateLimitPerMinute());
        int globalRpmLimit = Math.max(userRpmLimit, cfg.getGlobalRateLimitPerMinute());
        int userDailyLimit = Math.max(1, cfg.getPerUserDailyLimit());
        int globalDailyLimit = Math.max(userDailyLimit, cfg.getGlobalDailyLimit());
        int concurrentLimit = Math.max(1, cfg.getMaxConcurrentRequests());

        int userMinuteUsed = 0;
        if (userId != null) {
            Deque<Instant> w = userMinuteWindows.get(userId);
            if (w != null) {
                synchronized (w) {
                    pruneWindow(w, cutoff);
                    userMinuteUsed = w.size();
                }
            }
        }

        int globalMinuteUsed;
        synchronized (globalMinuteWindow) {
            pruneWindow(globalMinuteWindow, cutoff);
            globalMinuteUsed = globalMinuteWindow.size();
        }

        int userDailyUsed = userId != null && userDailyCounters.containsKey(userId)
            ? userDailyCounters.get(userId).currentCount(today)
            : 0;
        int globalDailyUsed = globalDailyCounter.currentCount(today);

        return new QuotaSnapshot(
            Math.max(0, userRpmLimit - userMinuteUsed),
            userRpmLimit,
            Math.max(0, userDailyLimit - userDailyUsed),
            userDailyLimit,
            Math.max(0, globalRpmLimit - globalMinuteUsed),
            globalRpmLimit,
            Math.max(0, globalDailyLimit - globalDailyUsed),
            globalDailyLimit,
            Math.max(0, activeConcurrent.get()),
            concurrentLimit
        );
    }

    public void reset() {
        userMinuteWindows.clear();
        userDailyCounters.clear();
        synchronized (globalMinuteWindow) {
            globalMinuteWindow.clear();
        }
        synchronized (globalDailyCounter) {
            globalDailyCounter.count = 0;
            globalDailyCounter.day = LocalDate.now(ZoneOffset.UTC);
        }
        activeConcurrent.set(0);
        inFlightSignatures.clear();
    }

    private boolean tryAcquireConcurrency(int maxConcurrent) {
        while (true) {
            int current = activeConcurrent.get();
            if (current >= maxConcurrent) {
                return false;
            }
            if (activeConcurrent.compareAndSet(current, current + 1)) {
                return true;
            }
        }
    }

    private void pruneWindow(Deque<Instant> window, Instant cutoff) {
        while (!window.isEmpty() && window.peekFirst().isBefore(cutoff)) {
            window.pollFirst();
        }
    }

    private int computeWindowRetryAfter(Deque<Instant> window, Instant now) {
        Instant oldest = window.peekFirst();
        if (oldest == null) {
            return 5;
        }
        long elapsedSeconds = ChronoUnit.SECONDS.between(oldest, now);
        return (int) Math.max(1L, Math.min(60L, 60L - elapsedSeconds));
    }

    private int secondsUntilUtcMidnight(Instant now) {
        Instant nextMidnight = LocalDate.now(ZoneOffset.UTC).plusDays(1).atStartOfDay().toInstant(ZoneOffset.UTC);
        return (int) Math.max(60L, ChronoUnit.SECONDS.between(now, nextMidnight));
    }
}
