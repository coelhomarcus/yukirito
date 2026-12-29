package yukirito.daemon;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.time.Duration;
import java.util.HashMap;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** With modpacks made up here: the one that works has a mod for all, one its author says is of who plays and one that only its page says so. */
class ModpackTest {

    private static final String CDN = "https://cdn.modrinth.com/data/";

    @TempDir
    Path data;
    private final Map<String, byte[]> files = new HashMap<>();

    private static byte[] zip(Map<String, String> entries) throws IOException {
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        try (ZipOutputStream zip = new ZipOutputStream(bytes)) {
            for (Map.Entry<String, String> each : entries.entrySet()) {
                zip.putNextEntry(new ZipEntry(each.getKey()));
                zip.write(each.getValue().getBytes(StandardCharsets.UTF_8));
            }
        }
        return bytes.toByteArray();
    }

    private static String sum(byte[] bytes) throws Exception {
        return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-512").digest(bytes));
    }

    private JsonObject file(String path, String url, String side) throws Exception {
        return file(path, url, side, "a", path);
    }

    /** @param inside a file of the .jar, with what is written in it */
    private JsonObject file(String path, String url, String side, String inside, String text) throws Exception {
        byte[] content = path.endsWith(".jar") ? zip(Map.of(inside, text)) : path.getBytes(StandardCharsets.UTF_8);
        files.put(url, content);
        JsonObject one = JsonParser.parseString("{hashes: {}, env: {client: 'required'}, downloads: []}").getAsJsonObject();
        one.addProperty("path", path);
        one.addProperty("fileSize", content.length + 1); //the lists are often wrong, and only the sum counts
        one.getAsJsonObject("hashes").addProperty("sha512", sum(content));
        one.getAsJsonObject("env").addProperty("server", side);
        one.getAsJsonArray("downloads").add(url);
        return one;
    }

    private static JsonObject index(String loader, JsonObject... files) {
        JsonObject index = JsonParser.parseString("{formatVersion: 1, game: 'minecraft', dependencies: {minecraft: '1.21.1'}, files: []}").getAsJsonObject();
        index.getAsJsonObject("dependencies").addProperty(loader, "0.17.2");
        for (JsonObject one : files) index.getAsJsonArray("files").add(one);
        return index;
    }

    @Test
    void itNeverWritesOutOfTheFolder() throws Exception {
        for (String path : List.of("../server.jar", "mods/../../a.jar", "mods\\..\\a.jar", "", "/")) {
            JsonObject index = index("fabric-loader", file(path, CDN + "projectA1/versions/1/a.jar", "required"));
            assertThrows(IllegalArgumentException.class, () -> Modpack.read(index), path);
        }
        assertEquals("etc/passwd", Modpack.read(index("fabric-loader", file("/etc/passwd", CDN + "projectA1/versions/1/a.jar", "required"))).files().getFirst().path());
    }

    @Test
    void filesOnlyComeFromWhereTheFormatLets() throws Exception {
        for (String url : List.of("https://exemplo.test/a.jar", "http://cdn.modrinth.com/data/projectA1/a.jar", "https://cdn.modrinth.com.exemplo.test/a.jar", "https://user@exemplo.test/cdn.modrinth.com/a.jar", "file:///etc/passwd", "não é um endereço")) {
            JsonObject index = index("forge", file("mods/a.jar", url, "required"));
            assertThrows(IllegalArgumentException.class, () -> Modpack.read(index), url);
        }
        assertNull(Modpack.read(index("forge", file("mods/a.jar", "https://github.com/a/b/releases/download/1/a.jar", "required"))).files().getFirst().project());
    }

    @Test
    void onlyThoseWithAProgramOfOursAreInstalled() {
        assertEquals("neoforge", Modpack.read(index("neoforge")).software());
        assertThrows(IllegalArgumentException.class, () -> Modpack.read(index("quilt-loader")));
        assertThrows(IllegalArgumentException.class, () -> Modpack.read(JsonParser.parseString("{}").getAsJsonObject()));
        JsonObject strange = index("fabric-loader");
        strange.getAsJsonObject("dependencies").addProperty("fabric-loader", "../../x");
        assertThrows(IllegalArgumentException.class, () -> Modpack.read(strange));
    }

    /** Takes the build it is told to, and says which one it was. */
    private static class Program implements Software {
        @Override
        public String name() {
            return "Fabric";
        }

