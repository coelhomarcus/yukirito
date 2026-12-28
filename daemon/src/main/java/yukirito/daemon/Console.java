package yukirito.daemon;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.List;

/** The last lines of a program. Each has a number, so whoever reads asks for the ones after the last it has. */
final class Console {

    private static final int KEPT = 2000;

    record Page(long next, List<String> lines) {
    }

    private final ArrayDeque<String> lines = new ArrayDeque<>();
    /** The number of the next line. */
    private long next;

    synchronized void add(String line) {
        lines.add(line);
        if (lines.size() > KEPT) lines.remove();
        next++;
        notifyAll();
    }

    /** The number the next line will have. */
    synchronized long next() {
        return next;
    }

    synchronized List<String> last(int count) {
        return new ArrayList<>(lines).subList(Math.max(0, lines.size() - count), lines.size());
    }

    /** The lines from a number on. Without any it waits a while for one. */
    synchronized Page after(long from, long millis) throws InterruptedException {
        long end = System.currentTimeMillis() + millis;
        for (long left = millis; from >= next && left > 0; left = end - System.currentTimeMillis()) wait(left);
        long first = next - lines.size();
        int skip = (int) Math.clamp(from - first, 0, lines.size());
        return new Page(next, new ArrayList<>(lines).subList(skip, lines.size()));
    }
}
