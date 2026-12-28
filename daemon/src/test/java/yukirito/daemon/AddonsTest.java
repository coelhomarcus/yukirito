package yukirito.daemon;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.time.Duration;
import java.util.HashMap;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** With a catalogue made up here: main needs library, and broken needs something that does not exist for this server. */
class AddonsTest {

    @TempDir
    Path data;
    private Servers servers;
    private Server server;
    private Addons addons;
    /** What is downloaded, by its address, and the releases, by their id. */
    private final Map<String, byte[]> files = new HashMap<>();
    private final Map<String, JsonObject> releases = new HashMap<>();

    @BeforeEach
    void open() throws Exception {
        Downloads downloads = new Downloads("") {
            @Override
            Answer open(String url, Duration patience) {
                return new Answer(new ByteArrayInputStream(files.get(url)), files.get(url).length);
            }
        };
        Software paper = new Software() {
            @Override
            public String name() {
                return "Paper";
            }

            @Override
            public String about() {
                return "";
            }

            @Override
            public Catalog catalog() {
                return new Catalog(List.of("1.21"), null);
            }

            @Override
            public Installed install(String version, Workshop workshop) {
                return new Installed("1", 0, LAUNCH);
            }
        };
        servers = new Servers(data, new Ports("41010-41012", 1), Javas.ofMachine(), downloads, Map.of("paper", paper, "custom", new Custom()), 4096);
        addons = new Addons(servers, new Modrinth(downloads) {
            @Override
            JsonElement ask(String path, JsonObject body) {
                return answer(path, body);
            }
        });
        server = create("Um", "paper");
        release("mainOld1", "mainproj", "Main-1.jar", "1.21", "2026-01-01T00:00:00Z", "");
        release("mainNew1", "mainproj", "Main-2.jar", "1.21", "2026-02-01T00:00:00Z", "libproj1");
        release("mainAnother", "mainproj", "Main-3.jar", "1.8", "2026-03-01T00:00:00Z", "");
        release("library1", "libproj1", "Library.jar", "1.21", "2026-01-01T00:00:00Z", "");
        release("broken11", "brokenpr", "Broken.jar", "1.21", "2026-01-01T00:00:00Z", "nowhere1");
        release("nowhere11", "nowhere1", "Nowhere.jar", "1.8", "2026-01-01T00:00:00Z", "");
        release("escaping", "escapepr", "../server.jar", "1.21", "2026-01-01T00:00:00Z", "");
    }

    private Server create(String name, String software) throws Exception {
        JsonObject body = JsonParser.parseString("{version: '1.21', memory: 1024, eula: true, start: false}").getAsJsonObject();
        body.addProperty("name", name);
        body.addProperty("software", software);
        Server one = servers.create(body);
        for (int i = 0; i < 200 && one.read(each -> each.install) == Definition.Install.INSTALLING; i++) Thread.sleep(25);
        return one;
    }

    @AfterEach
    void close() throws InterruptedException {
        servers.close();
    }

    private static String sum(String algorithm, byte[] bytes) throws Exception {
        return HexFormat.of().formatHex(MessageDigest.getInstance(algorithm).digest(bytes));
    }

    private void release(String id, String project, String file, String version, String at, String needs) throws Exception {
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        try (ZipOutputStream zip = new ZipOutputStream(bytes)) {
            zip.putNextEntry(new ZipEntry("plugin.yml"));
            zip.write(id.getBytes());
        }
        String url = "https://cdn.modrinth.com/" + id + ".jar";
        files.put(url, bytes.toByteArray());
        JsonObject release = JsonParser.parseString("{loaders: ['paper'], version_type: 'release', dependencies: [], files: [{primary: true, hashes: {}}]}").getAsJsonObject(), content = release.getAsJsonArray("files").get(0).getAsJsonObject();
        release.addProperty("id", id);
        release.addProperty("project_id", project);
        release.addProperty("version_number", id);
        release.addProperty("date_published", at);
        JsonArray versions = new JsonArray();
        versions.add(version);
        release.add("game_versions", versions);
        content.addProperty("url", url);
        content.addProperty("filename", file);
        content.addProperty("size", bytes.size());
        content.getAsJsonObject("hashes").addProperty("sha512", sum("SHA-512", bytes.toByteArray()));
        content.getAsJsonObject("hashes").addProperty("sha1", sum("SHA-1", bytes.toByteArray()));
        if (!needs.isEmpty()) {
            JsonObject need = new JsonObject();
            need.addProperty("dependency_type", "required");
            need.addProperty("project_id", needs);
            release.getAsJsonArray("dependencies").add(need);
        }
        releases.put(id, release);
    }

    private JsonElement answer(String path, JsonObject body) {
        if (path.startsWith("version/")) return releases.get(path.substring(8));
        if (path.startsWith("project/")) {
            JsonArray all = new JsonArray();
            releases.values().stream().filter(one -> one.get("project_id").getAsString().equals(path.split("/")[1])).sorted((a, b) -> b.get("date_published").getAsString().compareTo(a.get("date_published").getAsString())).forEach(all::add);
            return all;
        }
        if (path.startsWith("projects")) {
            JsonArray all = new JsonArray();
            releases.values().stream().map(one -> one.get("project_id").getAsString()).distinct().filter(path::contains).forEach(id -> {
                JsonObject project = new JsonObject();
                for (String key : new String[]{"id", "title", "slug"}) project.addProperty(key, id);
                all.add(project);
            });
            return all;
        }
        JsonObject found = new JsonObject();
        for (JsonElement sum : body.getAsJsonArray("hashes")) {
            for (JsonObject one : releases.values()) {
                if (!one.toString().contains(sum.getAsString())) continue;
                found.add(sum.getAsString(), path.endsWith("update") ? releases.get("mainNew1") : one);
            }
        }
        return found;
    }