        @Override
        public String about() {
            return "";
        }

        @Override
        public Catalog catalog() {
            return new Catalog(List.of("1.21.1"), null);
        }

        @Override
        public Installed install(String version, Workshop workshop) throws IOException {
            throw new IllegalArgumentException("Faltou a versão do modpack.");
        }

        @Override
        public Installed install(String version, String build, Workshop workshop) throws IOException {
            workshop.folder().write(JAR, build.getBytes(StandardCharsets.UTF_8));
            return new Installed(build, 0, LAUNCH);
        }
    }

    @Test
    void aServerIsCreatedWithOne() throws Exception {
        JsonObject index = index("fabric-loader", file("mods/todos.jar", CDN + "projectA1/versions/1/todos.jar", "required", "fabric.mod.json", "{\"id\": \"todos\", \"depends\": {\"minecraft\": \"*\", \"ajuda\": \"*\"}}"),
                file("mods/ajuda.jar", CDN + "projectD1/versions/1/ajuda.jar", "required", "fabric.mod.json", "{\"id\": \"ajuda\", \"depends\": {\"base\": \"*\"}}"), file("mods/base.jar", CDN + "projectE1/versions/1/base.jar", "required", "fabric.mod.json", "{\"id\": \"base\"}"), file("mods/joga.jar", CDN + "projectB1/versions/1/joga.jar", "unsupported"),
                file("mods/engana.jar", CDN + "projectC1/versions/1/engana.jar", "required"), file("config/um.txt", CDN + "projectA1/versions/1/um.txt", "optional"), file("shaderpacks/luz.zip", CDN + "projectA1/versions/1/luz.zip", "required"));
        Map<String, String> inside = new LinkedHashMap<>();
        inside.put("modrinth.index.json", index.toString());
        inside.put("overrides/config/dois.txt", "de todos");
        inside.put("overrides/server.jar", "outro programa");
        inside.put("overrides/options.txt", "de quem joga");
        inside.put("server-overrides/config/dois.txt", "do servidor");
        inside.put("client-overrides/config/tres.txt", "de quem joga");
        byte[] pack = zip(inside);
        files.put(CDN + "packpack1/versions/1/a.mrpack", pack);
        JsonObject release = JsonParser.parseString("{id: 'release1', project_id: 'packpack1', version_number: '3.2', loaders: ['fabric'], game_versions: ['1.21.1'], version_type: 'release', files: [{primary: true, filename: 'a.mrpack', hashes: {}}]}").getAsJsonObject();
        JsonObject main = release.getAsJsonArray("files").get(0).getAsJsonObject();
        main.addProperty("url", CDN + "packpack1/versions/1/a.mrpack");
        main.addProperty("size", pack.length);
        main.getAsJsonObject("hashes").addProperty("sha512", sum(pack));
        int[] failures = {1}; //the first time something does not come
        Downloads downloads = new Downloads("") {
            @Override
            Answer open(String url, Duration patience) throws IOException {
                if (url.endsWith("todos.jar") && failures[0]-- > 0) throw new IOException("não respondeu");
                return new Answer(new ByteArrayInputStream(files.get(url)), files.get(url).length);
            }

            @Override
            JsonElement now(String url, JsonObject body) {
                if (url.contains("/version/")) return release;
                if (url.contains("/project/")) return JsonParser.parseString("{id: 'packpack1', slug: 'aventura', title: 'Aventura'}");
                JsonArray all = new JsonArray();
                Map.of("projectA1", "required", "projectC1", "unsupported", "projectD1", "unsupported", "projectE1", "unsupported").forEach((id, side) -> all.add(JsonParser.parseString("{id: '" + id + "', server_side: '" + side + "'}")));
                return all;
            }
        };
        Servers servers = new Servers(data, new Ports("41020-41022", 1), Javas.ofMachine(), downloads, Map.of("fabric", new Program()), 4096);
        try {
            Server server = servers.create(JsonParser.parseString("{name: 'Um', memory: 1024, eula: true, start: false}").getAsJsonObject(), new Modpacks(new Modrinth(downloads)).choose("release1"));
            for (int i = 0; i < 200 && server.read(one -> one.install) == Definition.Install.INSTALLING; i++) Thread.sleep(25);
            assertEquals("", server.read(one -> one.error));
            assertEquals("Aventura 3.2, 0.17.2", server.read(one -> one.pack.title() + " " + one.pack.version() + ", " + one.build));
            Path root = server.folder.root;
            assertEquals("0.17.2", Files.readString(root.resolve("server.jar")), "the program is never the one of the modpack");
            assertEquals("do servidor", Files.readString(root.resolve("config/dois.txt")));
            assertTrue(Files.exists(root.resolve("mods/todos.jar")) && Files.exists(root.resolve("config/um.txt")));
            assertTrue(Files.exists(root.resolve("mods/ajuda.jar")) && Files.exists(root.resolve("mods/base.jar")), "another mod needs them, whatever their page says");
            for (String left : List.of("mods/joga.jar", "mods/engana.jar", "shaderpacks", "options.txt", "config/tres.txt", "modrinth.index.json")) assertFalse(Files.exists(root.resolve(left)), left);
            try (var left = Files.list(servers.temporary())) {
                assertEquals(0, left.count());
            }
        } finally {
            servers.close();
        }
    }

