package yukirito.daemon;

import com.google.gson.Gson;
import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.google.gson.JsonParseException;
import com.google.gson.JsonParser;

import java.io.FilterInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.file.DirectoryStream;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.attribute.FileTime;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.LongConsumer;
import java.util.regex.Pattern;

/** Copies of the whole folder of a server, or only of its worlds, each one a .zip, with a .json next to it for its name and its lock. */
final class Backups {

    /** @param at when it was made @param title what somebody called it, or empty */
    private record Backup(String name, long at, long size, String title, boolean locked) {
        boolean world() {
            return isWorld(name);
        }
    }

    /** What the server ran when it was made, without which its files may not even start. */
    private record Program(String version, String build, String pinned, int needs, List<String> launch, Definition.Pack pack, Definition.Origin origin, Placed placed) {
        static Program of(Server server) throws IOException {
            Placed placed = server.placed();
            return server.read(one -> new Program(one.version, one.build, one.pinned, one.needs, List.copyOf(one.launch), one.pack, one.origin, one.origin == null ? null : placed));
        }
    }

    /** Of each kind. Those with a lock are not counted. */
    static final int KEPT = 10;
    private static final int LONGEST_TITLE = 60;
    /** At the end of the name of one that only has the worlds, so that it is never taken for the whole folder. */
    private static final String WORLD = "_world";
    private static final String NAME = "\\d{4}-\\d{2}-\\d{2}_\\d{2}-\\d{2}-\\d{2}(" + WORLD + ")?";
    private static final long LEAST_DISK = 1L << 30, SAVE_PATIENCE = 60_000;
    private static final Gson GSON = new Gson();
    private static final Pattern SAVED = Pattern.compile("Saved the (game|world)");

    private final Servers servers;
    /** Of those being made, how many megabytes were read. */
    private final Map<String, Integer> making = new ConcurrentHashMap<>();
    /** Those another server is being made from. */
    private final Set<String> copying = ConcurrentHashMap.newKeySet();
    /** Those that are being exported. */
    private final Set<String> exporting = ConcurrentHashMap.newKeySet();
    /** Why the last one failed. */
    private final Map<String, String> errors = new ConcurrentHashMap<>();

    Backups(Servers servers) {
        this.servers = servers;
        servers.backups(this);
    }

    private static boolean isWorld(String name) {
        return name.endsWith(WORLD);
    }

    JsonObject list(Server server) throws IOException {
        JsonArray list = new JsonArray();
        for (Backup backup : all(server)) {
            JsonObject json = new JsonObject();
            json.addProperty("name", backup.name);
            json.addProperty("at", backup.at);
            json.addProperty("size", backup.size);
            json.addProperty("title", backup.title);
            json.addProperty("locked", backup.locked);
            if (backup.world()) json.addProperty("world", true);
            list.add(json);
        }
        JsonObject answer = new JsonObject();
        answer.add("backups", list);
        answer.addProperty("kept", KEPT);
        Integer read = making.get(server.id);
        if (read != null) answer.addProperty("making", read);
        if (copying.contains(server.id)) answer.addProperty("copying", true);
        if (exporting.contains(server.id)) answer.addProperty("exporting", true);
        if (errors.containsKey(server.id)) answer.addProperty("error", errors.get(server.id));
        if (server.busy() != null) answer.addProperty("busy", server.busy());
        return answer;
    }

    /** Newest first. */
    private List<Backup> all(Server server) throws IOException {
        List<Backup> found = new ArrayList<>();
        Path folder = servers.backups(server);
        if (!Files.isDirectory(folder)) return found;
        try (DirectoryStream<Path> files = Files.newDirectoryStream(folder, "*.zip")) {
            for (Path file : files) {
                String name = file.getFileName().toString().replaceFirst("\\.zip$", "");
                if (!name.matches(NAME)) continue;
                String title = "";
                boolean locked = false;
                try {
                    JsonObject label = JsonParser.parseString(Files.readString(folder.resolve(name + ".json"))).getAsJsonObject();
                    title = label.get("title").getAsString();
                    locked = label.get("locked").getAsBoolean();
                } catch (IOException | JsonParseException | IllegalStateException | NullPointerException ignored) { //without a name
                }
                found.add(new Backup(name, Files.getLastModifiedTime(file).toMillis(), Files.size(file), title, locked));
            }
        }
        found.sort(Comparator.comparing(Backup::name).reversed());
        return found;
    }

