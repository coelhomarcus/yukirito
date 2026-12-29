package yukirito.daemon;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParseException;
import com.google.gson.JsonParser;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.DirectoryStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** A whole server in a single .zip, to be taken to another place: its folder, as in a backup, and a file with what is kept of it out of there. The Imports read it back. */
final class Exports {

    /** At the root of the .zip: what isn't in the folder of the server, and the modpack that somebody sent, which is in no catalogue. */
    static final String MANIFEST = "yukirito-server.json", PACK = "yukirito-modpack.mrpack";
    private static final int FORMAT = 1, LONGEST_NAME = 40;
    /** After this it goes away: it takes as much of the disk as a backup. */
    private static final long KEPT = 24 * 3_600_000;
    /** Where the id of a release is, in the address of its file. */
    private static final Pattern RELEASE = Pattern.compile("https://cdn\\.modrinth\\.com/data/[A-Za-z0-9]{8}/versions/([A-Za-z0-9]{8})/[^/]+");

    private final Servers servers;
    private final Path folder;
    /** Why the last one of each server failed. */
    private final Map<String, String> errors = new ConcurrentHashMap<>();

    Exports(Servers servers) {
        this.servers = servers;
        folder = servers.data().resolve("exports");
    }

    // ---- making one

    JsonObject status(Server server) throws IOException {
        JsonObject json = new JsonObject();
        Integer making = servers.backups().exporting(server);
        if (making != null) json.addProperty("making", making);
        if (server.busy() != null) json.addProperty("busy", server.busy());
        String error = errors.get(server.id);
        if (error != null) json.addProperty("error", error);
        Path file = folder.resolve(server.id + ".zip");
        if (making == null && Files.isRegularFile(file)) {
            json.addProperty("at", Files.getLastModifiedTime(file).toMillis());
            json.addProperty("size", Files.size(file));
            json.addProperty("until", Files.getLastModifiedTime(file).toMillis() + KEPT);
        }
        return json;
    }

    /** The last one that was made. */
    Path file(Server server) {
        Path file = folder.resolve(server.id + ".zip");
        if (!Files.isRegularFile(file)) throw new IllegalArgumentException("Este arquivo não está mais aqui: exporte de novo.");
        return file;
    }