    @Test
    void eachModSaysWhatItNeeds() {
        Needs forge = Needs.toml("""
                [[mods]] #mandatory
                modId="storage" #mandatory
                [[dependencies.storage]]
                    modId="forge"
                    mandatory=true
                    side="BOTH"
                [[dependencies.storage]]
                    modId='flib'
                    mandatory=true
                [[dependencies.storage]]
                    modId="maybe"
                    mandatory=false
                [[dependencies.storage]]
                    modId = "screen"
                    type = "required"
                    side = "CLIENT"
                [[dependencies.storage]]
                    modId = "enemy"
                    type = "incompatible\"""");
        assertEquals(Set.of("storage"), forge.own());
        assertEquals(Set.of("forge", "flib"), forge.others());
        assertEquals(Set.of(), Needs.json("{id: 'a', environment: 'client', depends: {b: '*'}}").others());
        assertEquals(Set.of("a", "c"), Needs.json("{id: 'a', provides: ['c'], depends: {b: '*'}}").own());
        for (String broken : List.of("", "[]", "{id: 1", "{depends: 3}")) assertEquals(Set.of(), Needs.json(broken).others(), broken);
    }

    @Test
    void whatIsMissingIsWhatNobodyBrings() throws Exception {
        assertEquals(Map.of("flib", List.of("a.jar", "b.jar")), Needs.missing(Map.of("a.jar", Needs.toml("[[mods]]\nmodId='a'\n[[dependencies.a]]\nmodId='flib'\n[[dependencies.a]]\nmodId='forge'\n[[dependencies.a]]\nmodId='b'"),
                "b.jar", Needs.toml("[[mods]]\nmodId='b'\n[[dependencies.b]]\nmodId='flib'\n[[dependencies.b]]\nmodId='minecraft'"))));
        Path jar = data.resolve("fora.jar");
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        try (ZipOutputStream zip = new ZipOutputStream(bytes)) {
            zip.putNextEntry(new ZipEntry("fabric.mod.json"));
            zip.write("{id: 'fora', depends: {dentro: '*'}}".getBytes(StandardCharsets.UTF_8));
            zip.putNextEntry(new ZipEntry("META-INF/mods.toml"));
            zip.write("[[mods]]\nmodId='outro'\n[[dependencies.outro]]\nmodId='nada'".getBytes(StandardCharsets.UTF_8));
            zip.putNextEntry(new ZipEntry("META-INF/jars/meio.jar"));
            ByteArrayOutputStream middle = new ByteArrayOutputStream();
            try (ZipOutputStream inner = new ZipOutputStream(middle)) {
                inner.putNextEntry(new ZipEntry("META-INF/jars/dentro.jar"));
                inner.write(zip(Map.of("fabric.mod.json", "{id: 'dentro', depends: {opcional: '*'}}", "META-INF/mods.toml", "[[mods]]\nmodId='fundo'\n[[dependencies.fundo]]\nmodId='longe'")));
            }
            zip.write(middle.toByteArray());
        }
        Files.write(jar, bytes.toByteArray());
        Needs fabric = Needs.of(jar, "fabric");
        assertEquals(Set.of("fora"), fabric.own());
        assertEquals(Set.of("dentro"), fabric.bundled());
        assertEquals(Map.of(), Needs.missing(Map.of("fora.jar", fabric)));
        assertEquals(Map.of("longe", List.of("fora.jar"), "nada", List.of("fora.jar")), Needs.missing(Map.of("fora.jar", Needs.of(jar, "forge"))));
        Files.writeString(jar, "não é um zip");
        assertEquals(Needs.NOTHING, Needs.of(jar, "fabric"));
    }

