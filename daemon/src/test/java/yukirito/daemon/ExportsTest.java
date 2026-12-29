package yukirito.daemon;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.BooleanSupplier;
import java.util.function.Consumer;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;
import java.util.zip.ZipOutputStream;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** A server that leaves in a .zip and comes back as another one, and what is refused in one that somebody changed. */
class ExportsTest {

    private static final String ID = "abcdef0123456789";

    /** @param proxy if it has no world */
    private record Fake(boolean proxy) implements Software {
        @Override
        public String name() {
            return "Falso";
        }

        @Override
        public String about() {
            return "";
        }

        @Override
        public boolean isProxy() {
            return proxy;
        }

        @Override
        public Catalog catalog() {
            return new Catalog(List.of("1.21.1"), "1.21.1");
        }

        @Override
        public Installed install(String version, Workshop workshop) throws IOException {
            workshop.folder().write(JAR, "o oficial".getBytes(StandardCharsets.UTF_8));
            return new Installed("7", 8, LAUNCH);
        }
    }

    @TempDir
    Path data;
    private Servers servers;

    @BeforeEach
    void open() throws IOException {
        servers = new Servers(data, new Ports("41300-41308", 1), Javas.ofMachine(), new Downloads(""), Map.of("paper", new Fake(false), "velocity", new Fake(true), "custom", new Custom()), 4096);
        new Backups(servers);
    }

    @AfterEach
    void close() throws InterruptedException {
        servers.close();
    }

    private static void until(BooleanSupplier what) throws InterruptedException {
        for (int i = 0; i < 400 && !what.getAsBoolean(); i++) Thread.sleep(25);
        assertTrue(what.getAsBoolean());
    }

    private static JsonObject body(String name, String software) {
        JsonObject body = new JsonObject();
        body.addProperty("name", name);
        body.addProperty("software", software);
        body.addProperty("version", software.equals("custom") ? "" : "1.21.1");
        body.addProperty("memory", 1024);
        body.addProperty("eula", true);
        body.addProperty("start", false);
        return body;
    }

    private Server made(JsonObject body) throws Exception {
        Server server = servers.create(body);
        until(() -> server.read(one -> one.install) != Definition.Install.INSTALLING);
        assertEquals("", server.read(one -> one.error));
        return server;
    }

    private Server first(String software) throws Exception {
        Server server = made(body("Antigo", software));
        server.folder.write("server.properties", "online-mode=false\nlevel-name=world\n".getBytes());
        server.folder.write("world/level.dat", LevelTest.level("1.21.1"));
        server.folder.write("logs/latest.log", "x".getBytes());
        servers.change(server, JsonParser.parseString("{extra: [{port: 41305, use: Mapa}], flags: '-XX:+UseG1GC', environment: {SENHA: 'segredo'}}").getAsJsonObject());
        server.change(one -> {
            one.schedules.add(Agenda.read(1, JsonParser.parseString("{name:'Reinício',minute:'0',hour:'5',day:'*',month:'*',week:'*',active:true,once:false,online:true,tasks:[{action:RESTART,text:'',pause:0,warn:300}]}").getAsJsonObject()));
            one.schedules.add(Agenda.read(2, JsonParser.parseString("{name:'Uma vez',minute:'0',hour:'5',day:'1',month:'1',week:'*',active:true,once:true,online:true,tasks:[{action:STOP,text:'',pause:0}]}").getAsJsonObject()));
        });
        return server;
    }

    /** @return the .zip, already where one that was sent stays */
    private JsonObject travel(Server server, boolean variables) throws Exception {
        servers.exports().begin(server, variables);
        until(() -> {
            try {
                return !servers.exports().status(server).has("making");
            } catch (IOException e) {
                return false;
            }
        });
        assertTrue(servers.exports().status(server).has("size"), servers.exports().status(server).toString());
        Path sent = data.resolve("temporary/envio");
        Files.copy(servers.exports().file(server), sent);
        return servers.imports().keep(ID, sent);
    }

    private static JsonObject chosen(String name, String software) {
        JsonObject body = body(name, software), brought = new JsonObject();
        brought.addProperty("id", ID);
        brought.addProperty("same", true);
        brought.add("operators", new JsonArray());
        for (String choice : List.of("online", "flags", "voice", "schedules", "extra", "variables")) brought.addProperty(choice, true);
        body.add("brought", brought);
        return body;
    }

