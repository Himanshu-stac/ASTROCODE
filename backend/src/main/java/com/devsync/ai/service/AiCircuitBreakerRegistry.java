package com.devsync.ai.service;

import com.devsync.common.config.AppProperties;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;
import org.springframework.stereotype.Component;

/**
 * Per-provider/model circuit breaker protecting upstream LLM endpoints from repeated transient bursts.
 */
@Component
public class AiCircuitBreakerRegistry {

    public enum State {
        CLOSED,
        OPEN,
        HALF_OPEN
    }

    public record CircuitSnapshot(
        String key,
        State state,
        int consecutiveFailures,
        long remainingCooldownSeconds
    ) {}

    private static final class CircuitEntry {
        final AtomicInteger consecutiveFailures = new AtomicInteger(0);
        final AtomicLong openedAtMs = new AtomicLong(0L);
        final AtomicBoolean halfOpenTrialInFlight = new AtomicBoolean(false);
        volatile State state = State.CLOSED;
    }

    private final AppProperties appProperties;
    private final ConcurrentHashMap<String, CircuitEntry> circuits = new ConcurrentHashMap<>();

    public AiCircuitBreakerRegistry(AppProperties appProperties) {
        this.appProperties = appProperties;
    }

    public boolean allowRequest(String key) {
        CircuitEntry entry = circuits.computeIfAbsent(normalizeKey(key), ignored -> new CircuitEntry());
        long now = System.currentTimeMillis();
        long cooldownMs = Math.max(1000L, appProperties.getAi().getCircuitBreakerCooldownMs());

        synchronized (entry) {
            if (entry.state == State.CLOSED) {
                return true;
            }
            if (entry.state == State.OPEN) {
                if (now - entry.openedAtMs.get() >= cooldownMs) {
                    entry.state = State.HALF_OPEN;
                    entry.halfOpenTrialInFlight.set(true);
                    return true;
                }
                return false;
            }
            // HALF_OPEN: permit only one concurrent trial probe
            return entry.halfOpenTrialInFlight.compareAndSet(false, true);
        }
    }

    public void recordSuccess(String key) {
        CircuitEntry entry = circuits.computeIfAbsent(normalizeKey(key), ignored -> new CircuitEntry());
        synchronized (entry) {
            entry.state = State.CLOSED;
            entry.consecutiveFailures.set(0);
            entry.openedAtMs.set(0L);
            entry.halfOpenTrialInFlight.set(false);
        }
    }

    public void recordTransientFailure(String key) {
        CircuitEntry entry = circuits.computeIfAbsent(normalizeKey(key), ignored -> new CircuitEntry());
        int threshold = Math.max(1, appProperties.getAi().getCircuitBreakerFailureThreshold());
        long now = System.currentTimeMillis();

        synchronized (entry) {
            entry.halfOpenTrialInFlight.set(false);
            if (entry.state == State.HALF_OPEN) {
                entry.state = State.OPEN;
                entry.openedAtMs.set(now);
                return;
            }
            int failures = entry.consecutiveFailures.incrementAndGet();
            if (failures >= threshold) {
                entry.state = State.OPEN;
                entry.openedAtMs.set(now);
            }
        }
    }

    public int getRemainingCooldownSeconds(String key) {
        CircuitEntry entry = circuits.get(normalizeKey(key));
        if (entry == null) {
            return 0;
        }
        long cooldownMs = Math.max(1000L, appProperties.getAi().getCircuitBreakerCooldownMs());
        synchronized (entry) {
            if (entry.state != State.OPEN) {
                return 0;
            }
            long elapsed = System.currentTimeMillis() - entry.openedAtMs.get();
            long remainingMs = Math.max(0L, cooldownMs - elapsed);
            return (int) Math.max(1L, (remainingMs + 999L) / 1000L);
        }
    }

    public State getEffectiveState(String key) {
        CircuitEntry entry = circuits.get(normalizeKey(key));
        if (entry == null) {
            return State.CLOSED;
        }
        long cooldownMs = Math.max(1000L, appProperties.getAi().getCircuitBreakerCooldownMs());
        synchronized (entry) {
            if (entry.state == State.OPEN && (System.currentTimeMillis() - entry.openedAtMs.get() >= cooldownMs)) {
                return State.HALF_OPEN;
            }
            return entry.state;
        }
    }

    public Map<String, CircuitSnapshot> snapshotAll() {
        Map<String, CircuitSnapshot> result = new LinkedHashMap<>();
        long cooldownMs = Math.max(1000L, appProperties.getAi().getCircuitBreakerCooldownMs());
        long now = System.currentTimeMillis();
        circuits.forEach((k, entry) -> {
            synchronized (entry) {
                State effective = entry.state;
                long remSeconds = 0L;
                if (entry.state == State.OPEN) {
                    long elapsed = now - entry.openedAtMs.get();
                    if (elapsed >= cooldownMs) {
                        effective = State.HALF_OPEN;
                    } else {
                        remSeconds = Math.max(1L, ((cooldownMs - elapsed) + 999L) / 1000L);
                    }
                }
                result.put(k, new CircuitSnapshot(k, effective, entry.consecutiveFailures.get(), remSeconds));
            }
        });
        return result;
    }

    public void reset() {
        circuits.clear();
    }

    private String normalizeKey(String key) {
        return key == null || key.isBlank() ? "default" : key.trim();
    }
}
