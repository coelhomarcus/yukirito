package yukirito.daemon;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.KeyPairGenerator;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Collections;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.BooleanSupplier;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** With a GitHub made up here, whose files are in another address, as in the real one. */
class ProjectsTest {

    /** Writes its version, and fails in the one called 6.6. */
    private static final class Fake implements Software {
        @Override
        public String name() {
            return "Falso";
        }

        @Override
        public String about() {
            return "";
        }

        @Override
        public Catalog catalog() {
            return new Catalog(List.of("6.6", "2.0", "1.0"), "2.0");
        }

        @Override
        public Installed install(String version, Workshop workshop) throws IOException {
            if (version.equals("6.6")) throw new IOException("a soma é outra");
            workshop.folder().write(JAR, version.getBytes(StandardCharsets.UTF_8));
            return new Installed("1", 8, LAUNCH);
        }
    }

    private static final String MANIFEST = """
            {"name": "Rede", "variables": {"SECRET": {"generate": 32}},
             "servers": {
               "lobby": {"program": "fake", "version": "1.0", "memory": 512, "files": "lobby", "fill": ["secret.txt"]},
               "game": {"program": "fake", "version": "1.0", "memory": 512, "access": "proxy", "port": 25611, "files": ["game", "release:game.zip"]}
             }}""";

    @TempDir
    Path data;
    private HttpServer api, other;
    private Servers servers;
    private Backups backups;
    private GitHub github;
    private Projects projects;
    /** Newest first: the tag, and what is in it. */
    private final Map<String, Map<String, String>> releases = new LinkedHashMap<>();
    private final Map<String, Map<String, String>> assets = new LinkedHashMap<>();
    private final List<String> asked = Collections.synchronizedList(new ArrayList<>()), leaked = Collections.synchronizedList(new ArrayList<>());
    private boolean isPrivate, wrongSum;
    private String pem;

    @BeforeEach
    void open() throws Exception {
        other = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        other.createContext("/", exchange -> {
            if (exchange.getRequestHeaders().containsKey("Authorization")) leaked.add(exchange.getRequestURI().toString());
            String[] path = exchange.getRequestURI().getPath().split("/");
            answer(exchange, 200, path[1].equals("zip") ? zip("owner-repo-abc/", releases.get(path[2])) : zip("", assets.get(path[2])));
        });
        other.start();
        api = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        api.createContext("/", this::api);
        api.start();
        servers = new Servers(data, new Ports("41100-41110", 1), Javas.ofMachine(), new Downloads(""), new LinkedHashMap<>(Map.of("fake", new Fake(), "custom", new Custom())), 8192);
        backups = new Backups(servers);
        github = new GitHub(data, "http://127.0.0.1:" + api.getAddress().getPort());
        Modrinth modrinth = new Modrinth(servers.downloads());
        projects = new Projects(servers, backups, new Upgrades(servers, backups, new Addons(servers, modrinth), new Modpacks(modrinth), modrinth), github);
        release("v1", MANIFEST, Map.of("lobby/config.yml", "one", "lobby/plugins/a.jar", "a1", "lobby/secret.txt", "s=${SECRET} p=${port.game} $${kept}", "lobby/old.txt", "old", "game/x.txt", "x"), Map.of("server.txt", "g1"));
    }

    @AfterEach
    void close() throws InterruptedException {
        servers.close();
        api.stop(0);
        other.stop(0);
    }

    private void release(String tag, String manifest, Map<String, String> files, Map<String, String> asset) {
        Map<String, Map<String, String>> before = new LinkedHashMap<>(releases);
        Map<String, String> all = new LinkedHashMap<>(files);
        all.put("yukirito.json", manifest);
        releases.clear();
        releases.put(tag, all);
        releases.putAll(before);
        assets.put(tag, asset);
    }

    private static byte[] zip(String folder, Map<String, String> files) throws IOException {
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        try (ZipOutputStream zip = new ZipOutputStream(bytes)) {
            for (Map.Entry<String, String> each : files.entrySet()) {
                ZipEntry entry = new ZipEntry(folder + each.getKey());
                entry.setTime(0);
                zip.putNextEntry(entry);
                zip.write(each.getValue().getBytes(StandardCharsets.UTF_8));
            }
        }
        return bytes.toByteArray();
    }

