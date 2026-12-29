package yukirito.daemon;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParseException;
import com.google.gson.JsonParser;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.DirectoryStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.attribute.FileTime;
import java.util.Collections;
import java.util.List;
import java.util.stream.Stream;
import java.util.zip.ZipEntry;
import java.util.zip.ZipException;
import java.util.zip.ZipFile;

/** The modpacks that somebody sent instead of choosing one of the catalogue. Each is kept while a server or a backup has it, since installing again and going to another version read it. */
final class OwnPacks {

    /** Where the address of one begins, which nobody can download from. */
    private static final String START = "own:";
    private static final long UNUSED = 6 * 3_600_000;
    private static final int LONGEST_TITLE = 60, LONGEST_VERSION = 40;

    private final Servers servers;
    private final Path folder;

    OwnPacks(Servers servers) {
        this.servers = servers;
        folder = servers.data().resolve("packs");
    }

    static boolean isOwn(Definition.Pack pack) {
        return pack.file() != null && pack.file().url().startsWith(START);
    }

    /** Where it is, by its address. */
    Path file(String url) {
        String id = url.startsWith(START) ? url.substring(START.length()) : url;
        Path file = id.matches("[0-9a-f]{32}") ? folder.resolve(id + ".mrpack") : null;
        if (file == null || !Files.isRegularFile(file)) throw new IllegalArgumentException("O arquivo deste modpack não está mais aqui: envie de novo.");
        return file;
    }

    /** Refuses what isn't a modpack that a server can have. @param sent goes away from where it is @return what is in it, with the id to create a server with */
    JsonObject keep(Path sent) throws IOException {
        sweep();
        Modpacks.Choice choice = choice(sent);
        String id = choice.pack().file().url().substring(START.length());
        Path file = folder.resolve(id + ".mrpack");
        Files.move(sent, file, StandardCopyOption.REPLACE_EXISTING);
        Files.setLastModifiedTime(file, FileTime.fromMillis(System.currentTimeMillis()));
        JsonObject json = new JsonObject();
        json.addProperty("id", id);
        json.addProperty("title", choice.pack().title());
        json.addProperty("version", choice.pack().version());
        json.addProperty("software", choice.software());
        json.addProperty("minecraft", choice.version());
        json.addProperty("mods", mods(file));
        return json;
    }

    /** One that was sent. */
    Modpacks.Choice choose(String id) throws IOException {
        return choice(file(id));
    }

    private static Modpacks.Choice choice(Path file) throws IOException {
        JsonObject json = list(file);
        Modpack.Index index = Modpack.read(json);
        String sum = Merge.sum(file);
        return new Modpacks.Choice(index.software(), index.version(), new Definition.Pack("", "", text(json, "name", "Modpack", LONGEST_TITLE), text(json, "versionId", "1", LONGEST_VERSION),
                new Downloads.File(START + sum.substring(0, 32), "SHA-512", sum, Files.size(file)), true, ""));
    }

    private static String text(JsonObject json, String key, String none, int longest) {
        JsonElement value = json.get(key);
        String text = value == null || !value.isJsonPrimitive() ? "" : value.getAsString().replaceAll("\\p{Cntrl}", " ").strip();
        return text.isEmpty() ? none : text.length() > longest ? text.substring(0, longest).strip() : text;
    }

    private static JsonObject list(Path file) throws IOException {
        try (ZipFile zip = new ZipFile(file.toFile())) {
            ZipEntry entry = zip.getEntry(Modpack.INDEX);
            if (entry == null) throw new IllegalArgumentException(zip.getEntry("manifest.json") != null ? "Este modpack é do CurseForge. O painel lê os .mrpack, o formato do Modrinth." : "Este arquivo não é um modpack: falta nele a lista do que usa.");
            try (InputStream input = zip.getInputStream(entry)) {
                byte[] bytes = input.readNBytes(Modpack.LARGEST_INDEX + 1);
                if (bytes.length > Modpack.LARGEST_INDEX) throw new IllegalArgumentException("A lista deste modpack é grande demais.");
                return JsonParser.parseString(new String(bytes, StandardCharsets.UTF_8)).getAsJsonObject();
            }
        } catch (ZipException e) {
            throw new IllegalArgumentException("Este arquivo está estragado ou não é um .mrpack.");
        } catch (JsonParseException | IllegalStateException e) {
            throw new IllegalArgumentException("A lista deste modpack está estragada.");
        }
    }

    /** How many a server would have, those that come inside of it included. */
    private static long mods(Path file) throws IOException {
        long listed = Modpack.read(list(file)).files().stream().filter(one -> Modpack.isMod(one.path())).count();
        try (ZipFile zip = new ZipFile(file.toFile())) {
            return listed + Collections.list(zip.entries()).stream().map(ZipEntry::getName).filter(name -> Modpack.OVERRIDES.stream().anyMatch(place -> name.startsWith(place + "/") && Modpack.isMod(name.substring(place.length() + 1)))).count();
        }
    }

    /** Those that no server has, nor could go back to by a backup. One that was just sent waits for its server. */
    void sweep() throws IOException {
        List<String> had = servers.all().stream().map(server -> server.read(one -> one.pack)).filter(pack -> pack != null && isOwn(pack)).map(pack -> pack.file().url()).toList();
        try (DirectoryStream<Path> files = Files.newDirectoryStream(folder, "*.mrpack")) {
            for (Path file : files) {
                String url = START + file.getFileName().toString().replace(".mrpack", "");
                if (had.contains(url) || Files.getLastModifiedTime(file).toMillis() > System.currentTimeMillis() - UNUSED || isInBackup(url)) continue;
                Files.deleteIfExists(file);
            }
        }
    }

    private boolean isInBackup(String url) throws IOException {
        try (Stream<Path> labels = Files.walk(servers.data().resolve("backups"), 2)) {
            for (Path label : labels.filter(one -> one.toString().endsWith(".json")).toList()) if (Files.readString(label).contains(url)) return true;
        }
        return false;
    }
}
