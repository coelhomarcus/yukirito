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
import java.nio.file.StandardCopyOption;
import java.nio.file.attribute.BasicFileAttributes;
import java.time.Duration;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

/** What the servers take of the machine and how many play on them, now, minute by minute in the last hour and every ten minutes in the last seven days. */
final class Usage {

    private static final long PAUSE = 5_000, PLAYERS_PAUSE = 10_000, MINUTE = 60_000, DISK_PAUSE = 5 * MINUTE;

    /** How finely it is kept, and for how long. */
    enum Span {
        HOUR(MINUTE, 60 * MINUTE), WEEK(10 * MINUTE, 7 * 24 * 60 * MINUTE);

        final long step, kept;

        Span(long step, long kept) {
            this.step = step;
            this.kept = kept;
        }
    }

    /** The name of all of them together, which no server can have. */
    static final String ALL = "";

    /** @param spent how long its threads have run, in nanoseconds */
    private record Reading(long pid, long spent, long at) {
    }

    /** A minute, or ten: the most memory, the average of the processor, the most players and the fewest ticks in a second. The last two are -1 if they are not known. */
    private record Point(long at, int memory, double processor, int count, int players, double ticks) {

        /** In data/usage, one in each line, after the first letter of its Span. */
        String line() {
            return " " + at / MINUTE + " " + memory + " " + round(processor) + " " + count + " " + players + " " + round(ticks);
        }

        static Point of(String[] line) {
            return new Point(Long.parseLong(line[1]) * MINUTE, Integer.parseInt(line[2]), Double.parseDouble(line[3]), Integer.parseInt(line[4]), Integer.parseInt(line[5]), line.length > 6 ? Double.parseDouble(line[6]) : -1); //the first ones had no ticks
        }
    }

    private final Servers servers;
    private final Memory memory;
    private final int cores;
    private final Map<String, Reading> last = new HashMap<>();
    /** Of the whole machine, in percent. Only of who runs, from the second reading on. */
    private final Map<String, Double> now = new HashMap<>();
    private final Map<Span, Map<String, Deque<Point>>> kept = new EnumMap<>(Span.class);
    /** How many play on each one that is on, as of the last time it was asked. */
    private final Map<String, Query.Answer> players = new ConcurrentHashMap<>();
    private long saved = System.currentTimeMillis();
    /** How big the folder of each one is, in megabytes. */
    private final Map<String, Integer> disk = new ConcurrentHashMap<>();

    Usage(Servers servers, Memory memory, int cores) {
        this.servers = servers;
        this.memory = memory;
        this.cores = Math.max(1, cores);
        for (Span span : Span.values()) kept.put(span, new HashMap<>());
    }

    private Path file(String name) {
        return servers.data().resolve("usage").resolve((name.isEmpty() ? "all" : name) + ".txt");
    }

    /** What was kept by the time before. Whatever can't be read is left out. */
    synchronized void recall() {
        List<String> names = new ArrayList<>(servers.all().stream().map(server -> server.id).toList());
        names.add(ALL);
        for (String name : names) {
            if (!Files.exists(file(name))) continue;
            try {
                for (String text : Files.readAllLines(file(name))) {
                    String[] line = text.split(" ");
                    Point point = Point.of(line);
                    for (Span span : Span.values()) if (span.name().startsWith(line[0])) kept.get(span).computeIfAbsent(name, key -> new ArrayDeque<>()).addLast(point);
                }
            } catch (IOException | RuntimeException e) {
                System.err.println("O histórico de " + (name.isEmpty() ? "todos" : name) + " não foi lido inteiro: " + e.getMessage());
            }
        }
        clean(System.currentTimeMillis());
    }

