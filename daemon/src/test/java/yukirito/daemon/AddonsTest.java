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
import java.util.Comparator;
import java.util.HashMap;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.Set;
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
    private Modrinth modrinth;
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
                return new Catalog(List.of("1.23", "1.22", "1.21", "1.20"), "1.22");
            }

            @Override
            public Installed install(String version, Workshop workshop) throws IOException {
                workshop.folder().write(JAR, version.getBytes());
                if (version.equals("1.23")) throw new IOException("não respondeu");
                return new Installed("de " + version, 0, LAUNCH);
            }
        };
        servers = new Servers(data, new Ports("41010-41012", 1), Javas.ofMachine(), downloads, Map.of("paper", paper, "custom", new Custom()), 4096);
        modrinth = new Modrinth(downloads) {
            @Override
            JsonElement ask(String path, JsonObject body) {
                return answer(path, body);
            }
        };
        addons = new Addons(servers, modrinth);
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

    @Test
    void datapacksGoInsideOfTheWorld() throws Exception {
        Addons packs = addons.datapacks();
        release("packOld1", "packproj", "Pack 1.zip", "1.21", "2026-01-01T00:00:00Z", "nowhere1");
        release("packNew1", "packproj", "Pack 2.zip", "1.21", "2026-02-01T00:00:00Z", "");
        release("packOut1", "packoutp", "../../ops.zip", "1.21", "2026-02-01T00:00:00Z", "");
        for (String id : List.of("packOld1", "packNew1", "packOut1")) releases.get(id).add("loaders", JsonParser.parseString("['datapack']"));
        server.folder.write("server.properties", "level-name=mapa\n".getBytes());
        assertThrows(IllegalArgumentException.class, () -> addons.install(server, "packOld1"), "it isn't a plugin");
        assertThrows(IllegalArgumentException.class, () -> packs.install(server, "mainOld1"), "it isn't a datapack");
        assertThrows(IllegalArgumentException.class, () -> packs.install(server, "packOut1"));
        assertTrue(packs.install(server, "packOld1").has("left"), "what it asks for isn't a datapack, and doesn't stop it");
        assertTrue(server.folder.has("mapa/datapacks/Pack 1.zip"));
        JsonObject one = packs.list(server).getAsJsonArray("installed").get(0).getAsJsonObject();
        assertEquals("packNew1", one.getAsJsonObject("update").get("id").getAsString());
        packs.install(server, "packNew1");
        assertFalse(server.folder.has("mapa/datapacks/Pack 1.zip"));
        packs.turn(server, "Pack 2.zip", false);
        assertTrue(server.folder.has("mapa/datapacks/Pack 2.zip.disabled"));
        assertTrue(addons.list(server).getAsJsonArray("installed").isEmpty());
        for (String file : List.of("../level.dat", "../../server.properties", "a.jar")) assertThrows(IllegalArgumentException.class, () -> packs.remove(server, file), file);
        packs.remove(server, "Pack 2.zip.disabled");
        assertTrue(packs.list(server).getAsJsonArray("installed").isEmpty());
        server.change(definition -> definition.version = "1.12.2");
        assertThrows(IllegalArgumentException.class, () -> packs.list(server));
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
        String url = "https://cdn.modrinth.com/" + id + file.substring(file.lastIndexOf('.'));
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
                if (path.endsWith("update")) releases.values().stream().filter(each -> each.get("project_id").equals(one.get("project_id")) && each.getAsJsonArray("game_versions").contains(body.getAsJsonArray("game_versions").get(0)))
                        .filter(each -> !body.has("version_types") || body.getAsJsonArray("version_types").contains(each.get("version_type"))).max(Comparator.comparing(each -> each.get("date_published").getAsString())).ifPresent(each -> found.add(sum.getAsString(), each));
                else found.add(sum.getAsString(), one);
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

    @Test
    void oneIsTurnedOffAndStaysThatWay() throws Exception {
        addons.install(server, "mainOld1");
        addons.turn(server, "Main-1.jar", false);
        assertEquals(List.of("Main-1.jar.disabled"), folder());
        JsonObject one = addons.list(server).getAsJsonArray("installed").get(0).getAsJsonObject();
        assertTrue(one.get("off").getAsBoolean());
        assertEquals("mainOld1, mainNew1", one.get("version").getAsString() + ", " + one.getAsJsonObject("update").get("id").getAsString());

        assertTrue(addons.install(server, "mainNew1").get("off").getAsBoolean());
        assertEquals(List.of("Main-2.jar.disabled"), folder(), "still off, and without what it only needs to work");
        addons.turn(server, "Main-2.jar.disabled", true);
        assertEquals(List.of("Main-2.jar"), folder());
        assertFalse(addons.list(server).getAsJsonArray("installed").get(0).getAsJsonObject().has("off"));

        Files.writeString(server.folder.root.resolve("plugins/Main-2.jar.disabled"), "outro");
        assertThrows(IllegalArgumentException.class, () -> addons.turn(server, "Main-2.jar", false), "never over another one");
        addons.remove(server, "Main-2.jar.disabled");
        assertEquals(List.of("Main-2.jar"), folder());
        addons.install(server, "library1");
        addons.turn(server, "Library.jar", false);
        addons.remove(server, "Main-2.jar");
        addons.install(server, "mainNew1");
        assertEquals(List.of("Library.jar", "Main-2.jar"), folder(), "one that is off doesn't help who needs it");
        for (String file : new String[]{"../server.jar", "..", "config.yml", "a/b.jar", "../server.jar.disabled", ".disabled", "config.yml.disabled"}) {
            for (boolean on : new boolean[]{true, false}) assertThrows(IllegalArgumentException.class, () -> addons.turn(server, file, on), file);
            assertThrows(IllegalArgumentException.class, () -> addons.remove(server, file), file);
        }
    }

    @Test
    void tellsWhatChangedInAllThoseBetween() throws Exception {
        release("mainMid1", "mainproj", "Main-1.5.jar", "1.21", "2026-01-10T00:00:00Z", "");
        release("mainTest", "mainproj", "Main-t.jar", "1.21", "2026-01-20T00:00:00Z", "");
        releases.get("mainTest").addProperty("version_type", "beta");
        release("mainNext", "mainproj", "Main-4.jar", "1.21", "2026-04-01T00:00:00Z", "");
        for (String each : new String[]{"mainOld1", "mainMid1", "mainNew1", "mainNext"}) releases.get(each).addProperty("changelog", "o que mudou na " + each);
        put("mainOld1");
        assertEquals(List.of("mainNew1", "mainMid1"), changes("Main-1.jar", "mainNew1"));
        assertEquals(List.of("mainTest", "mainMid1"), changes("Main-1.jar", "mainTest"), "one being tested only for who wants one");
        assertEquals("o que mudou na mainNew1", addons.changes(server, "Main-1.jar", "mainNew1").getAsJsonArray("changes").get(0).getAsJsonObject().get("text").getAsString());
        addons.turn(server, "Main-1.jar", false);
        assertEquals(3, changes("Main-1.jar.disabled", "mainNext").size());
        for (String file : new String[]{"nada.jar", "../server.jar"}) assertThrows(IllegalArgumentException.class, () -> changes(file, "mainNew1"), file);
        assertThrows(IllegalArgumentException.class, () -> changes("Main-1.jar.disabled", "library1"));
    }

    private List<String> changes(String file, String release) throws IOException {
        return addons.changes(server, file, release).getAsJsonArray("changes").asList().stream().map(one -> one.getAsJsonObject().get("version").getAsString()).toList();
    }

    // ---- another version

    private void put(String release) throws IOException {
        JsonObject file = releases.get(release).getAsJsonArray("files").get(0).getAsJsonObject();
        Files.createDirectories(server.folder.root.resolve("plugins"));
        Files.write(server.folder.root.resolve("plugins/" + file.get("filename").getAsString()), files.get(file.get("url").getAsString()));
    }

    private void rest() throws InterruptedException {
        for (int i = 0; i < 400 && server.busy() != null; i++) Thread.sleep(25);
        assertEquals(null, server.busy());
    }

    private String fate(JsonObject fates, String file) {
        for (JsonElement each : fates.getAsJsonArray("addons")) {
            JsonObject one = each.getAsJsonObject();
            if (one.get("file").getAsString().equals(file)) return one.get("fate").getAsString() + (one.has("next") ? " " + one.getAsJsonObject("next").get("version").getAsString() : "");
        }
        return "";
    }

    @Test
    void toAnotherVersionWithWhatServesThere() throws Exception {
        release("main22", "mainproj", "Main-22.jar", "1.22", "2026-01-15T00:00:00Z", "libproj1");
        release("library22", "libproj1", "Library-22.jar", "1.22", "2026-02-01T00:00:00Z", "");
        release("both", "bothproj", "Both.jar", "1.21", "2026-01-01T00:00:00Z", "");
        releases.get("both").getAsJsonArray("game_versions").add("1.22");
        release("test21", "testproj", "Test-21.jar", "1.21", "2026-01-01T00:00:00Z", "");
        release("test22", "testproj", "Test-22.jar", "1.22", "2026-02-01T00:00:00Z", "nowhere1");
        releases.get("test22").addProperty("version_type", "beta");
        release("old", "oldproj1", "Old.jar", "1.21", "2026-01-01T00:00:00Z", "");
        release("stubborn", "stubborn", "Stubborn.jar", "1.21", "2026-01-01T00:00:00Z", "");
        for (String one : new String[]{"mainNew1", "both", "test21", "old", "stubborn"}) put(one);
        Path root = server.folder.root;
        Files.writeString(root.resolve("plugins/casa.jar"), "feito em casa");
        Files.createDirectories(root.resolve("plugins/Old"));
        Files.writeString(root.resolve("plugins/Old/config.yml"), "a: 1");
        Files.createDirectories(root.resolve("libraries/velha"));
        Backups backups = new Backups(servers);
        Upgrades upgrades = new Upgrades(servers, backups, addons, new Modpacks(modrinth), modrinth);

        assertEquals("[\"1.23\",\"1.22\",\"1.20\"]", upgrades.versions(server).get("versions").toString(), "nothing to lose without a world");
        assertEquals(1, upgrades.versions(server).get("early").getAsInt(), "only the first is newer than the recommended one");
        Files.createDirectories(root.resolve("mundo"));
        Files.writeString(root.resolve("mundo/level.dat"), "o mundo");
        assertEquals("[\"1.23\",\"1.22\"]", upgrades.versions(server).get("versions").toString());
        for (String version : new String[]{"1.20", "1.21", "9", "../x"}) assertThrows(IllegalArgumentException.class, () -> upgrades.move(server, version, Set.of()), version);

        JsonObject fates = upgrades.fates(server, "1.22");
        assertEquals("update main22", fate(fates, "Main-2.jar"));
        assertEquals("update test22", fate(fates, "Test-21.jar"), "one being tested, since there is no other");
        assertEquals("fits", fate(fates, "Both.jar"));
        assertEquals("none", fate(fates, "Old.jar"));
        assertEquals("unknown", fate(fates, "casa.jar"));

        assertEquals("Minecraft 1.22", upgrades.move(server, "1.22", Set.of("Old.jar", "../server.jar", "nada.jar")));
        rest();
        assertFalse(upgrades.versions(server).has("error"), () -> String.join("\n", server.console.last(50)));
        assertEquals(List.of("Both.jar", "Library-22.jar", "Main-22.jar", "Old", "Old.jar.disabled", "Stubborn.jar", "Test-22.jar", "casa.jar"), folder());
        assertEquals("1.22, de 1.22, ", server.read(one -> one.version + ", " + one.build + ", " + one.undo));
        assertEquals("1.22", Files.readString(root.resolve("server.jar")));
        assertFalse(Files.exists(root.resolve("libraries")));
        assertEquals("o mundo", Files.readString(root.resolve("mundo/level.dat")));

        List<String> before = folder();
        upgrades.move(server, "1.23", Set.of("casa.jar"));
        rest();
        assertTrue(upgrades.versions(server).get("error").getAsString().contains("nada mudou: não respondeu"));
        assertEquals(before, folder());
        assertEquals("1.22, de 1.22, 1.22", server.read(one -> one.version + ", " + one.build + ", ") + Files.readString(root.resolve("server.jar")));

        JsonObject first = backups.list(server).getAsJsonArray("backups").asList().getLast().getAsJsonObject();
        assertEquals("Antes do Minecraft 1.22", first.get("title").getAsString());
        backups.restore(server, first.get("name").getAsString());
        rest();
        assertEquals("1.21", server.read(one -> one.version));
        assertTrue(folder().containsAll(List.of("Main-2.jar", "Old.jar")) && !folder().contains("Old.jar.disabled"));
    }

    @Test
    void theVersionIsNotAlwaysOfTheServer() throws Exception {
        Upgrades upgrades = new Upgrades(servers, new Backups(servers), addons, new Modpacks(modrinth), modrinth);
        Server own = create("Dois", "custom");
        assertThrows(IllegalArgumentException.class, () -> upgrades.versions(own));
        server.change(one -> one.pack = new Definition.Pack("a", "a", "A", "1", null, false, ""));
        assertTrue(assertThrows(IllegalArgumentException.class, () -> upgrades.move(server, "1.22", Set.of())).getMessage().contains("modpack"));
    }
}