    private static void answer(HttpExchange exchange, int status, byte[] body) throws IOException {
        try (exchange) {
            exchange.sendResponseHeaders(status, body.length == 0 ? -1 : body.length);
            if (body.length > 0) exchange.getResponseBody().write(body);
        }
    }

    private void api(HttpExchange exchange) throws IOException {
        String path = exchange.getRequestURI().getPath(), token = exchange.getRequestHeaders().getFirst("Authorization");
        asked.add(path);
        boolean signed = token != null && token.startsWith("Bearer ey"), allowed = !isPrivate || "Bearer installed".equals(token);
        JsonObject json = new JsonObject();
        if (path.equals("/app-manifests/thecode/conversions")) {
            json = JsonParser.parseString("{id: 7, slug: 'yukirito-x', html_url: 'https://github.com/apps/yukirito-x', owner: {login: 'owner'}}").getAsJsonObject();
            json.addProperty("pem", pem);
        } else if (path.equals("/repos/owner/repo/installation") && signed) {
            json.addProperty("id", 9);
        } else if (path.equals("/app/installations/9/access_tokens") && signed) {
            json.addProperty("token", "installed");
        } else if (path.equals("/app/installations") && signed) {
            answer(exchange, 200, "[{\"id\": 9}]".getBytes(StandardCharsets.UTF_8));
            return;
        } else if (path.equals("/installation/repositories") && "Bearer installed".equals(token)) {
            JsonArray all = new JsonArray();
            all.add(repository());
            json.add("repositories", all);
        } else if (!path.startsWith("/repos/owner/repo") || !allowed) {
            answer(exchange, 404, new byte[0]);
            return;
        } else if (path.equals("/repos/owner/repo")) {
            json = repository();
        } else if (path.equals("/repos/owner/repo/releases")) {
            JsonArray all = new JsonArray();
            int at = releases.size();
            for (String tag : releases.keySet()) {
                JsonObject one = JsonParser.parseString("{draft: false, prerelease: false, body: 'Notas'}").getAsJsonObject(), asset = new JsonObject();
                byte[] file = zip("", assets.get(tag));
                one.addProperty("id", tag.substring(1));
                one.addProperty("tag_name", tag);
                one.addProperty("published_at", "2026-01-0" + at-- + "T00:00:00Z");
                asset.addProperty("id", tag.substring(1));
                asset.addProperty("name", "game.zip");
                asset.addProperty("size", file.length);
                asset.addProperty("digest", "sha256:" + (wrongSum ? "00" : sum(file)));
                JsonArray list = new JsonArray();
                list.add(asset);
                one.add("assets", list);
                all.add(one);
            }
            answer(exchange, 200, all.toString().getBytes(StandardCharsets.UTF_8));
            return;
        } else if (path.equals("/repos/owner/repo/contents/yukirito.json")) {
            String text = releases.get(exchange.getRequestURI().getQuery().replace("ref=refs/tags/", "")).get("yukirito.json");
            answer(exchange, text == null ? 404 : 200, text == null ? new byte[0] : text.getBytes(StandardCharsets.UTF_8));
            return;
        } else {
            String base = "http://127.0.0.1:" + other.getAddress().getPort();
            if (path.contains("/zipball/")) exchange.getResponseHeaders().add("Location", base + "/zip/" + path.substring(path.lastIndexOf('/') + 1));
            else exchange.getResponseHeaders().add("Location", base + "/asset/v" + path.substring(path.lastIndexOf('/') + 1));
            answer(exchange, 302, new byte[0]);
            return;
        }
        answer(exchange, 200, json.toString().getBytes(StandardCharsets.UTF_8));
    }

    private JsonObject repository() {
        JsonObject json = JsonParser.parseString("{full_name: 'owner/repo', description: null, default_branch: 'main'}").getAsJsonObject();
        json.addProperty("private", isPrivate);
        return json;
    }

    private static String sum(byte[] bytes) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    private static void until(BooleanSupplier what) throws InterruptedException {
        for (int i = 0; i < 400 && !what.getAsBoolean(); i++) Thread.sleep(25);
        assertTrue(what.getAsBoolean());
    }

    private static JsonObject body(String... keys) {
        JsonObject body = JsonParser.parseString("{repository: 'https://github.com/owner/repo', branch: '', version: 'release-1', eula: true, user: 'eu', start: false, servers: {}}").getAsJsonObject();
        for (String key : keys) body.getAsJsonObject("servers").add(key, JsonParser.parseString("{name: 'S " + key + "', memory: 512, port: " + (key.equals("game") ? 25611 : 41100) + "}"));
        return body;
    }