    /** The file, if it is one of them. */
    Path file(Server server, String name) {
        Path file = name.matches(NAME) ? servers.backups(server).resolve(name + ".zip") : null;
        if (file == null || !Files.isRegularFile(file)) throw new IllegalArgumentException("Este backup não existe mais.");
        return file;
    }

    /** Begins one and answers at once. @param world if it is only of the worlds */
    void begin(Server server, String title, boolean locked, boolean world) {
        reserve(server);
        Thread.startVirtualThread(() -> {
            try {
                make(server, title, locked, world);
            } catch (IOException e) {
                System.err.println("O backup de " + server.id + " falhou: " + e.getMessage());
            }
        });
    }

    /** Makes one and waits for it. */
    void makeNow(Server server, String title, boolean world) throws IOException {
        reserve(server);
        make(server, title, false, world);
    }

    /** For who already holds the server. @return its name */
    String makeHeld(Server server, String title) throws IOException {
        if (making.putIfAbsent(server.id, 0) != null) throw busy(server);
        errors.remove(server.id);
        return make(server, title.length() > LONGEST_TITLE ? title.substring(0, LONGEST_TITLE) : title, false, false);
    }

    private void reserve(Server server) {
        check(server);
        if (making.putIfAbsent(server.id, 0) != null) throw busy(server);
        errors.remove(server.id);
    }

    private static void check(Server server) {
        if (server.read(one -> one.install) != Definition.Install.READY) throw new IllegalArgumentException("O servidor não está instalado.");
        if (server.busy() != null) throw new IllegalArgumentException(server.busy() + ". Espere acabar.");
    }

    private IllegalArgumentException busy(Server server) {
        return new IllegalArgumentException(copying.contains(server.id) ? "Ele está sendo duplicado. Espere acabar." : exporting.contains(server.id) ? "Ele está sendo exportado. Espere acabar." : "Já tem um backup sendo feito.");
    }

    private String make(Server server, String title, boolean locked, boolean world) throws IOException {
        Path folder = servers.backups(server), file = null;
        boolean paused = false;
        try {
            List<String> what = world ? Worlds.folders(server.folder) : List.of("");
            if (what.isEmpty()) throw new IllegalStateException("Ainda não tem mundo: ele é feito na primeira vez que o servidor liga.");
            Files.createDirectories(folder);
            Identity.permit(folder, "rwx------");
            LocalDateTime now = LocalDateTime.now();
            while (Files.exists(folder.resolve(called(now) + ".zip")) || Files.exists(folder.resolve(called(now) + WORLD + ".zip"))) now = now.plusSeconds(1); //two in the same second, or the clock went back
            String name = called(now) + (world ? WORLD : "");
            file = folder.resolve(name + ".fazendo");
            paused = pause(server);
            try (Sqlite.Copies copies = databases(server);
                 OutputStream output = Files.newOutputStream(file)) {
                Zips.make(server.folder, what, output, watch(server, folder), copies, Map.of());
            }
            label(server, name, title, locked, Program.of(server));
            Files.move(file, folder.resolve(name + ".zip"), StandardCopyOption.ATOMIC_MOVE);
            tidy(server, world);
            return name;
        } catch (IOException | IllegalStateException | IllegalArgumentException e) {
            errors.put(server.id, !(e instanceof IOException) ? e.getMessage() : "O último backup falhou: " + e.getMessage());
            servers.notices().backupFailed(server.name(), e.getMessage());
            throw e instanceof IOException io ? io : new IOException(e.getMessage());
        } finally {
            if (paused) server.unit.command("save-on");
            if (file != null) Files.deleteIfExists(file);
            making.remove(server.id);
        }
    }

    /** Keeps how much was already read, and stops before the disk is full. */
    private LongConsumer watch(Server server, Path folder) {
        long[] checked = {0};
        return read -> {
            int megabytes = (int) (read >> 20);
            making.put(server.id, megabytes);
            if (megabytes < checked[0] + 64) return;
            checked[0] = megabytes;
            if (folder.toFile().getUsableSpace() < LEAST_DISK) throw new IllegalStateException("O disco está cheio.");
        };
    }

    // ---- everything of a server, for the Exports

    /** Nothing else is made of it until releaseExport. */
    void reserveExport(Server server) {
        reserve(server);
        exporting.add(server.id);
    }

    void releaseExport(Server server) {
        exporting.remove(server.id);
        making.remove(server.id);
    }

    /** How much was already read, in megabytes, null if it isn't being exported. */
    Integer exporting(Server server) {
        return exporting.contains(server.id) ? making.get(server.id) : null;
    }