    // ---- another version

    private final Map<String, JsonObject> releases = new LinkedHashMap<>();

    private JsonObject mod(String name, String project, String id, String needs) throws Exception {
        return file("mods/" + name, CDN + project + "/versions/" + name + "/" + name, "required", "fabric.mod.json", "{id: '" + id + "', name: '" + name + "', depends: {" + (needs.isEmpty() ? "" : needs + ": '*'") + "}}");
    }

    private void release(String version, String day, String build, Map<String, String> inside, JsonObject... mods) throws Exception {
        JsonObject index = index("fabric-loader", mods);
        index.getAsJsonObject("dependencies").addProperty("fabric-loader", build);
        Map<String, String> all = new LinkedHashMap<>(inside);
        all.put("modrinth.index.json", index.toString());
        byte[] pack = zip(all);
        String url = CDN + "packpack1/versions/" + version + "/a.mrpack";
        files.put(url, pack);
        JsonObject release = JsonParser.parseString("{id: 'release" + version + "', project_id: 'packpack1', version_number: '" + version + "', date_published: '2026-01-" + day + "T00:00:00Z', loaders: ['fabric'], game_versions: ['1.21.1'], version_type: 'release', files: [{primary: true, filename: 'a.mrpack', hashes: {}}]}").getAsJsonObject();
        JsonObject main = release.getAsJsonArray("files").get(0).getAsJsonObject();
        main.addProperty("url", url);
        main.addProperty("size", pack.length);
        main.getAsJsonObject("hashes").addProperty("sha512", sum(pack));
        releases.put("release" + version, release);
    }

    private static void write(Path root, String path, String text) throws IOException {
        Files.createDirectories(root.resolve(path).getParent());
        Files.writeString(root.resolve(path), text);
    }

    private static void wait(Server server) throws InterruptedException {
        for (int i = 0; i < 400 && (server.busy() != null || server.read(one -> one.install) == Definition.Install.INSTALLING); i++) Thread.sleep(25);
        assertNull(server.busy());
    }