    private Server made(String key) {
        return servers.all().stream().filter(one -> one.read(definition -> definition.origin != null && definition.origin.key().equals(key))).findFirst().orElseThrow();
    }

    private String create(String... keys) throws Exception {
        String id = projects.create(body(keys)).get("id").getAsString();
        until(() -> servers.all().stream().allMatch(one -> one.read(definition -> definition.install) != Definition.Install.INSTALLING));
        for (Server one : servers.all()) assertEquals("", one.read(definition -> definition.error));
        return id;
    }

    private JsonObject state() {
        return projects.list().getAsJsonArray("projects").get(0).getAsJsonObject();
    }

    private JsonObject plan(String id, String version, Map<String, String> given) throws Exception {
        projects.refresh(id);
        projects.prepare(id, version, given);
        until(() -> !state().has("doing"));
        assertFalse(state().has("error"), () -> state().get("error").getAsString());
        return state().getAsJsonObject("plan");
    }

    private void update(String id, String version, Map<String, Set<String>> chosen) throws Exception {
        projects.update(id, version, chosen);
        until(() -> !state().has("doing"));
    }

    private static String text(Server server, String path) throws IOException {
        return Files.readString(server.folder.root.resolve(path));
    }

    @Test
    void itMakesTheServersOfARepository() throws Exception {
        JsonObject preview = projects.preview("owner/repo", null, "");
        assertEquals(2, preview.getAsJsonArray("servers").size());
        assertEquals(25611, preview.getAsJsonArray("servers").get(1).getAsJsonObject().get("port").getAsInt());
        create("lobby", "game");
        Server lobby = made("lobby"), game = made("game");
        String secret = lobby.read(one -> one.environment.get("SECRET"));
        assertTrue(secret.matches("[a-z0-9]{32}"));
        assertEquals(secret, game.read(one -> one.environment.get("SECRET")));
        assertEquals("s=" + secret + " p=25611 ${kept}", text(lobby, "secret.txt"));
        assertEquals("g1", text(game, "server.txt"));
        assertEquals("x", text(game, "x.txt"));
        assertEquals("1.0", text(lobby, "server.jar"));
        assertEquals(1, asked.stream().filter(path -> path.contains("/zipball/")).count(), "both use the same");
        assertFalse(projects.list().toString().contains(secret));
        until(() -> servers.temporary().toFile().list().length == 0);
    }

    @Test
    void allOrNone() throws Exception {
        JsonObject wrong = body("lobby", "game");
        wrong.getAsJsonObject("servers").getAsJsonObject("game").addProperty("memory", 1);
        assertThrows(IllegalArgumentException.class, () -> projects.create(wrong));
        assertTrue(servers.all().isEmpty());
        assertEquals(0, projects.list().getAsJsonArray("projects").size());
        assertEquals(0, data.resolve("projects").toFile().list().length);
        JsonObject eula = body("lobby");
        eula.addProperty("eula", false);
        assertThrows(IllegalArgumentException.class, () -> projects.create(eula));
    }

