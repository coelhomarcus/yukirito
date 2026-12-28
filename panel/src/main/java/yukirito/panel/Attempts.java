package yukirito.panel;

import java.util.HashMap;
import java.util.Map;

/** Whoever fails too often waits. */
final class Attempts {

    private static final long WINDOW = 15 * 60_000;

    private record Count(int failures, long since) {
    }

    private final int most;
    private final Map<String, Count> counts = new HashMap<>();

    /** @param most failures in 15 minutes */
    Attempts(int most) {
        this.most = most;
    }

    synchronized boolean isBlocked(String key, long now) {
        counts.values().removeIf(count -> now - count.since > WINDOW);
        Count count = counts.get(key);
        return count != null && count.failures >= most;
    }

    synchronized void fail(String key, long now) {
        Count count = counts.get(key);
        counts.put(key, count == null ? new Count(1, now) : new Count(count.failures + 1, count.since));
    }

    synchronized void clear(String key) {
        counts.remove(key);
    }
}
