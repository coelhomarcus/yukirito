package yukirito.daemon;

import com.google.gson.Gson;
import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.google.gson.JsonParseException;
import com.google.gson.JsonParser;

import java.io.IOException;
import java.io.OutputStream;
import java.nio.file.DirectoryStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Pattern;

/** Copies of the whole folder of a server, each one a .zip, with a .json next to it for its name and its lock. */
final class Backups {

    /** @param at when it was made @param title what somebody called it, or empty */
    private record Backup(String name, long at, long size, String title, boolean locked) {
    }

    /** What the server ran when it was made, without which its files may not even start. */
    private record Program(String version, String build, int needs, List<String> launch, Definition.Pack pack, Definition.Origin origin, Placed placed) {
        static Program of(Server server) throws IOException {
            Placed placed = server.placed();
            return server.read(one -> new Program(one.version, one.build, one.needs, List.copyOf(one.launch), one.pack, one.origin, one.origin == null ? null : placed));
        }
    }

    /** Those with a lock are not counted. */
    static final int KEPT = 10;
    private static final int LONGEST_TITLE = 60;
    private static final String NAME = "\\d{4}-\\d{2}-\\d{2}_\\d{2}-\\d{2}-\\d{2}";
    private static final long LEAST_DISK = 1L << 30, SAVE_PATIENCE = 60_000;
    private static final Gson GSON = new Gson();
    private static final Pattern SAVED = Pattern.compile("Saved the (game|world)");

    private final Servers servers;
    /** Of those being made, how many megabytes were read. */
    private final Map<String, Integer> making = new ConcurrentHashMap<>();
    /** Why the last one failed. */
    private final Map<String, String> errors = new ConcurrentHashMap<>();

    Backups(Servers servers) {
        this.servers = servers;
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
            list.add(json);
        }
        JsonObject answer = new JsonObject();
        answer.add("backups", list);
        answer.addProperty("kept", KEPT);
        Integer read = making.get(server.id);
        if (read != null) answer.addProperty("making", read);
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

    /** Begins one and answers at once. */
    void begin(Server server, String title, boolean locked) {
        reserve(server);
        Thread.startVirtualThread(() -> {
            try {
                make(server, title, locked);
            } catch (IOException e) {
                System.err.println("O backup de " + server.id + " falhou: " + e.getMessage());
            }
        });
    }

    /** Makes one and waits for it. */
    void makeNow(Server server, String title) throws IOException {
        reserve(server);
        make(server, title, false);
    }

    /** For who already holds the server. @return its name */
    String makeHeld(Server server, String title) throws IOException {
        if (making.putIfAbsent(server.id, 0) != null) throw new IllegalArgumentException("Já tem um backup sendo feito.");
        errors.remove(server.id);
        return make(server, title.length() > LONGEST_TITLE ? title.substring(0, LONGEST_TITLE) : title, false);
    }

    private void reserve(Server server) {
        if (server.read(one -> one.install) != Definition.Install.READY) throw new IllegalArgumentException("O servidor não está instalado.");
        if (server.busy() != null) throw new IllegalArgumentException(server.busy() + ". Espere acabar.");
        if (making.putIfAbsent(server.id, 0) != null) throw new IllegalArgumentException("Já tem um backup sendo feito.");
        errors.remove(server.id);
    }

    private String make(Server server, String title, boolean locked) throws IOException {
        Path folder = servers.backups(server), file = null;
        boolean paused = false;
        try {
            Files.createDirectories(folder);
            Identity.permit(folder, "rwx------");
            LocalDateTime now = LocalDateTime.now();
            while (Files.exists(folder.resolve(called(now) + ".zip"))) now = now.plusSeconds(1); //two in the same second, or the clock went back
            String name = called(now);
            file = folder.resolve(name + ".fazendo");
            if (server.unit.state() == Unit.State.ON && !servers.software(server.read(one -> one.software)).isProxy()) {
                paused = true;
                flush(server);
            }
            try (Sqlite.Copies copies = server.unit.state() == Unit.State.OFF ? Sqlite.Copies.NONE : Sqlite.copy(server, servers.copies(), LEAST_DISK);
                 OutputStream output = Files.newOutputStream(file)) {
                long[] checked = {0};
                Zips.make(server.folder, List.of(""), output, read -> {
                    int megabytes = (int) (read >> 20);
                    making.put(server.id, megabytes);
                    if (megabytes < checked[0] + 64) return;
                    checked[0] = megabytes;
                    if (folder.toFile().getUsableSpace() < LEAST_DISK) throw new IllegalStateException("O disco está cheio.");
                }, copies);
            }
            label(server, name, title, locked, Program.of(server));
            Files.move(file, folder.resolve(name + ".zip"), StandardCopyOption.ATOMIC_MOVE);
            tidy(server);
            return name;
        } catch (IOException | IllegalStateException e) {
            errors.put(server.id, e instanceof IllegalStateException ? e.getMessage() : "O último backup falhou: " + e.getMessage());
            servers.notices().backupFailed(server.name(), e.getMessage());
            throw e instanceof IOException io ? io : new IOException(e.getMessage());
        } finally {
            if (paused) server.unit.command("save-on");
            if (file != null) Files.deleteIfExists(file);
            making.remove(server.id);
        }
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

    private void tidy(Server server) throws IOException {
        List<Backup> free = all(server).stream().filter(backup -> !backup.locked).toList();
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

    /** The folder becomes exactly what it was. The one of now only goes away when the other is whole. */
    void restore(Server server, String name) throws IOException {
        restore(server, name, () -> { });
    }

    private void restore(Server server, String name, Runnable after) throws IOException {
        Path file = file(server, name);
        if (making.containsKey(server.id)) throw new IllegalArgumentException("Espere o backup que está sendo feito.");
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
        try {
            Files.createDirectory(fresh);
            Zips.Limits limits = Zips.Limits.of(servers.data());
            Zips.extract(Files.newInputStream(file), fresh, new Zips.Limits(limits.bytes(), Integer.MAX_VALUE, Integer.MAX_VALUE));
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