    @Test
    void whatChangedHereStaysUnlessChosen() throws Exception {
        String id = create("lobby", "game");
        Server lobby = made("lobby");
        lobby.folder.write("config.yml", "mine".getBytes(StandardCharsets.UTF_8));
        lobby.folder.write("plugins/a.jar", "mine".getBytes(StandardCharsets.UTF_8));
        lobby.folder.write("plugins/own.jar", "own".getBytes(StandardCharsets.UTF_8));
        lobby.folder.newFolder("world");
        lobby.folder.write("world/level.dat", "w".getBytes(StandardCharsets.UTF_8));
        Map<String, String> files = Map.of("lobby/config.yml", "two", "lobby/plugins/a.jar", "a2", "lobby/new.txt", "new", "lobby/world/level.dat", "theirs", "lobby/secret.txt", "s=${SECRET} p=${port.game} $${kept}", "game/x.txt", "x");
        release("v2", MANIFEST.replaceFirst("1\\.0", "2.0"), files, Map.of("server.txt", "g1"));
        assertEquals("v2", state(id).getAsJsonObject("next").get("label").getAsString());
        JsonObject plan = plan(id, "release-2", Map.of()), change = plan.getAsJsonArray("changes").get(0).getAsJsonObject();
        assertEquals("[\"config.yml\",\"plugins/a.jar\"]", change.get("both").toString());
        assertEquals("[\"new.txt\"]", change.get("put").toString());
        assertEquals("[\"old.txt\"]", change.get("gone").toString());
        assertEquals("2.0", change.get("program").getAsString());
        assertEquals("1.0", text(lobby, "server.jar"), "looking changes nothing");
        update(id, "release-2", Map.of(lobby.id, Set.of("plugins/a.jar", "world/level.dat")));
        assertFalse(state().has("error"));
        assertEquals("mine", text(lobby, "config.yml"));
        assertEquals("a2", text(lobby, "plugins/a.jar"));
        assertEquals("own", text(lobby, "plugins/own.jar"));
        assertEquals("w", text(lobby, "world/level.dat"));
        assertEquals("new", text(lobby, "new.txt"));
        assertEquals("2.0", text(lobby, "server.jar"));
        assertFalse(lobby.folder.has("old.txt"));
        assertFalse(state().has("next"));
        assertEquals(1, backups.list(lobby).getAsJsonArray("backups").size());
        assertEquals(0, backups.list(made("game")).getAsJsonArray("backups").size(), "nothing changed in it");
        assertEquals("v2", made("game").read(one -> one.origin.label()));
    }

    private JsonObject state(String id) {
        projects.refresh(id);
        return state();
    }

    @Test
    void theOneThatFailsGoesBackAndTheNextStay() throws Exception {
        String id = create("lobby", "game");
        release("v2", MANIFEST.replace("1.0", "6.6"), Map.of("lobby/config.yml", "two", "lobby/secret.txt", "", "game/x.txt", "y"), Map.of("server.txt", "g2"));
        plan(id, "release-2", Map.of());
        update(id, "release-2", Map.of());
        assertTrue(state().get("error").getAsString().contains("O servidor seguinte não foi tocado"), state().get("error").getAsString());
        Server lobby = made("lobby");
        assertEquals("one", text(lobby, "config.yml"));
        assertEquals("old", text(lobby, "old.txt"));
        assertEquals("1.0", text(lobby, "server.jar"));
        assertEquals("v1", lobby.read(one -> one.origin.label()));
        assertEquals("x", text(made("game"), "x.txt"));
        assertEquals("v2", state().getAsJsonObject("next").get("label").getAsString());
        assertEquals("[]", plan(id, "release-2", Map.of()).getAsJsonArray("changes").get(0).getAsJsonObject().get("both").toString(), "what it had is still known");
    }

    @Test
    void theBackupTakesTheVersionWithIt() throws Exception {
        String id = create("lobby");
        Server lobby = made("lobby");
        release("v2", MANIFEST.replace("\"generate\": 32}", "\"generate\": 32}, \"MODE\": \"two\""), Map.of("lobby/config.yml", "two", "lobby/secret.txt", ""), Map.of());
        plan(id, "release-2", Map.of());
        update(id, "release-2", Map.of());
        assertEquals("two", lobby.read(one -> one.environment.get("MODE")));
        backups.restore(lobby, backups.list(lobby).getAsJsonArray("backups").get(0).getAsJsonObject().get("name").getAsString());
        until(() -> lobby.busy() == null);
        assertEquals("v1", lobby.read(one -> one.origin.label()));
        assertNull(lobby.read(one -> one.environment.get("MODE")));
        assertEquals("one", text(lobby, "config.yml"));
        lobby.folder.write("config.yml", "in the middle".getBytes(StandardCharsets.UTF_8));
        String name = backups.list(lobby).getAsJsonArray("backups").get(0).getAsJsonObject().get("name").getAsString();
        lobby.change(one -> one.undo = name);
        backups.recover(); //as when the daemon stopped there
        until(() -> lobby.busy() == null && lobby.read(one -> one.undo).isEmpty());
        assertEquals("one", text(lobby, "config.yml"));
        assertTrue(plan(id, "release-2", Map.of()).getAsJsonArray("changes").get(0).getAsJsonObject().getAsJsonArray("both").isEmpty());
    }

