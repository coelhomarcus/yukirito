package yukirito.daemon;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.FileStore;
import java.nio.file.FileVisitResult;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.SimpleFileVisitor;
import java.nio.file.attribute.BasicFileAttributes;
import java.time.Duration;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/** What the servers take of the machine, now and in the last hour. Nothing of it is written anywhere: it starts empty with this program. */
final class Usage {

    private static final long PAUSE = 5_000, MINUTE = 60_000, DISK_PAUSE = 5 * MINUTE;
    /** How many minutes are kept. */
    static final int KEPT = 60;
    /** The name of all of them together, which no server can have. */
    static final String ALL = "";

    /** @param spent how long its threads have run, in nanoseconds */
    private record Reading(long pid, long spent, long at) {
    }

    /** A minute: the most memory, and the average of the processor. */
    private record Point(long at, int memory, double processor, int count) {
    }

    private final Servers servers;
    private final Memory memory;
    private final int cores;
    private final Map<String, Reading> last = new HashMap<>();
    /** Of the whole machine, in percent. Only of who runs, from the second reading on. */
    private final Map<String, Double> now = new HashMap<>();
    private final Map<String, Deque<Point>> hour = new HashMap<>();
    /** How big the folder of each one is, in megabytes. */
    private final Map<String, Integer> disk = new ConcurrentHashMap<>();

    Usage(Servers servers, Memory memory, int cores) {
        this.servers = servers;
        this.memory = memory;
        this.cores = Math.max(1, cores);
    }

    void start() {
        Thread.ofPlatform().daemon().name("consumo").start(() -> {
            try {
                while (true) {
                    read();
                    Thread.sleep(PAUSE);
                }
            } catch (InterruptedException ignored) {
            }
        });
        Thread.ofPlatform().daemon().name("disco").start(() -> {
            try {
                while (true) {
                    for (Server server : servers.all()) disk.put(server.id, (int) Math.ceilDiv(size(server.folder.root), 1L << 20));
                    Thread.sleep(DISK_PAUSE);
                }
            } catch (InterruptedException ignored) {
            }
        });
    }

    /** In bytes. What goes away while it is counted does not count. */
    static long size(Path folder) {
        long[] total = {0};
        try {
            Files.walkFileTree(folder, new SimpleFileVisitor<>() {
                @Override
                public FileVisitResult visitFile(Path file, BasicFileAttributes attributes) {
                    if (attributes.isRegularFile()) total[0] += attributes.size();
                    return FileVisitResult.CONTINUE;
                }

                @Override
                public FileVisitResult visitFileFailed(Path file, IOException e) {
                    return FileVisitResult.CONTINUE;
                }

                @Override
                public FileVisitResult postVisitDirectory(Path dir, IOException e) {
                    return FileVisitResult.CONTINUE;
                }
            });
        } catch (IOException ignored) {
        }
        return total[0];
    }

    /** In megabytes, null while it was not counted. */
    Integer disk(String id) {
        return disk.get(id);
    }

    /** Counts it again now, after something large changed. */
    void recount(Server server) {
        Thread.startVirtualThread(() -> disk.put(server.id, (int) Math.ceilDiv(size(server.folder.root), 1L << 20)));
    }

    synchronized void forgetAll(String id) {
        disk.remove(id);
        last.remove(id);
        now.remove(id);
        hour.remove(id);
    }

    private void read() {
        long at = System.currentTimeMillis();
        int total = 0;
        double load = 0;
        boolean known = false;
        for (Server server : servers.all()) {
            long pid = server.unit.pid();
            Duration spent = pid == 0 ? null : spent(pid);
            int used = memory.of(pid);
            Double own = note(server.id, spent == null ? 0 : pid, used, spent == null ? 0 : spent.toNanos(), at);
            total += used;
            if (own == null) continue;
            load += own;
            known = true;
        }
        if (known) keep(ALL, at, total, Math.min(100, load));
        else forget(ALL);
        clean(at);
    }

