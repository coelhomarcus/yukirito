package yukirito.daemon;

import com.sun.management.OperatingSystemMXBean;

import java.io.IOException;
import java.lang.management.ManagementFactory;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/** How much memory the programs really use. */
final class Memory {

    private static final long FRESH = 5_000;
    private static final boolean LINUX = Files.isDirectory(Path.of("/proc/self"));

    private record Value(int megabytes, long time) {
    }

    private final Map<Long, Value> values = new ConcurrentHashMap<>();

    /** In megabytes, 0 if it is not known. */
    int of(long pid) {
        if (pid == 0) return 0;
        long now = System.currentTimeMillis();
        values.values().removeIf(value -> now - value.time > FRESH);
        return values.computeIfAbsent(pid, key -> new Value(read(pid), now)).megabytes;
    }

    private static int read(long pid) {
        try {
            if (LINUX) {
                for (String line : Files.readAllLines(Path.of("/proc/" + pid + "/status"))) {
                    if (line.startsWith("VmRSS:")) return Integer.parseInt(line.replaceAll("\\D", "")) / 1024;
                }
                return 0;
            }
            Process process = new ProcessBuilder("ps", "-o", "rss=", "-p", String.valueOf(pid)).start();
            return Integer.parseInt(new String(process.getInputStream().readAllBytes()).strip()) / 1024;
        } catch (IOException | NumberFormatException e) {
            return 0;
        }
    }

    /** What the machine still has for new programs, in megabytes, negative if it is not known. */
    static int free() {
        return LINUX ? machine("MemAvailable:") : -1;
    }

    /** What the network may use at most, in megabytes: the machine, or the container if it is smaller. 0 if it is not known. */
    static int all() {
        int machine = LINUX ? machine("MemTotal:") : ManagementFactory.getOperatingSystemMXBean() instanceof OperatingSystemMXBean system ? (int) (system.getTotalMemorySize() >> 20) : 0;
        return limit() > 0 && limit() < machine ? limit() : Math.max(0, machine);
    }

    private static int machine(String name) {
        try {
            for (String line : Files.readAllLines(Path.of("/proc/meminfo"))) {
                if (line.startsWith(name)) return Integer.parseInt(line.replaceAll("\\D", "")) / 1024;
            }
        } catch (IOException | NumberFormatException ignored) {
        }
        return -1;
    }

    /** What the container may use, in megabytes, 0 without a limit. */
    static int limit() {
        try {
            return (int) (Long.parseLong(Files.readString(Path.of("/sys/fs/cgroup/memory.max")).strip()) >> 20);
        } catch (IOException | NumberFormatException e) {
            return 0;
        }
    }
}