    @Test
    void newServersAreOfferedAndOldOnesStay() throws Exception {
        String id = create("lobby", "game");
        String next = MANIFEST.replace("\"game\":", "\"arena\":").replace("\"generate\": 32}", "\"generate\": 32}, \"TOKEN\": {\"ask\": \"Qual o token?\"}");
        release("v2", next, Map.of("lobby/config.yml", "two", "lobby/secret.txt", "${TOKEN}", "game/x.txt", "x"), Map.of("server.txt", "g1"));
        JsonObject plan = plan(id, "release-2", Map.of());
        assertEquals("Qual o token?", plan.getAsJsonObject("asked").get("TOKEN").getAsString());
        assertThrows(IllegalArgumentException.class, () -> projects.update(id, "release-2", Map.of()));
        plan = plan(id, "release-2", Map.of("TOKEN", "abc"));
        assertEquals("[\"" + made("game").id + "\"]", plan.get("left").toString());
        update(id, "release-2", Map.of());
        assertFalse(state().has("error"));
        assertEquals("abc", text(made("lobby"), "secret.txt"));
        assertEquals("v1", made("game").read(one -> one.origin.label()));
        assertEquals("[\"arena\"]", state().get("missing").toString());
        assertFalse(state().has("next"), "the one that left the file doesn't count");
        projects.more(id, JsonParser.parseString("{eula: true, start: false, servers: {arena: {name: 'Arena', memory: 512, port: 25612}}}").getAsJsonObject());
        until(() -> made("arena").read(one -> one.install) == Definition.Install.READY);
        assertEquals("[]", state().get("missing").toString());
        projects.drop(id);
        assertEquals(3, servers.all().size());
        assertTrue(servers.all().stream().allMatch(one -> one.read(definition -> definition.origin) == null));
    }

    @Test
    void whatTheProgramWritesIsNotAChangeOfAnybody() throws Exception {
        Path folder = Files.createDirectories(data.resolve("one")), temporary = Files.createDirectories(data.resolve("two")), tree = Files.createDirectories(data.resolve("tree"));
        Folder server = new Folder(folder, temporary, 0);
        for (String name : List.of("a.yml", "b.yml", "server.properties")) server.write(name, "motd=1\n".getBytes(StandardCharsets.UTF_8));
        Map<String, String> sums = new LinkedHashMap<>();
        for (String name : List.of("a.yml", "b.yml", "server.properties")) sums.put(name, Merge.sum(server, name));
        Placed placed = new Placed(sums, Map.of(), false);
        server.write("b.yml", "mine".getBytes(StandardCharsets.UTF_8));
        Map<String, String> found = placed.untouched(server);
        server.write("a.yml", "motd=1\nmore=2\n".getBytes(StandardCharsets.UTF_8));
        server.write("b.yml", "mine\nmore".getBytes(StandardCharsets.UTF_8));
        placed = placed.settle(server, found);
        server.write("server.properties", "#Mon Jan 01\nserver-port=25601\nmotd=1\n".getBytes(StandardCharsets.UTF_8));
        for (String name : List.of("a.yml", "b.yml", "server.properties")) Files.writeString(tree.resolve(name), "motd=2\n");
        Merge merge = Merge.of(server, tree, placed, path -> false);
        assertEquals(List.of("a.yml", "server.properties"), merge.put());
        assertEquals(List.of("b.yml"), merge.both());
    }

    /** Somebody may be faster than the program. */
    @Test
    void aChangeRightAfterTheFirstStartIsOfWhoMadeIt() throws Exception {
        String id = create("lobby");
        Server lobby = made("lobby");
        lobby.begin();
        lobby.folder.write("config.yml", "one, by the program".getBytes(StandardCharsets.UTF_8));
        lobby.folder.write("old.txt", "old, by the program".getBytes(StandardCharsets.UTF_8));
        lobby.settle();
        lobby.folder.write("config.yml", "mine".getBytes(StandardCharsets.UTF_8));
        release("v2", MANIFEST, Map.of("lobby/config.yml", "two", "lobby/plugins/a.jar", "a1", "lobby/secret.txt", "s=${SECRET} p=${port.game} $${kept}", "lobby/old.txt", "new", "game/x.txt", "x"), Map.of("server.txt", "g1"));
        JsonObject change = plan(id, "release-2", Map.of()).getAsJsonArray("changes").get(0).getAsJsonObject();
        assertEquals("[\"config.yml\"]", change.get("both").toString());
        assertEquals("[\"old.txt\"]", change.get("put").toString());
    }