    private List<String> folder() throws IOException {
        try (Stream<Path> all = Files.list(server.folder.root.resolve("plugins"))) {
            return all.map(one -> one.getFileName().toString()).sorted().toList();
        }
    }

    private void refused(String why, String release) {
        IllegalArgumentException refusal = assertThrows(IllegalArgumentException.class, () -> addons.install(server, release));
        assertTrue(refusal.getMessage().contains(why), refusal.getMessage());
    }

    @Test
    void comesWithWhatItNeedsInThePlaceOfTheOldOne() throws IOException {
        assertTrue(addons.list(server).getAsJsonArray("installed").isEmpty());
        addons.install(server, "mainOld1");
        assertEquals(List.of("Main-1.jar"), folder());
        JsonObject one = addons.list(server).getAsJsonArray("installed").get(0).getAsJsonObject();
        assertEquals("mainOld1", one.get("version").getAsString());
        assertEquals("mainNew1", one.getAsJsonObject("update").get("version").getAsString());

        Files.writeString(server.folder.root.resolve("plugins/meu.jar"), "feito em casa");
        assertEquals(2, addons.install(server, "mainNew1").getAsJsonArray("names").size());
        assertEquals(List.of("Library.jar", "Main-2.jar", "meu.jar"), folder());
        addons.remove(server, "Main-2.jar");
        assertEquals(List.of("Library.jar", "meu.jar"), folder());
    }

    @Test
    void nothingChangesIfItIsNotRight() throws Exception {
        refused("não serve neste servidor", "mainAnother");
        refused("precisa de nowhere1", "broken11");
        refused("não vale para um arquivo", "escaping");
        files.put("https://cdn.modrinth.com/library1.jar", "outro".getBytes());
        refused("nada mudou", "mainNew1");
        assertFalse(Files.exists(server.folder.root.resolve("plugins")));
        assertThrows(IllegalArgumentException.class, () -> addons.list(create("Dois", "custom")));
    }

    /** A .jar with only what it says about itself. */
    private void own(String file, String inside, String text) throws IOException {
        Files.createDirectories(server.folder.root.resolve("plugins"));
        try (ZipOutputStream zip = new ZipOutputStream(Files.newOutputStream(server.folder.root.resolve("plugins/" + file)))) {
            zip.putNextEntry(new ZipEntry("com/example/Main.class"));
            zip.write(new byte[2000]);
            zip.putNextEntry(new ZipEntry("fabric.mod.json")); //the same file can be a mod too, with another name
            zip.write("{\"id\": \"outro\"}".getBytes());
            zip.putNextEntry(new ZipEntry(inside));
            zip.write(text.getBytes());
        }
    }

    private String settings() throws IOException {
        JsonObject one = addons.list(server).getAsJsonArray("installed").get(0).getAsJsonObject();
        return one.has("settings") ? one.get("settings").getAsString() : "";
    }

    @Test
    void knowsWhereTheSettingsAre() throws IOException {
        own("casa-1.0.jar", "plugin.yml", "main: com.example.Main\nname: \"Casa\" # a nossa\nversion: 1");
        assertEquals("", settings());
        Files.createDirectories(server.folder.root.resolve("plugins/Casa/idiomas"));
        assertEquals("plugins/Casa/", settings());
        Files.writeString(server.folder.root.resolve("plugins/Casa/config.yml"), "a: 1");
        assertEquals("plugins/Casa/config.yml", settings());
    }

    @Test
    void theNameInsideNeverLeadsOutOfTheFolder() throws IOException {
        Files.createDirectories(server.folder.root.resolve("world"));
        for (String name : new String[]{"../world", "..", "/etc", "a/../../world", "."}) {
            own("mau.jar", "plugin.yml", "name: " + name + "\n#" + "x".repeat(name.length() * 7));
            assertEquals("", settings(), name);
        }
        Files.writeString(server.folder.root.resolve("plugins/mau.jar"), "nem é um jar");
        assertEquals("", settings());
    }

    @Test
    void aSearchOnlyTakesWhatTheCatalogueHas() {
        for (String category : new String[]{"economy\"],[\"", "Economy", "a b", ""}) assertThrows(IllegalArgumentException.class, () -> search("downloads", 20, List.of(category), List.of()), category);
        assertThrows(IllegalArgumentException.class, () -> search("price", 20, List.of(), List.of()));
        assertThrows(IllegalArgumentException.class, () -> search("downloads", 5000, List.of(), List.of()));
        assertThrows(IllegalArgumentException.class, () -> search("downloads", 20, List.of(), List.of("../../x")));
        for (String project : new String[]{"..", "a/b/c", "x?y=1", ""}) assertThrows(IllegalArgumentException.class, () -> addons.project(project), project);
    }

    private static Modrinth.Search search(String order, int count, List<String> with, List<String> hidden) {
        return new Modrinth.Search("", 0, count, order, with, List.of(), hidden, false, false);
    }

    @Test
    void neverOverWhatIsOfSomebodyElse() throws IOException {
        Files.createDirectories(server.folder.root.resolve("plugins"));
        Files.writeString(server.folder.root.resolve("plugins/Library.jar"), "feito em casa");
        refused("Já existe outro arquivo", "library1");
        for (String file : new String[]{"../server.jar", "..", "config.yml", "a/b.jar"}) assertThrows(IllegalArgumentException.class, () -> addons.remove(server, file), file);
    }
}