    /** The same as in a backup of everything. @param more what goes with it at the root, by its name */
    void export(Server server, Path file, Map<String, Path> more) throws IOException {
        boolean paused = pause(server);
        try (Sqlite.Copies copies = databases(server); OutputStream output = Files.newOutputStream(file)) {
            Zips.make(server.folder, List.of(""), output, watch(server, file.getParent()), copies, more);
        } finally {
            if (paused) server.unit.command("save-on");
        }
    }

    /** The world stays as it is while it is read. @return if save-on has to come later */
    private boolean pause(Server server) {
        if (server.unit.state() != Unit.State.ON || servers.software(server.read(one -> one.software)).isProxy()) return false;
        flush(server);
        return true;
    }

    private Sqlite.Copies databases(Server server) throws IOException {
        return server.unit.state() == Unit.State.OFF ? Sqlite.Copies.NONE : Sqlite.copy(server, servers.copies(), LEAST_DISK);
    }

    private static String called(LocalDateTime at) {
        return DateTimeFormatter.ofPattern("yyyy-MM-dd_HH-mm-ss").format(at);
    }

    /** Everything goes to the disk, and nothing else is written until save-on. */
    private static void flush(Server server) {
        long from = server.console.next();
        server.unit.command("save-off");
        server.unit.command("save-all flush");
        try {
            for (long end = System.currentTimeMillis() + SAVE_PATIENCE; System.currentTimeMillis() < end && server.unit.state() == Unit.State.ON; ) {
                Console.Page page = server.console.after(from, 1000);
                if (page.lines().stream().anyMatch(line -> SAVED.matcher(line).find())) return;
                from = page.next();
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }

    private void tidy(Server server, boolean world) throws IOException {
        List<Backup> free = all(server).stream().filter(backup -> !backup.locked && backup.world() == world).toList();
        for (Backup old : free.subList(Math.min(KEPT, free.size()), free.size())) remove(server, old.name);
    }

    private void remove(Server server, String name) throws IOException {
        Files.deleteIfExists(servers.backups(server).resolve(name + ".zip"));
        Files.deleteIfExists(servers.backups(server).resolve(name + ".json"));
    }

    void delete(Server server, String name) throws IOException {
        file(server, name);
        if (server.read(one -> one.undo).equals(name)) throw new IllegalArgumentException("O servidor pode precisar deste backup agora: ele está sendo atualizado.");
        if (all(server).stream().anyMatch(backup -> backup.name.equals(name) && backup.locked)) throw new IllegalArgumentException("Este backup está protegido. Permita apagar antes de apagar.");
        remove(server, name);
    }

    void relabel(Server server, String name, String title, boolean locked) throws IOException {
        file(server, name);
        label(server, name, title, locked, program(server, name));
    }

    /** Null in one made before this was kept. */
    private Program program(Server server, String name) {
        try {
            JsonObject label = JsonParser.parseString(Files.readString(servers.backups(server).resolve(name + ".json"))).getAsJsonObject();
            return label.has("program") ? GSON.fromJson(label.get("program"), Program.class) : null;
        } catch (IOException | JsonParseException | IllegalStateException e) {
            return null;
        }
    }

    /** Before the program changes for the first time, those that don't say which one they had are of this one. */
    void stamp(Server server) throws IOException {
        for (Backup backup : all(server)) if (program(server, backup.name) == null) label(server, backup.name, backup.title, backup.locked, Program.of(server));
    }

    private void label(Server server, String name, String given, boolean locked, Program program) throws IOException {
        String title = given.replaceAll("\\p{Cntrl}", " ").strip();
        if (title.length() > LONGEST_TITLE) throw new IllegalArgumentException("O nome passa de " + LONGEST_TITLE + " letras.");
        JsonObject label = new JsonObject();
        label.addProperty("title", title);
        label.addProperty("locked", locked);
        if (program != null) label.add("program", GSON.toJsonTree(program));
        Files.writeString(servers.backups(server).resolve(name + ".json"), label.toString());
    }

    /** The folder becomes exactly what it was, or only the worlds in one of them. What there is now only goes away when the other is whole. */
    void restore(Server server, String name) throws IOException {
        restore(server, name, () -> { });
    }

    private void restore(Server server, String name, Runnable after) throws IOException {
        file(server, name);
        if (isWorld(name)) checkWorld(server, name);
        if (making.containsKey(server.id)) throw busy(server);
        server.hold("Restaurando um backup");
        errors.remove(server.id);
        server.console.add("[yukirito] Restaurando o backup de " + name.replace('_', ' ') + ".");
        Thread.startVirtualThread(() -> {
            try {
                bring(server, name);
                server.console.add("[yukirito] Backup restaurado.");
            } catch (IOException | RuntimeException e) {
                errors.put(server.id, "O backup não foi restaurado, e nada mudou: " + e.getMessage());
                server.console.add("[yukirito] O backup não foi restaurado: " + e.getMessage());
            } finally {
                server.release();
                servers.usage().recount(server);
            }
            after.run();
        });
    }

    /** For who already holds the server. If it throws, nothing changed. */
    void bring(Server server, String name) throws IOException {
        Path file = file(server, name), fresh = server.folder.temporary(), old = server.folder.temporary();
        Program program = program(server, name);
        if (isWorld(name)) {
            bringWorlds(server, file, fresh, old);
            return;
        }
        try {
            Files.createDirectory(fresh);
            open(Files.newInputStream(file), fresh);
            Identity.permit(fresh, "rwx------");
            Identity.own(fresh, server.read(one -> one.user));
            server.forgetOptions(); //what comes back is what counts
            Files.move(server.folder.root, old);
            try {
                Files.move(fresh, server.folder.root);
            } catch (IOException e) {
                Files.move(old, server.folder.root);
                throw e;
            }
            boolean same = program != null && program.origin != null && server.read(one -> one.origin != null && one.origin.project().equals(program.origin.project()));
            if (same) server.placed(program.placed);
            server.change(one -> {
                one.undo = "";
                if (program == null) return;
                one.version = program.version;
                one.build = program.build;
                one.pinned = program.pinned == null ? "" : program.pinned;
                one.needs = program.needs;
                one.launch = new ArrayList<>(program.launch);
                one.pack = program.pack;
                if (!same) return;
                one.follow(program.origin.wish());
                one.origin = program.origin;
            });
        } finally {
            try {
                Folder.erase(fresh);
                Folder.erase(old);
            } catch (IOException e) {
                System.err.println("Sobrou uma pasta temporária: " + e.getMessage());
            }
        }
    }

    /** A world opened by a newer Minecraft doesn't go back to an older one. */
    private void checkWorld(Server server, String name) {
        Program program = program(server, name);
        String now = server.read(one -> one.version);
        if (program == null || program.version.isEmpty() || now.isEmpty() || Versions.ORDER.compare(program.version, now) <= 0) return;
        throw new IllegalArgumentException("Este mundo é do Minecraft " + program.version + ", e o servidor está no " + now + ": um mundo não volta para um Minecraft mais velho.");
    }

    /** Only the worlds that are in it change place with those of now. The rest of the folder stays. */
    private void bringWorlds(Server server, Path file, Path fresh, Path old) throws IOException {
        List<String> placed = new ArrayList<>(), aside = new ArrayList<>();
        Path root = server.folder.root;
        try {
            Files.createDirectory(fresh);
            Files.createDirectory(old);
            open(Files.newInputStream(file), fresh);
            Identity.permit(fresh, "rwx------");
            Identity.own(fresh, server.read(one -> one.user));
            List<String> names = new ArrayList<>();
            try (DirectoryStream<Path> all = Files.newDirectoryStream(fresh)) {
                for (Path one : all) names.add(one.getFileName().toString());
            }
            try {
                for (String name : names) {
                    if (Files.exists(root.resolve(name), LinkOption.NOFOLLOW_LINKS)) {
                        Files.move(root.resolve(name), old.resolve(name));
                        aside.add(name);
                    }
                    Files.move(fresh.resolve(name), root.resolve(name));
                    placed.add(name);
                }
            } catch (IOException e) {
                for (String name : placed) Files.move(root.resolve(name), fresh.resolve(name));
                for (String name : aside) Files.move(old.resolve(name), root.resolve(name));
                throw e;
            }
            String main = Worlds.main(server.folder).split("/")[0];
            if (!names.contains(main)) server.say("O servidor usa agora o mundo " + main + ", que não está neste backup. Para abrir o do backup, mude level-name no server.properties.");
        } finally {
            try {
                Folder.erase(fresh);
                Folder.erase(old);
            } catch (IOException e) {
                System.err.println("Sobrou uma pasta temporária: " + e.getMessage());
            }
        }
    }

    /** One of ours, which has as much as the server had. */
    private void open(InputStream zip, Path target) throws IOException {
        Zips.Limits limits = Zips.Limits.of(servers.data());
        Zips.extract(zip, target, new Zips.Limits(limits.bytes(), Integer.MAX_VALUE, Integer.MAX_VALUE));
    }

    // ---- one server made from another

    /** @param name empty for how it is now */
    void checkCopy(Server from, String name) {
        check(from);
        if (making.containsKey(from.id)) throw busy(from);
        if (name.isEmpty()) return;
        file(from, name);
        if (isWorld(name)) throw new IllegalArgumentException("Este backup só tem o mundo: para criar um servidor, escolha um de tudo.");
    }

    /** The files of one server into another that is being installed. The first may stay on. */
    void copy(Server to, Definition.Copy copy, Downloads.Watcher watcher) throws IOException {
        Server from = servers.get(copy.server());
        String name = copy.backup();
        checkCopy(from, name);
        if (making.putIfAbsent(from.id, 0) != null) throw busy(from);
        copying.add(from.id);
        Path fresh = to.folder.temporary();
        boolean paused = false;
        try {
            Program program = name.isEmpty() ? null : program(from, name);
            Files.createDirectory(fresh);
            if (name.isEmpty()) {
                paused = pause(from);
                Integer disk = servers.usage().disk(from.id);
                try (Sqlite.Copies copies = databases(from)) {
                    copy(from, copies, fresh, read -> {
                        making.put(from.id, (int) (read >> 20));
                        watcher.at(read, disk == null ? 0 : Math.max(read, (long) disk << 20));
                    });
                }
            } else {
                Path file = file(from, name);
                long size = Files.size(file);
                long[] read = {0};
                open(new FilterInputStream(Files.newInputStream(file)) {
                    @Override
                    public int read(byte[] bytes, int start, int length) throws IOException {
                        int count = super.read(bytes, start, length);
                        if (count > 0) watcher.at(read[0] += count, size);
                        return count;
                    }
                }, fresh);
            }
            Identity.permit(fresh, "rwx------");
            Identity.own(fresh, to.read(one -> one.user));
            Folder.erase(to.folder.root);
            Files.move(fresh, to.folder.root);
            to.change(one -> {
                one.copy = null;
                if (program == null) return;
                one.version = program.version;
                one.build = program.build;
                one.pinned = program.pinned == null ? "" : program.pinned;
                one.needs = program.needs;
                one.launch = new ArrayList<>(program.launch);
                one.pack = program.pack;
                one.options.clear();
            });
        } finally {
            if (paused) from.unit.command("save-on");
            copying.remove(from.id);
            making.remove(from.id);
            Folder.erase(fresh);
        }
    }

    private void copy(Server from, Sqlite.Copies copies, Path target, LongConsumer progress) throws IOException {
        long[] total = {0, 0};
        byte[] buffer = new byte[1 << 16];
        from.folder.walk("", (inside, entry, content) -> {
            Path file = target.resolve(inside);
            if (entry.folder()) {
                Files.createDirectories(file);
                return;
            }
            if (copies.leavesOut(inside)) return;
            Files.createDirectories(file.getParent());
            try (InputStream copy = copies.open(inside); OutputStream output = Files.newOutputStream(file)) {
                InputStream source = copy == null ? content : copy;
                for (int count; (count = source.read(buffer)) > 0; ) {
                    if (Thread.currentThread().isInterrupted()) throw new IOException("parou no meio");
                    output.write(buffer, 0, count);
                    progress.accept(total[0] += count);
                    if (total[0] < total[1] + (64 << 20)) continue;
                    total[1] = total[0];
                    if (target.toFile().getUsableSpace() < LEAST_DISK) throw new IOException("o disco está cheio");
                }
            }
            Files.setLastModifiedTime(file, FileTime.fromMillis(entry.modified()));
        });
    }

    /** Those that were being changed when the daemon stopped go back to what they were, and to being on if they were. */
    void recover() {
        for (Server server : servers.all()) {
            String name = server.read(one -> one.undo);
            boolean paused = server.read(one -> one.paused);
            try {
                if (paused) server.change(one -> {
                    one.paused = false;
                    one.wanted = one.undo.isEmpty(); //as any other that was on, or only after going back
                });
                if (name.isEmpty()) continue;
                restore(server, name, () -> {
                    try {
                        if (paused) server.turn("start");
                    } catch (IOException | IllegalArgumentException e) {
                        server.say("Não ligou de novo: " + e.getMessage());
                    }
                });
            } catch (IOException | IllegalArgumentException e) {
                server.console.add("[yukirito] A troca de versão parou no meio, e não deu para voltar ao backup: " + e.getMessage());
            }
        }
    }

    boolean isMaking(Server server) {
        return making.containsKey(server.id);
    }
}