    @Test
    void anotherVersionOnlyTakesThePlaceOfWhatIsOfTheModpack() throws Exception {
        release("1", "01", "0.17.1", Map.of("overrides/config/igual.txt", "um", "overrides/config/mexido.txt", "um", "overrides/config/sumiu.txt", "um", "overrides/config/tirado.txt", "um", "overrides/mods/dentro.jar", "não é um zip"),
                mod("a-1.jar", "projectA1", "a", ""), mod("b-1.jar", "projectB1", "b", ""), mod("fora-1.jar", "projectC1", "fora", ""), mod("volta-1.jar", "projectD1", "volta", ""));
        release("2", "02", "0.17.2", Map.of("overrides/config/igual.txt", "dois", "overrides/config/mexido.txt", "dois", "overrides/config/tirado.txt", "dois", "overrides/config/novo.txt", "dois", "overrides/world/region/r.0.0.mca", "do modpack", "overrides/world/datapacks/d.zip", "do modpack"),
                mod("a-2.jar", "projectA1", "a", "volta"), mod("b-2.jar", "projectB1", "b", ""), mod("fora-2.jar", "projectC1", "fora", ""), mod("volta-2.jar", "projectD1", "volta", ""), mod("c-2.jar", "projectE1", "c", "flib"));
        release("3", "03", "falha", Map.of("overrides/config/igual.txt", "três"), mod("a-3.jar", "projectA1", "a", ""));
        Downloads downloads = new Downloads("") {
            @Override
            Answer open(String url, Duration patience) {
                return new Answer(new ByteArrayInputStream(files.get(url)), files.get(url).length);
            }

            @Override
            JsonElement now(String url, JsonObject body) {
                if (url.contains("/version/")) return releases.get(url.substring(url.lastIndexOf('/') + 1));
                JsonArray all = new JsonArray();
                if (url.contains("/version?")) List.copyOf(releases.values()).reversed().forEach(all::add);
                else if (url.contains("/project/")) return JsonParser.parseString("{id: 'packpack1', slug: 'aventura', title: 'Aventura'}");
                return all;
            }
        };
        Program program = new Program() {
            @Override
            public Installed install(String version, String build, Workshop workshop) throws IOException {
                Installed done = super.install(version, build, workshop);
                if (build.equals("falha")) throw new IOException("não respondeu");
                return done;
            }
        };
        Ports ports = new Ports("41030-41032", 1);
        Servers servers = new Servers(data, ports, Javas.ofMachine(), downloads, Map.of("fabric", program), 4096);
        String id;
        try {
            Modrinth modrinth = new Modrinth(downloads);
            Modpacks modpacks = new Modpacks(modrinth);
            Backups backups = new Backups(servers);
            Upgrades upgrades = new Upgrades(servers, backups, new Addons(servers, modrinth), modpacks, modrinth);
            Server server = servers.create(JsonParser.parseString("{name: 'Um', memory: 1024, eula: true, start: false}").getAsJsonObject(), modpacks.choose("release1"));
            id = server.id;
            wait(server);
            assertEquals("", server.read(one -> one.error));
            Path root = server.folder.root;
            write(root, "config/mexido.txt", "de quem cuida");
            Files.delete(root.resolve("config/tirado.txt"));
            Files.delete(root.resolve("mods/fora-1.jar"));
            Files.delete(root.resolve("mods/volta-1.jar"));
            Files.delete(root.resolve("mods/b-1.jar")); //updated by hand, with another name
            Files.write(root.resolve("mods/b-meu.jar"), zip(Map.of("fabric.mod.json", "{id: 'b'}")));
            Files.write(root.resolve("mods/meu.jar"), zip(Map.of("fabric.mod.json", "{id: 'meu'}")));
            write(root, "world/level.dat", "o mundo");

            JsonObject newer = upgrades.list(server);
            assertEquals("release3", newer.get("choice").getAsString());
            assertEquals(2, newer.getAsJsonArray("releases").size());
            assertThrows(IllegalArgumentException.class, () -> upgrades.begin(server, modpacks.choose("release1")), "it is already in it");
            assertEquals("Aventura 2", upgrades.begin(server, modpacks.choose("release2")));
            assertThrows(IllegalArgumentException.class, () -> upgrades.begin(server, modpacks.choose("release3")), "one at a time");
            wait(server);
            assertFalse(upgrades.list(server).has("error"), () -> String.join("\n", server.console.last(50)));
            assertEquals("2, 0.17.2", server.read(one -> one.pack.version() + ", " + one.build + one.undo));
            assertEquals("0.17.2", Files.readString(root.resolve("server.jar")));
            for (String text : List.of("igual: dois", "mexido: de quem cuida", "novo: dois")) assertEquals(text.split(": ")[1], Files.readString(root.resolve("config/" + text.split(": ")[0] + ".txt")), text);
            for (String gone : List.of("config/sumiu.txt", "config/tirado.txt", "mods/a-1.jar", "mods/dentro.jar", "mods/b-meu.jar", "mods/fora-1.jar", "mods/fora-2.jar", "world/region")) assertFalse(Files.exists(root.resolve(gone)), gone);
            for (String here : List.of("mods/a-2.jar", "mods/b-2.jar", "mods/c-2.jar", "mods/meu.jar", "mods/volta-2.jar", "world/level.dat", "world/datapacks/d.zip")) assertTrue(Files.exists(root.resolve(here)), here);
            assertEquals(1, server.missing(), "nobody brings flib");

            upgrades.begin(server, modpacks.choose("release3"));
            wait(server);
            assertTrue(upgrades.list(server).get("error").getAsString().contains("nada mudou"));
            assertEquals("2, 0.17.2", server.read(one -> one.pack.version() + ", " + one.build + one.undo));
            assertTrue(Files.exists(root.resolve("mods/a-2.jar")) && !Files.exists(root.resolve("mods/a-3.jar")));
            assertEquals("0.17.2dois", Files.readString(root.resolve("server.jar")) + Files.readString(root.resolve("config/igual.txt")));

            String first = backups.list(server).getAsJsonArray("backups").asList().getLast().getAsJsonObject().get("name").getAsString();
            backups.relabel(server, first, "Outro nome", true);
            server.change(one -> one.undo = first); //as if the daemon had stopped in the middle
            assertThrows(IllegalArgumentException.class, () -> backups.delete(server, first));
        } finally {
            servers.close();
        }
        Servers again = new Servers(data, ports, Javas.ofMachine(), downloads, Map.of("fabric", program), 4096);
        try {
            new Backups(again).recover();
            Server server = again.get(id);
            wait(server);
            assertEquals("1, 0.17.1", server.read(one -> one.pack.version() + ", " + one.build + one.undo), "a backup also brings back what it ran");
            assertTrue(Files.exists(server.folder.root.resolve("mods/b-meu.jar")) && !Files.exists(server.folder.root.resolve("mods/a-2.jar")));
            try (var left = Files.list(again.temporary())) {
                assertEquals(0, left.count());
            }
        } finally {
            again.close();
        }
    }