    @Test
    void itComesBackWithEverythingThatIsNotInItsFolder() throws Exception {
        Server old = first("paper");
        try (Connection database = DriverManager.getConnection("jdbc:sqlite:" + old.folder.root.resolve("plugins.db"))) {
            database.createStatement().execute("create table casas (dono text)");
            database.createStatement().execute("insert into casas values ('Ana')");
        }
        JsonObject found = travel(old, true);
        assertEquals("Antigo|paper|1.21.1|1024|-XX:+UseG1GC|false|true", String.join("|", List.of("name", "software", "version", "memory", "flags", "online", "exported").stream().map(key -> found.get(key).getAsString()).toList()));
        assertEquals("[\"SENHA\"]", found.get("variables").toString(), "never what is in them");
        assertEquals(1, found.getAsJsonArray("schedules").size(), "one that only happens once stays");
        for (String choice : List.of("online", "flags", "operators", "voice", "schedules", "extra", "variables")) {
            JsonObject body = chosen("Novo", "paper");
            body.getAsJsonObject("brought").remove(choice);
            assertTrue(assertThrows(IllegalArgumentException.class, () -> servers.create(body), choice).getMessage().startsWith("Falta escolher"), choice);
        }
        Server fresh = made(chosen("Novo", "paper"));
        Definition.Schedule schedule = fresh.read(one -> one.schedules.getFirst());
        assertEquals("Reinício 300", schedule.name() + " " + schedule.tasks().getFirst().warn());
        assertEquals("segredo", fresh.read(one -> one.environment.get("SENHA")));
        assertEquals("-XX:+UseG1GC", fresh.read(one -> one.flags));
        int port = fresh.read(one -> one.extra.getFirst().port());
        assertTrue(port != 41305, "it is still of the other one");
        assertTrue(fresh.console.after(0, 0).lines().stream().anyMatch(line -> line.contains("A porta 41305 (Mapa) agora é a " + port)));
        assertEquals("o oficial", Files.readString(fresh.folder.root.resolve("server.jar")));
        assertFalse(fresh.folder.has("logs") || fresh.folder.has(Exports.MANIFEST));
        try (Connection database = DriverManager.getConnection("jdbc:sqlite:" + fresh.folder.root.resolve("plugins.db"))) {
            assertEquals("Ana", database.createStatement().executeQuery("select dono from casas").getString(1));
        }
        servers.delete(old);
        assertThrows(IllegalArgumentException.class, () -> servers.exports().file(old));
        try (var left = Files.list(data.resolve("exports"))) {
            assertEquals(0, left.count(), "it goes away with its server");
        }
    }

    @Test
    void nothingDelicateComesWhenItIsNotWanted() throws Exception {
        JsonObject found = travel(first("paper"), false);
        assertTrue(found.getAsJsonArray("variables").isEmpty());
        JsonObject body = chosen("Novo", "paper");
        for (String choice : List.of("flags", "schedules", "extra")) body.getAsJsonObject("brought").addProperty(choice, false);
        body.getAsJsonObject("brought").remove("variables");
        Server fresh = made(body);
        boolean clean = fresh.read(one -> one.flags.isEmpty() && one.schedules.isEmpty() && one.extra.isEmpty() && one.environment.isEmpty());
        assertTrue(clean);
    }

    @Test
    void aJarOfOnesOwnComesWithItsProgram() throws Exception {
        Server old = first("custom");
        old.folder.write("server.jar", "o meu".getBytes());
        old.folder.write("run.sh", "x".getBytes());
        assertEquals("custom", travel(old, false).get("software").getAsString());
        Server fresh = made(chosen("Novo", "custom"));
        assertEquals("o meu", Files.readString(fresh.folder.root.resolve("server.jar")));
        assertTrue(fresh.folder.has("run.sh"));
        assertFalse(fresh.folder.has("logs"));
    }

    @Test
    void aProxyComesOnlyFromHere() throws Exception {
        Server old = made(body("Entrada", "velocity"));
        old.folder.write("velocity.toml", "bind = \"0.0.0.0:41300\"\nonline-mode = false\n[servers]\nonline-mode = \"127.0.0.1:41301\"\n".getBytes());
        JsonObject found = travel(old, false);
        assertTrue(found.get("proxy").getAsBoolean());
        assertFalse(found.get("online").getAsBoolean());
        assertThrows(IllegalArgumentException.class, () -> servers.create(chosen("Novo", "paper")));
        JsonObject body = chosen("Novo", "velocity");
        body.getAsJsonObject("brought").remove("operators");
        body.getAsJsonObject("brought").remove("voice");
        Server fresh = made(body);
        assertEquals("bind = \"0.0.0.0:41300\"\nonline-mode = true\n[servers]\nonline-mode = \"127.0.0.1:41301\"\n", Files.readString(fresh.folder.root.resolve("velocity.toml")));
    }