    /** Begins one, in the place of the last, and answers at once. @param variables if the ones of the server go too, which may have passwords */
    void begin(Server server, boolean variables) {
        servers.backups().reserveExport(server);
        errors.remove(server.id);
        Thread.startVirtualThread(() -> {
            Path fresh = folder.resolve(server.id + ".fazendo"), about = null;
            try {
                Files.deleteIfExists(folder.resolve(server.id + ".zip"));
                about = Files.createTempFile(servers.temporary(), "sobre", ".json");
                Files.writeString(about, tell(server, variables).toString());
                Map<String, Path> more = new LinkedHashMap<>(Map.of(MANIFEST, about));
                Definition.Pack pack = server.read(one -> one.pack);
                if (pack != null && OwnPacks.isOwn(pack)) more.put(PACK, servers.packs().file(pack.file().url()));
                servers.backups().export(server, fresh, more);
                Files.move(fresh, folder.resolve(server.id + ".zip"), StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
            } catch (IOException | RuntimeException e) {
                errors.put(server.id, "Não deu para exportar: " + e.getMessage());
            } finally {
                servers.backups().releaseExport(server);
                try {
                    Files.deleteIfExists(fresh);
                    if (about != null) Files.deleteIfExists(about);
                } catch (IOException e) {
                    System.err.println("Sobrou um arquivo de uma exportação: " + e.getMessage());
                }
            }
        });
    }

    void drop(Server server) throws IOException {
        errors.remove(server.id);
        Files.deleteIfExists(folder.resolve(server.id + ".zip"));
    }

    /** Those that are old, and what was left in the middle. */
    void sweep(boolean starting) throws IOException {
        try (DirectoryStream<Path> files = Files.newDirectoryStream(folder)) {
            for (Path file : files) {
                boolean whole = file.toString().endsWith(".zip");
                if (whole ? Files.getLastModifiedTime(file).toMillis() < System.currentTimeMillis() - KEPT : starting) Files.deleteIfExists(file);
            }
        }
    }

    /** Neither who it runs as, nor who accepted the EULA, nor the repository it came from: those are of this machine. */
    private static JsonObject tell(Server server, boolean variables) {
        return server.read(one -> {
            JsonObject json = new JsonObject();
            json.addProperty("format", FORMAT);
            json.addProperty("name", one.name);
            json.addProperty("software", one.software);
            json.addProperty("version", one.version);
            json.addProperty("build", one.build);
            json.addProperty("memory", one.memory);
            json.addProperty("java", one.java);
            json.addProperty("flags", one.flags);
            json.addProperty("again", one.again);
            json.addProperty("internal", one.internal);
            json.addProperty("port", one.port);
            JsonArray extra = new JsonArray(), schedules = new JsonArray();
            one.extra.forEach(each -> {
                JsonObject port = new JsonObject();
                port.addProperty("port", each.port());
                port.addProperty("use", each.use());
                extra.add(port);
            });
            json.add("extra", extra);
            one.schedules.stream().filter(each -> !each.once()).forEach(each -> schedules.add(Agenda.tell(each)));
            json.add("schedules", schedules);
            JsonObject environment = new JsonObject();
            if (variables) one.environment.forEach(environment::addProperty);
            json.add("environment", environment);
            if (one.pack != null) {
                JsonObject pack = new JsonObject();
                pack.addProperty("file", one.pack.file().url());
                pack.addProperty("build", one.pack.build());
                json.add("pack", pack);
            }
            return json;
        });
    }

    // ---- reading one that came

    /**
     * What a .zip says of itself. Anybody may have written it: each part is checked as if it came from the page, and only suggests.
     *
     * @param software empty for one that isn't here
     * @param release of its modpack in the catalogue, or empty
     * @param packBuild of the program that its modpack asks for
     */
    record Sent(String name, String software, String version, String build, int memory, int java, String flags, boolean again, boolean internal, int port, List<Definition.Extra> extra,
                List<Definition.Schedule> schedules, Map<String, String> environment, String release, String packBuild) {
    }

    static Sent read(byte[] file, Set<String> programs) {
        if (file == null) throw broken();
        try {
            JsonObject json = JsonParser.parseString(new String(file, StandardCharsets.UTF_8)).getAsJsonObject();
            if (json.get("format").getAsInt() != FORMAT) throw new IllegalArgumentException("Este servidor foi exportado por uma versão mais nova do painel. Atualize este antes.");
            String software = json.get("software").getAsString();
            List<Definition.Extra> extra = new ArrayList<>();
            for (JsonElement each : json.getAsJsonArray("extra")) extra.add(new Definition.Extra(port(each.getAsJsonObject()), plain(each.getAsJsonObject().get("use").getAsString())));
            List<Definition.Schedule> schedules = new ArrayList<>();
            for (JsonElement each : json.getAsJsonArray("schedules")) schedules.add(Agenda.read(schedules.size() + 1, each.getAsJsonObject()));
            if (extra.size() > Servers.MOST_EXTRA || schedules.size() > Agenda.MOST) throw broken();
            JsonObject pack = json.has("pack") ? json.getAsJsonObject("pack") : null;
            Matcher release = RELEASE.matcher(pack == null ? "" : pack.get("file").getAsString());
            return new Sent(plain(json.get("name").getAsString()), programs.contains(software) ? software : "", version(json, "version"), version(json, "build"), Math.clamp(json.get("memory").getAsInt(), 0, 1 << 24), json.get("java").getAsInt(),
                    Servers.checkFlags(json.get("flags").getAsString()).replaceAll("-XX:On(Error|OutOfMemoryError)=\\S*", "").strip() /* they run a command */, json.get("again").getAsBoolean(), json.get("internal").getAsBoolean(), port(json), extra, schedules, Servers.checkEnvironment(json.getAsJsonObject("environment")),
                    release.matches() ? release.group(1) : "", pack == null ? "" : version(pack, "build"));
        } catch (JsonParseException | IllegalStateException | NullPointerException | ClassCastException | NumberFormatException | UnsupportedOperationException e) {
            throw broken();
        }
    }

    private static IllegalArgumentException broken() {
        return new IllegalArgumentException("O " + MANIFEST + " deste .zip está estragado. Exporte o servidor de novo.");
    }

    private static int port(JsonObject json) {
        int port = json.get("port").getAsInt();
        if (port < 1 || port > 65535) throw broken();
        return port;
    }

    private static String version(JsonObject json, String key) {
        String text = json.get(key).getAsString();
        if (!text.matches("[\\w.+-]{0,60}")) throw broken();
        return text;
    }

    private static String plain(String text) {
        String plain = text.replaceAll("\\p{Cntrl}", " ").strip();
        return plain.length() > LONGEST_NAME ? plain.substring(0, LONGEST_NAME).strip() : plain;
    }
}