    // ---- one that somebody sent, and what who plays installs

    private static String sha1(byte[] bytes) throws Exception {
        return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-1").digest(bytes));
    }

    private Path sent(Servers servers, Map<String, String> entries) throws IOException {
        return Files.write(servers.temporary().resolve("enviado"), zip(entries));
    }

    private static Map<String, String> entries(Path zip) throws IOException {
        Map<String, String> all = new LinkedHashMap<>();
        try (java.util.zip.ZipFile file = new java.util.zip.ZipFile(zip.toFile())) {
            for (ZipEntry each : java.util.Collections.list(file.entries())) all.put(each.getName(), new String(file.getInputStream(each).readAllBytes(), StandardCharsets.UTF_8));
        }
        return all;
    }

    /** By its name: why, and if it goes. */
    private static Map<String, String> told(JsonObject pack) {
        Map<String, String> all = new LinkedHashMap<>();
        for (JsonElement each : pack.getAsJsonArray("mods")) all.put(each.getAsJsonObject().get("file").getAsString(), each.getAsJsonObject().get("why").getAsString() + (each.getAsJsonObject().has("goes") ? " goes" : ""));
        return all;
    }

    private static List<String> paths(Map<String, String> entries) {
        return JsonParser.parseString(entries.get("modrinth.index.json")).getAsJsonObject().getAsJsonArray("files").asList().stream().map(one -> one.getAsJsonObject().get("path").getAsString()).sorted().toList();
    }

    /** The catalogue knows every file that is in `files` as a .jar, by its SHA-1. @param sides what the page of each project says of who plays */
    private Downloads catalogue(Map<String, String> sides) {
        return new Downloads("") {
            @Override
            Answer open(String url, Duration patience) {
                return new Answer(new ByteArrayInputStream(files.get(url)), files.get(url).length);
            }

            @Override
            JsonElement now(String url, JsonObject body) {
                JsonArray projects = new JsonArray();
                sides.forEach((id, side) -> {
                    if (url.contains(id)) projects.add(JsonParser.parseString("{id: '" + id + "', slug: '" + id + "', title: '" + id + "', client_side: '" + side + "', server_side: '" + (side.equals("only") ? "unsupported" : "required") + "'}"));
                });
                if (body == null) return projects;
                JsonObject known = new JsonObject();
                files.forEach((address, content) -> {
                    try {
                        String project = address.substring(CDN.length()).split("/")[0];
                        if (!sides.containsKey(project) || !body.getAsJsonArray("hashes").toString().contains(sha1(content))) return;
                        JsonObject release = JsonParser.parseString("{project_id: '" + project + "', files: [{hashes: {sha1: '" + sha1(content) + "', sha512: '" + sum(content) + "'}}]}").getAsJsonObject();
                        release.getAsJsonArray("files").get(0).getAsJsonObject().addProperty("url", address);
                        known.add(sha1(content), release);
                    } catch (Exception e) {
                        throw new IllegalStateException(e);
                    }
                });
                return known;
            }
        };
    }

    private void put(Server server, String url) throws IOException {
        Files.write(server.folder.root.resolve("mods/" + url.substring(url.lastIndexOf('/') + 1)), files.get(url));
    }