    // ---- one that somebody wrote

    private static final String FINE = "{format:1,name:'A',software:paper,version:'1.21.1',build:'7',memory:1024,java:0,flags:'',again:false,internal:false,port:25565,extra:[],schedules:[],environment:{}}";

    private JsonObject keep(String manifest, String... paths) throws IOException {
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        try (ZipOutputStream zip = new ZipOutputStream(bytes)) {
            Map<String, String> files = new LinkedHashMap<>(Map.of(Exports.MANIFEST, manifest));
            for (String path : paths) files.put(path, "x");
            for (Map.Entry<String, String> each : files.entrySet()) {
                zip.putNextEntry(new ZipEntry(each.getKey()));
                zip.write(each.getValue().getBytes(StandardCharsets.UTF_8));
                zip.closeEntry();
            }
        }
        Path sent = data.resolve("temporary/envio");
        Files.write(sent, bytes.toByteArray());
        return servers.imports().keep(ID, sent);
    }

    @Test
    void whatItSaysIsCheckedAsIfItCameFromThePage() throws Exception {
        assertEquals("A", keep(FINE).get("name").getAsString(), "it never started, and has no server.properties");
        Map<String, Consumer<JsonObject>> wrong = new LinkedHashMap<>();
        wrong.put("of a newer panel", json -> json.addProperty("format", 2));
        wrong.put("no field", json -> json.remove("flags"));
        wrong.put("another kind", json -> json.addProperty("extra", "x"));
        wrong.put("a port", json -> json.addProperty("port", 70000));
        wrong.put("a version", json -> json.addProperty("version", "../../x"));
        wrong.put("another program to run", json -> json.addProperty("flags", "-jar outro.jar"));
        wrong.put("the RAM", json -> json.addProperty("flags", "-Xmx90G"));
        wrong.put("a variable", json -> json.add("environment", JsonParser.parseString("{'A B': 'x'}")));
        wrong.put("a time", json -> json.add("schedules", JsonParser.parseString("[{name:'a',minute:'99',hour:'5',day:'*',month:'*',week:'*',active:true,once:false,online:true,tasks:[{action:START,text:'',pause:0}]}]")));
        wrong.put("a task", json -> json.add("schedules", JsonParser.parseString("[{name:'a',minute:'0',hour:'5',day:'*',month:'*',week:'*',active:true,once:false,online:true,tasks:[{action:APAGAR,text:'',pause:0}]}]")));
        wrong.forEach((why, change) -> {
            JsonObject json = JsonParser.parseString(FINE).getAsJsonObject();
            change.accept(json);
            assertThrows(IllegalArgumentException.class, () -> keep(json.toString()), why);
        });
        assertThrows(IllegalArgumentException.class, () -> keep("isto não é"));
        assertThrows(IllegalArgumentException.class, () -> keep(FINE, "../fora.txt"));
        assertEquals("", keep(FINE.replace("flags:''", "flags:'-XX:OnError=rm'")).get("flags").getAsString(), "it would run a command");
        assertEquals("", keep(FINE.replace("software:paper", "software:custom")).get("software").getAsString(), "without the jar there is nothing to run");
        assertEquals("", keep(FINE.replace("software:paper", "software:'../x'")).get("software").getAsString());
    }

    @Test
    void anotherManifestInTheFolderIsNotTheOneThatGoes() throws Exception {
        Server old = first("paper");
        old.folder.write(Exports.MANIFEST, "{}".getBytes());
        travel(old, false);
        try (ZipFile zip = new ZipFile(servers.exports().file(old).toFile())) {
            assertNotNull(zip.getEntry("world/level.dat"));
            assertTrue(new String(zip.getInputStream(zip.getEntry(Exports.MANIFEST)).readAllBytes(), StandardCharsets.UTF_8).contains("\"format\":1"));
            assertNull(zip.getEntry(Exports.PACK));
        }
        Files.setLastModifiedTime(servers.exports().file(old), java.nio.file.attribute.FileTime.fromMillis(System.currentTimeMillis() - 25 * 3_600_000));
        servers.exports().sweep(false);
        assertThrows(IllegalArgumentException.class, () -> servers.exports().file(old));
    }
}
