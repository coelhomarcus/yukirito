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
    private static final class Program implements Software {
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
        public Installed install(String version, Workshop workshop) {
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
                file("mods/ajuda.jar", CDN + "projectD1/versions/1/ajuda.jar", "required", "fabric.mod.json", "{\"id\": \"ajuda\", \"depends\": {\"base\": \"*\"}}"), file("mods/base.jar", CDN + "projectE1/versions/1/base.jar", "required", "META-INF/mods.toml", "[[mods]]\nmodId = \"base\""), file("mods/joga.jar", CDN + "projectB1/versions/1/joga.jar", "unsupported"),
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
}