    @Test
    void oneThatSomebodySentWorksLikeTheOthers() throws Exception {
        JsonObject index = index("fabric-loader", mod("a-1.jar", "projectA1", "a", ""), mod("b-1.jar", "projectB1", "b", ""), mod("c-1.jar", "projectC1", "c", ""), mod("ve-1.jar", "projectD1", "ve", ""));
        index.addProperty("name", "Meu pacote\n");
        index.addProperty("versionId", "1.0");
        Map<String, String> inside = Map.of("modrinth.index.json", index.toString(), "overrides/mods/casa.jar", "de casa", "overrides/mods/sai.jar", "sai", "overrides/config/a.txt", "a", "client-overrides/options.txt", "de quem joga", "server-overrides/so.txt", "do servidor");
        Downloads downloads = catalogue(Map.of("projectA1", "required", "projectB1", "optional", "projectC1", "required", "projectD1", "only", "projectE1", "optional", "projectF1", "optional", "projectG1", "unsupported"));
        Servers servers = new Servers(data, new Ports("41040-41042", 1), Javas.ofMachine(), downloads, Map.of("fabric", new Program()), 4096);
        try {
            for (Map<String, String> wrong : List.of(Map.of("manifest.json", "{}"), Map.of("a", "b"), Map.of("modrinth.index.json", "{"), Map.of("modrinth.index.json", index("quilt-loader").toString()), Map.of("modrinth.index.json", index("forge", file("../a.jar", CDN + "projectA1/versions/1/z.jar", "required")).toString()))) {
                Path file = sent(servers, wrong);
                assertThrows(IllegalArgumentException.class, () -> servers.packs().keep(file), wrong.toString());
            }
            Files.writeString(servers.temporary().resolve("enviado"), "nem é um zip");
            assertThrows(IllegalArgumentException.class, () -> servers.packs().keep(servers.temporary().resolve("enviado")));
            for (String id : List.of("../servers/x", "", "0".repeat(32))) assertThrows(IllegalArgumentException.class, () -> servers.packs().choose(id), id);

            JsonObject kept = servers.packs().keep(sent(servers, inside));
            assertEquals("Meu pacote 1.0, fabric 1.21.1, 6", kept.get("title").getAsString() + " " + kept.get("version").getAsString() + ", " + kept.get("software").getAsString() + " " + kept.get("minecraft").getAsString() + ", " + kept.get("mods").getAsInt());
            String id = kept.get("id").getAsString();
            Server server = servers.create(JsonParser.parseString("{name: 'Um', memory: 1024, eula: true, start: false}").getAsJsonObject(), servers.packs().choose(id));
            wait(server);
            assertEquals("", server.read(one -> one.error));
            Path root = server.folder.root, stored = data.resolve("packs/" + id + ".mrpack");
            assertEquals("do servidor", Files.readString(root.resolve("so.txt")));
            assertTrue(Files.exists(root.resolve("mods/a-1.jar")) && Files.exists(root.resolve("mods/casa.jar")) && !Files.exists(root.resolve("mods/ve-1.jar")));

            //b is off, c went to another version, sai was removed, and there are four more
            mod("c-2.jar", "projectC1", "c", "elib: '*', outra");
            mod("elib.jar", "projectE1", "elib", "");
            mod("opcional.jar", "projectF1", "opcional", "");
            mod("servidor.jar", "projectG1", "servidor", "");
            Modrinth modrinth = new Modrinth(downloads);
            Addons addons = new Addons(servers, modrinth);
            PlayerPack players = new PlayerPack(servers, addons, modrinth);
            assertEquals(Map.of(), told(players.make(server, null)), "nothing besides the modpack");
            addons.turn(server, "b-1.jar", false);
            addons.remove(server, "c-1.jar");
            addons.remove(server, "sai.jar");
            for (String each : List.of("projectC1/versions/c-2.jar/c-2.jar", "projectE1/versions/elib.jar/elib.jar", "projectF1/versions/opcional.jar/opcional.jar", "projectG1/versions/servidor.jar/servidor.jar")) put(server, CDN + each);
            write(root, "mods/minha.jar", "feito em casa");
            JsonObject made = players.make(server, null);
            assertEquals(Map.of("c-2.jar", "required goes", "elib.jar", "needed goes", "opcional.jar", "optional", "servidor.jar", "unsupported", "minha.jar", "own goes"), told(made));
            assertEquals("[\"b-1.jar\",\"sai.jar\"]", made.getAsJsonObject("base").getAsJsonArray("removed").toString());
            Map<String, String> whole = entries(players.file(server, made.get("id").getAsString()));
            assertEquals(List.of("mods/a-1.jar", "mods/c-2.jar", "mods/elib.jar", "mods/ve-1.jar"), paths(whole));
            assertEquals("feito em casa", whole.get("overrides/mods/minha.jar"));
            assertTrue(whole.containsKey("overrides/mods/casa.jar") && whole.containsKey("client-overrides/options.txt") && !whole.containsKey("overrides/mods/sai.jar") && !whole.containsKey("server-overrides/so.txt"));
            JsonObject list = JsonParser.parseString(whole.get("modrinth.index.json")).getAsJsonObject();
            assertEquals("Um, 1.21.1, 0.17.2", list.get("name").getAsString() + ", " + list.getAsJsonObject("dependencies").get("minecraft").getAsString() + ", " + list.getAsJsonObject("dependencies").get("fabric-loader").getAsString());
            assertEquals("fabric", Modpack.read(list).software(), "the same format that is read here");

            String before = made.get("id").getAsString();
            made = players.make(server, Set.of("opcional.jar", "../server.jar"));
            whole = entries(players.file(server, made.get("id").getAsString()));
            assertEquals(List.of("mods/a-1.jar", "mods/opcional.jar", "mods/ve-1.jar"), paths(whole), "what the person chose");
            assertThrows(IllegalArgumentException.class, () -> players.file(server, before));

            //another version of it, which is also sent
            Backups backups = new Backups(servers);
            Upgrades upgrades = new Upgrades(servers, backups, addons, new Modpacks(modrinth), modrinth);
            assertEquals(0, upgrades.list(server).getAsJsonArray("releases").size());
            index.addProperty("versionId", "2.0");
            index.getAsJsonArray("files").remove(0);
            Map<String, String> next = new LinkedHashMap<>(inside);
            next.put("modrinth.index.json", index.toString());
            String second = servers.packs().keep(sent(servers, next)).get("id").getAsString();
            assertThrows(IllegalArgumentException.class, () -> upgrades.begin(server, servers.packs().choose(id)), "the one it has");
            upgrades.begin(server, servers.packs().choose(second));
            wait(server);
            assertFalse(upgrades.list(server).has("error"), () -> String.join("\n", server.console.last(50)));
            assertEquals("2.0", server.read(one -> one.pack.version()));
            assertFalse(Files.exists(root.resolve("mods/a-1.jar")));
            assertTrue(Files.exists(root.resolve("mods/minha.jar")));

            Path unused = data.resolve("packs/" + "a".repeat(32) + ".mrpack");
            Files.writeString(unused, "de ninguém");
            for (Path each : List.of(unused, stored, data.resolve("packs/" + second + ".mrpack"))) Files.setLastModifiedTime(each, java.nio.file.attribute.FileTime.fromMillis(0));
            servers.packs().sweep();
            assertTrue(Files.exists(stored), "a backup goes back to it");
            assertFalse(Files.exists(unused));
            servers.delete(server);
            try (var left = Files.list(data.resolve("packs"))) {
                assertEquals(0, left.count());
            }
        } finally {
            servers.close();
        }
    }