    /** All of it again, whole or not at all: it is small. */
    synchronized void save() {
        Set<String> names = new HashSet<>();
        kept.values().forEach(each -> names.addAll(each.keySet()));
        for (String name : names) {
            StringBuilder text = new StringBuilder();
            kept.forEach((span, each) -> each.getOrDefault(name, new ArrayDeque<>()).forEach(point -> text.append(span.name().charAt(0)).append(point.line()).append('\n')));
            Path file = file(name), fresh = file.resolveSibling(file.getFileName() + ".novo");
            try {
                Files.writeString(fresh, text);
                Files.move(fresh, file, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
            } catch (IOException e) {
                System.err.println("O histórico não foi salvo: " + e.getMessage());
                return;
            }
        }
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
        Thread.ofPlatform().daemon().name("jogadores").start(() -> {
            try {
                while (true) {
                    for (Server server : servers.all()) count(server);
                    Thread.sleep(PLAYERS_PAUSE);
                }
            } catch (InterruptedException ignored) {
            }
        });
        Thread.ofPlatform().daemon().name("disco").start(() -> {
            try {
                while (true) {
                    for (Server server : servers.all()) disk.put(server.id, (int) Math.ceilDiv(size(server.folder.root), 1L << 20));
                    try {
                        FileStore store = Files.getFileStore(servers.data());
                        servers.notices().disk(store.getUsableSpace() >> 20, store.getTotalSpace() >> 20);
                    } catch (IOException ignored) {
                    }
                    Thread.sleep(DISK_PAUSE);
                }
            } catch (InterruptedException ignored) {
            }
        });
    }

    private void count(Server server) {
        try {
            if (server.unit.state() == Unit.State.ON && !servers.software(server.read(one -> one.software)).isProxy()) {
                players.put(server.id, Query.ask(server.query()));
                return;
            }
        } catch (IOException ignored) { //its jar may not even be of Minecraft
        }
        players.remove(server.id);
    }

    /** Who was on a few seconds ago, null if it is not known. */
    Query.Answer players(String id) {
        return players.get(id);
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
        players.remove(id);
        kept.values().forEach(each -> each.remove(id));
        try {
            Files.deleteIfExists(file(id));
        } catch (IOException e) {
            System.err.println("Sobrou o histórico de um servidor apagado: " + e.getMessage());
        }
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
            Double own = note(server.id, spent == null ? 0 : pid, used, spent == null ? 0 : spent.toNanos(), server.unit.tick(), at);
            total += used;
            if (own == null) continue;
            load += own;
            known = true;
        }
        if (known) keep(ALL, at, total, Math.min(100, load), -1);
        else forget(ALL);
        clean(at);
        if (at - saved < Span.WEEK.step) return;
        saved = at;
        save();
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

    /** One reading of a server, 0 as pid if it is off. @param tick how long one takes, in milliseconds, or 0 @return how much of the processor it took since the one before, null if that is not known */
    synchronized Double note(String name, long pid, int memory, long spent, double tick, long at) {
        Reading before = pid == 0 ? last.remove(name) : last.put(name, new Reading(pid, spent, at));
        if (pid == 0 || before == null || before.pid != pid || at <= before.at) {
            now.remove(name);
            return null;
        }
        double load = Math.clamp((spent - before.spent) / 1e4 / (at - before.at) / cores, 0, 100);
        keep(name, at, memory, load, tick > 0 ? Ticks.perSecond(tick) : -1);
        return load;
    }

    private synchronized void keep(String name, long at, int memory, double load, double ticks) {
        now.put(name, load);
        Query.Answer own = players.get(name);
        int playing = !name.equals(ALL) ? own == null ? -1 : own.count() : players.isEmpty() ? -1 : players.values().stream().mapToInt(Query.Answer::count).sum();
        kept.forEach((span, each) -> {
            Deque<Point> points = each.computeIfAbsent(name, key -> new ArrayDeque<>());
            long from = at - at % span.step;
            Point same = points.isEmpty() || points.getLast().at != from ? new Point(from, 0, 0, 0, -1, -1) : points.removeLast();
            points.addLast(new Point(from, Math.max(same.memory, memory), (same.processor * same.count + load) / (same.count + 1), same.count + 1, Math.max(same.players, playing), same.ticks < 0 || ticks >= 0 && ticks < same.ticks ? ticks : same.ticks));
        });
    }

    private synchronized void forget(String name) {
        now.remove(name);
    }

    /** Drops what is too old. */
    synchronized void clean(long at) {
        kept.forEach((span, each) -> {
            each.values().forEach(points -> {
                while (!points.isEmpty() && points.getFirst().at <= at - span.kept) points.removeFirst();
            });
            each.values().removeIf(Deque::isEmpty);
        });
    }

    /** In percent of the whole machine, null if it is not known. */
    synchronized Double processor(String name) {
        Double load = now.get(name);
        return load == null ? null : round(load);
    }

    /** How it was with a server, or with all of them. The times in which it was off are not there. */
    synchronized JsonObject tell(String name, Span span) {
        JsonArray points = new JsonArray();
        for (Point point : kept.get(span).getOrDefault(name, new ArrayDeque<>())) {
            JsonObject json = new JsonObject();
            json.addProperty("at", point.at);
            json.addProperty("memory", point.memory);
            json.addProperty("processor", round(point.processor));
            if (point.players >= 0) json.addProperty("players", point.players);
            if (point.ticks >= 0) json.addProperty("tps", round(point.ticks));
            points.add(json);
        }
        JsonObject answer = new JsonObject();
        answer.add("points", points);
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