    /** How long the threads of a program have run, null if it is not known. */
    static Duration spent(long pid) {
        Duration known = ProcessHandle.of(pid).flatMap(process -> process.info().totalCpuDuration()).orElse(null);
        if (known != null) return known;
        try { //on a Mac, Java does not tell
            Process process = new ProcessBuilder("ps", "-o", "time=", "-p", String.valueOf(pid)).start();
            return time(new String(process.getInputStream().readAllBytes(), StandardCharsets.US_ASCII).strip());
        } catch (IOException | NumberFormatException e) {
            return null;
        }
    }

    /** Hours, if there are any, minutes and seconds, like 1:02:03 and 75:10.25. */
    static Duration time(String text) {
        double seconds = 0;
        for (String part : text.split(":")) seconds = seconds * 60 + Double.parseDouble(part);
        return Duration.ofMillis(Math.round(seconds * 1000));
    }

    /** One reading of a server, 0 as pid if it is off. @return how much of the processor it took since the one before, null if that is not known */
    synchronized Double note(String name, long pid, int memory, long spent, long at) {
        Reading before = pid == 0 ? last.remove(name) : last.put(name, new Reading(pid, spent, at));
        if (pid == 0 || before == null || before.pid != pid || at <= before.at) {
            now.remove(name);
            return null;
        }
        double load = Math.clamp((spent - before.spent) / 1e4 / (at - before.at) / cores, 0, 100);
        keep(name, at, memory, load);
        return load;
    }

    private synchronized void keep(String name, long at, int memory, double load) {
        now.put(name, load);
        Deque<Point> points = hour.computeIfAbsent(name, key -> new ArrayDeque<>());
        long minute = at - at % MINUTE;
        Point same = points.isEmpty() || points.getLast().at != minute ? new Point(minute, 0, 0, 0) : points.removeLast();
        points.addLast(new Point(minute, Math.max(same.memory, memory), (same.processor * same.count + load) / (same.count + 1), same.count + 1));
    }

    private synchronized void forget(String name) {
        now.remove(name);
    }

    /** Drops what is older than an hour, and who is gone. */
    synchronized void clean(long at) {
        hour.values().forEach(points -> {
            while (!points.isEmpty() && points.getFirst().at <= at - KEPT * MINUTE) points.removeFirst();
        });
        hour.values().removeIf(Deque::isEmpty);
    }

    /** In percent of the whole machine, null if it is not known. */
    synchronized Double processor(String name) {
        Double load = now.get(name);
        return load == null ? null : round(load);
    }

    /** The last hour of a server, or of all of them, minute by minute. The minutes in which it was off are not there. */
    synchronized JsonObject hour(String name) {
        JsonArray points = new JsonArray();
        for (Point point : hour.getOrDefault(name, new ArrayDeque<>())) {
            JsonObject json = new JsonObject();
            json.addProperty("at", point.at);
            json.addProperty("memory", point.memory);
            json.addProperty("processor", round(point.processor));
            points.add(json);
        }
        JsonObject answer = new JsonObject();
        answer.add("hour", points);
        return answer;
    }

    /** What there is to take, in megabytes. What is not known is left out. */
    JsonObject machine(Path data) {
        JsonObject json = new JsonObject();
        json.addProperty("cores", cores);
        Double load = processor(ALL);
        if (load != null) json.addProperty("processor", load);
        int all = Memory.all(), free = Memory.free();
        if (all > 0) json.addProperty("memory", all);
        if (free >= 0) json.addProperty("free", free);
        try {
            FileStore disk = Files.getFileStore(data);
            json.addProperty("disk", disk.getTotalSpace() >> 20);
            json.addProperty("diskFree", disk.getUsableSpace() >> 20);
        } catch (IOException ignored) {
        }
        return json;
    }

    private static double round(double value) {
        return Math.round(value * 10) / 10.0;
    }
}