    @Test
    void whoPlaysGetsTheSameModsOfAServerWithoutAModpack() throws Exception {
        mod("a.jar", "projectA1", "a", "lib");
        mod("lib.jar", "projectB1", "lib", "");
        Downloads downloads = catalogue(Map.of("projectA1", "required", "projectB1", "unknown"));
        Program program = new Program() {
            @Override
            public Installed install(String version, Workshop workshop) throws IOException {
                return super.install(version, "0.18.1", workshop);
            }
        };
        Servers servers = new Servers(data, new Ports("41050-41052", 1), Javas.ofMachine(), downloads, Map.of("fabric", program), 4096);
        try {
            Server server = servers.create(JsonParser.parseString("{name: 'Um', software: 'fabric', version: '1.21.1', memory: 1024, eula: true, start: false}").getAsJsonObject());
            wait(server);
            Files.createDirectories(server.folder.root.resolve("mods"));
            Modrinth modrinth = new Modrinth(downloads);
            PlayerPack players = new PlayerPack(servers, new Addons(servers, modrinth), modrinth);
            put(server, CDN + "projectA1/versions/a.jar/a.jar");
            put(server, CDN + "projectB1/versions/lib.jar/lib.jar");
            JsonObject made = players.make(server, null);
            assertFalse(made.has("base"));
            assertEquals(Map.of("a.jar", "required goes", "lib.jar", "unknown goes"), told(made));
            Map<String, String> whole = entries(players.file(server, made.get("id").getAsString()));
            assertEquals(1, whole.size());
            assertEquals("0.18.1", JsonParser.parseString(whole.get("modrinth.index.json")).getAsJsonObject().getAsJsonObject("dependencies").get("fabric-loader").getAsString());
        } finally {
            servers.close();
        }
    }
}