    /** Whoever closes the window while it is being downloaded doesn't leave anything behind. */
    @Test
    void givingUpLeavesNothing() throws Exception {
        String id = create("lobby");
        projects.prepare(id, "release-1", Map.of());
        projects.dismiss(id);
        until(() -> !state().has("doing"));
        assertFalse(state().has("plan") || state().has("error"));
        until(() -> {
            String[] left = data.resolve("temporary").toFile().list();
            return left != null && left.length == 0;
        });
    }

    @Test
    void nothingLeavesTheFolderAndNothingIsTakenWrong() throws Exception {
        assets.put("v1", Map.of("../../out.txt", "x"));
        projects.create(body("game"));
        until(() -> made("game").read(one -> one.install) == Definition.Install.FAILED);
        assertFalse(Files.exists(data.resolve("out.txt")) || Files.exists(data.resolve("files/out.txt")) || Files.exists(data.resolve("temporary/out.txt")));
        assets.put("v1", Map.of("server.txt", "g1"));
        Thread.sleep(700); //until nobody else is using what was seen of the version before
        Server game = made("game");
        game.install(false);
        until(() -> game.read(one -> one.install) != Definition.Install.INSTALLING);
        assertEquals("", game.read(one -> one.error));
        assertEquals("g1", text(game, "server.txt"));
        servers.delete(game);
        Thread.sleep(700);
        wrongSum = true;
        projects.create(body("game"));
        until(() -> made("game").read(one -> one.install) == Definition.Install.FAILED);
        assertTrue(made("game").read(one -> one.error).contains("SHA-256"));
        for (String given : List.of("", "owner", "owner/..", "../x", "https://example.com/owner/repo", "owner/re po")) assertThrows(IllegalArgumentException.class, () -> GitHub.nameOf(given), given);
        assertEquals("owner/repo", GitHub.nameOf("https://github.com/owner/repo.git"));
        assertEquals("owner/repo", GitHub.nameOf("github.com/owner/repo/tree/main?x=1"));
    }

    @Test
    void thePrivateOnesNeedTheConnectionAndTheKeyStaysHere() throws Exception {
        isPrivate = true;
        assertThrows(IllegalArgumentException.class, () -> projects.preview("owner/repo", null, ""));
        byte[] whole = KeyPairGenerator.getInstance("RSA").generateKeyPair().getPrivate().getEncoded();
        byte[] old = java.util.Arrays.copyOfRange(whole, 26, whole.length); //the form GitHub uses is what is inside of this one
        pem = "-----BEGIN RSA PRIVATE KEY-----\n" + Base64.getMimeEncoder().encodeToString(old) + "\n-----END RSA PRIVATE KEY-----\n";
        JsonObject begun = github.connect("https://painel.example.com", "");
        String url = begun.get("url").getAsString(), state = url.substring(url.indexOf("state=") + 6);
        JsonObject manifest = JsonParser.parseString(begun.get("manifest").getAsString()).getAsJsonObject();
        assertEquals("{\"contents\":\"read\",\"metadata\":\"read\"}", manifest.get("default_permissions").toString());
        assertFalse(manifest.get("public").getAsBoolean());
        assertThrows(IllegalArgumentException.class, () -> github.connected("thecode", "x".repeat(32)));
        JsonObject status = github.connected("thecode", state);
        assertTrue(status.get("connected").getAsBoolean());
        assertFalse(status.toString().contains("PRIVATE"));
        assertThrows(IllegalArgumentException.class, () -> github.connected("thecode", state), "only once");
        assertEquals(1, projects.repositories().getAsJsonArray("repositories").size());
        create("lobby", "game");
        assertEquals("g1", text(made("game"), "server.txt"));
        assertEquals(List.of(), leaked, "the token is only for GitHub");
        for (Server one : servers.all()) assertFalse(one.read(definition -> definition.environment).toString().contains("installed"));
        if (!System.getProperty("os.name").startsWith("Windows")) assertEquals("rw-------", java.nio.file.attribute.PosixFilePermissions.toString(Files.getPosixFilePermissions(data.resolve("github.json"))));
        assertNotEquals("", new GitHub(data).status().get("owner").getAsString());
        github.forget();
        assertFalse(Files.exists(data.resolve("github.json")));
    }
}
