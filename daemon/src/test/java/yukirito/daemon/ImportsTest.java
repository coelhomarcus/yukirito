package yukirito.daemon;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.function.BooleanSupplier;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Servers from other places: what is recognized in them, what is refused, and that nothing of what came counts without being chosen. */
class ImportsTest {

    private static final String ID = "abcdef0123456789", OPS = "[{\"uuid\":\"1\",\"name\":\"Ana\",\"level\":4},{\"uuid\":\"2\",\"name\":\"Beto\",\"level\":4}]";

    /** Installs at once, and says which build it was asked for. */
    private static final class Fake implements Software {
        private final CountDownLatch wait;

        private Fake(CountDownLatch wait) {
            this.wait = wait;
        }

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
            return new Catalog(List.of("1.21.4", "1.21.1", "1.20.1"), "1.21.4");
        }

        @Override
        public Installed install(String version, Workshop workshop) throws IOException {
            return install(version, "o mais novo", workshop);
        }

        @Override
        public Installed install(String version, String build, Workshop workshop) throws IOException {
            try {
                wait.await();
            } catch (InterruptedException e) {
                throw new IOException("parou no meio");
            }
            workshop.folder().write("libraries/programa.jar", build.getBytes(StandardCharsets.UTF_8));
            return new Installed(build, 8, LAUNCH);
        }
    }

    @TempDir
    Path data;
    private Servers servers;
    private Map<String, Software> software;
    private final CountDownLatch gate = new CountDownLatch(1);

    @BeforeEach
    void open() throws IOException {
        software = new LinkedHashMap<>();
        for (String id : List.of("paper", "purpur", "vanilla", "fabric", "forge", "neoforge")) software.put(id, new Fake(gate));
        software.put("custom", new Custom());
        servers = again();
    }

    private Servers again() throws IOException {
        return new Servers(data, new Ports("41000-41005", 1), Javas.ofMachine(), new Downloads(""), software, 4096);
    }

    @AfterEach
    void close() throws InterruptedException {
        gate.countDown();
        servers.close();
    }

    // ---- what is sent

    /** The files of a server, with what every one has. */
    private static Map<String, byte[]> files(String... paths) {
        Map<String, byte[]> files = new LinkedHashMap<>();
        files.put("server.properties", "#de lá\nonline-mode=false\nserver-port=25570\nenable-rcon=true\nrcon.password=abc\nmotd=Oi\n".getBytes(StandardCharsets.UTF_8));
        for (String path : paths) files.put(path, "x".getBytes());
        return files;
    }

    private static byte[] zip(String root, Map<String, byte[]> files) throws IOException {
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        try (ZipOutputStream zip = new ZipOutputStream(bytes, StandardCharsets.UTF_8)) {
            for (Map.Entry<String, byte[]> each : files.entrySet()) {
                zip.putNextEntry(new ZipEntry(root + each.getKey()));
                zip.write(each.getValue());
                zip.closeEntry();
            }
        }
        return bytes.toByteArray();
    }

    private JsonObject keep(byte[] zip) throws IOException {
        Path sent = data.resolve("temporary/envio-" + ID);
        Files.write(sent, zip);
        return servers.imports().keep(ID, sent);
    }

    private String said(byte[] zip) {
        return assertThrows(IllegalArgumentException.class, () -> keep(zip)).getMessage();
    }

    private void is(String software, String version, String build, String like, Map<String, byte[]> files) throws IOException {
        JsonObject found = keep(zip("antigo/", files));
        assertEquals(List.of(software, version, build, like), List.of(found.get("software").getAsString(), found.get("version").getAsString(), found.get("build").getAsString(), found.get("like").getAsString()));
    }

    private static Map<String, byte[]> with(Map<String, byte[]> files, String path, String text) {
        files.put(path, text.getBytes(StandardCharsets.UTF_8));
        return files;
    }

    private static Map<String, byte[]> with(Map<String, byte[]> files, String path, byte[] content) {
        files.put(path, content);
        return files;
    }

    @Test
    void eachProgramIsKnownByWhatItLeaves() throws IOException {
        is("neoforge", "1.21.1", "21.1.211", "", files("libraries/net/neoforged/neoforge/21.1.211/unix_args.txt"));
        is("neoforge", "1.21.1", "21.1.90", "", with(files("libraries/net/neoforged/neoforge/21.1.211/unix_args.txt", "libraries/net/neoforged/neoforge/21.1.90/unix_args.txt"), "run.sh",
                "#!/bin/sh\n# java @libraries/net/neoforged/neoforge/21.1.211/unix_args.txt\njava @user_jvm_args.txt @libraries/net/neoforged/neoforge/21.1.90/unix_args.txt\n"));
        is("neoforge", "1.21.1", "21.1.211", "", with(files("mods/a.jar"), "variables.txt", "MINECRAFT_VERSION=1.21.1\nMODLOADER=NeoForge\nMODLOADER_VERSION=21.1.211\n"));
        is("forge", "1.20.1", "47.4.0", "", files("libraries/net/minecraftforge/forge/1.20.1-47.4.0/unix_args.txt"));
        is("forge", "1.12.2", "14.23.5.2860", "", files("forge-1.12.2-14.23.5.2860.jar"));
        is("fabric", "1.21.1", "0.16.5", "", with(files(), "iniciar.jar", zip("", with(new LinkedHashMap<>(), "install.properties", "fabric-loader-version=0.16.5\ngame-version=1.21.1\n"))));
        is("fabric", "1.20.1", "0.15.0", "", files("libraries/net/fabricmc/fabric-loader/0.15.0/a.jar", ".fabric/server/1.20.1-server.jar"));
        is("paper", "1.20.1", "", "", with(files("plugins/a.jar"), "version_history.json", "{\"currentVersion\":\"git-Paper-196 (MC: 1.20.1)\"}"));
        is("paper", "1.21.4", "", "", with(files("spigot.yml", "bukkit.yml"), "version_history.json", "{\"currentVersion\":\"1.21.4-232-12d8fe0 (MC: 1.21.4)\"}"));
        is("purpur", "1.21.4", "", "", with(files("purpur.yml", "paper.yml"), "version_history.json", "{\"currentVersion\":\"1.21.4-2416-a@b\"}"));
        is("paper", "1.20.1", "", "Spigot", with(files("spigot.yml", "bukkit.yml"), "spigot.jar", zip("", with(new LinkedHashMap<>(), "version.json", "{\"id\":\"1.20.1\"}"))));
        is("vanilla", "1.21.1", "", "", with(files(), "server.jar", zip("", with(new LinkedHashMap<>(), "version.json", "{\"id\":\"1.21.1\",\"name\":\"1.21.1\"}"))));
    }

    @Test
    void whatIsNotCertainIsLeftForThePerson() throws IOException {
        is("", "", "", "", files("mods/a.jar"));
        is("", "1.20.1", "", "", with(files("mods/a.jar"), "world/level.dat", LevelTest.level("1.20.1")));
        is("", "", "", "", files("libraries/net/minecraftforge/forge/1.20.1-47.4.0/a", "libraries/net/neoforged/neoforge/21.1.211/a"));
        is("", "", "", "", with(files("mods/a.jar"), "server.jar", "não é um jar"));
    }

    @Test
    void whatCannotComeSaysWhy() throws IOException {
        assertTrue(said(zip("", files("quilt-server-launch.jar"))).contains("Quilt"));
        assertTrue(said(zip("", files("mohist-1.20.1.jar"))).contains("Mohist"));
        assertTrue(said(zip("", with(files(), "version_history.json", "{\"currentVersion\":\"git-Folia-1 (MC: 1.20.1)\"}"))).contains("Folia"));
        Map<String, byte[]> two = new LinkedHashMap<>();
        for (String place : List.of("rede/lobby/", "rede/mundo/")) files().forEach((path, content) -> two.put(place + path, content));
        assertTrue(said(zip("", two)).contains("2 servidores: rede/lobby, rede/mundo"));
        assertTrue(said(zip("", Map.of("velocity.toml", new byte[1]))).contains("proxy"));
        assertTrue(said(zip("", Map.of("world/level.dat", new byte[1]))).contains("só tem um mundo"));
        assertTrue(said(zip("", Map.of("a.txt", new byte[1]))).contains("Não achei"));
        assertTrue(said("isto não é um zip".getBytes()).contains("não é um .zip"));
        for (String wrong : List.of("../fora.txt", "a/../../fora.txt", "/etc/passwd", "a\\..\\..\\fora.txt")) assertThrows(IllegalArgumentException.class, () -> keep(zip("", with(files(), wrong, "x"))), wrong);
        try (var left = Files.list(data.resolve("imports"))) {
            assertEquals(0, left.count(), "nothing refused is kept");
        }
    }

    @Test
    void aCopyDeeperInsideIsNotAnotherServer() throws IOException {
        JsonObject found = keep(zip("antigo/", files("backups/ontem/server.properties", "__MACOSX/server.properties")));
        assertEquals("antigo", found.get("name").getAsString());
    }

    @Test
    void howItWasStartedIsOnlyRead() throws IOException {
        JsonObject found = keep(zip("", with(files("mods/a.jar", "mods/b.jar.disabled", "world/playerdata/1.dat"), "user_jvm_args.txt", "# -Xmx2G\n-Xmx6G -Xms4G -XX:+UseG1GC -Dfoo=bar -XX:OnError=rm -javaagent:a.jar\n")));
        assertEquals(6144, found.get("memory").getAsInt());
        assertEquals("-XX:+UseG1GC -Dfoo=bar", found.get("flags").getAsString());
        assertEquals(List.of(1, 1, 1), List.of(found.get("mods").getAsInt(), found.get("modsOff").getAsInt(), found.get("players").getAsInt()));
        assertFalse(found.get("online").getAsBoolean());
        assertTrue(found.get("remote").getAsBoolean());
        assertEquals(25570, found.get("port").getAsInt());
        assertEquals(3000, keep(zip("", with(files(), "start.bat", "@echo off\nREM java -Xmx9G\necho \"java -Xmx8G\"\njava -Xms1G -Xmx3000M -jar server.jar nogui\n"))).get("memory").getAsInt());
        assertEquals(0, keep(zip("", with(files(), "start.sh", "java -Xmx$RAM -jar server.jar\n"))).get("memory").getAsInt());
    }

    // ---- the server that is made with it

    private static JsonObject body(String... operators) {
        JsonObject brought = new JsonObject(), body = new JsonObject();
        JsonArray kept = new JsonArray();
        for (String name : operators) kept.add(name);
        brought.addProperty("id", ID);
        brought.addProperty("online", true);
        brought.addProperty("flags", false);
        brought.addProperty("voice", true);
        brought.addProperty("same", true);
        brought.add("operators", kept);
        body.add("brought", brought);
        body.addProperty("name", "Antigo");
        body.addProperty("software", "neoforge");
        body.addProperty("version", "1.21.1");
        body.addProperty("memory", 1024);
        body.addProperty("eula", true);
        body.addProperty("start", false);
        return body;
    }

    private byte[] old() throws IOException {
        Map<String, byte[]> files = files("libraries/net/neoforged/neoforge/21.1.211/unix_args.txt", "mods/a.jar", "mods/b.jar.disabled", "config/a.toml", "logs/latest.log", "run.sh", "server.jar");
        with(files, "user_jvm_args.txt", "-Xmx6G -XX:+UseG1GC\n");
        with(files, "eula.txt", "eula=false\n");
        with(files, "ops.json", OPS);
        with(files, "ops.txt", "Ana\nCaio\n");
        with(files, "config/voicechat/voicechat-server.properties", "port=24454\nbind_address=\n");
        return zip("antigo/", with(files, "world/level.dat", LevelTest.level("1.21.1")));
    }

    private static void until(BooleanSupplier what) throws InterruptedException {
        for (int i = 0; i < 400 && !what.getAsBoolean(); i++) Thread.sleep(25);
        assertTrue(what.getAsBoolean());
    }

    private static String read(Server server, String path) throws IOException {
        return Files.readString(server.folder.root.resolve(path));
    }

    @Test
    void itComesAsThePersonChose() throws Exception {
        gate.countDown();
        keep(old());
        Server server = servers.create(body("ana"));
        until(() -> server.read(one -> one.install) == Definition.Install.READY);
        String options = read(server, "server.properties");
        assertTrue(options.contains("online-mode=true\n") && options.contains("enable-rcon=false\n"), options);
        assertTrue(options.startsWith("#de lá\n") && options.contains("motd=Oi\n"), "the rest is as it came");
        assertTrue(read(server, "ops.json").contains("Ana") && !read(server, "ops.json").contains("Beto"));
        assertEquals("Ana\n", read(server, "ops.txt"));
        assertArrayEquals(LevelTest.level("1.21.1"), Files.readAllBytes(server.folder.root.resolve("world/level.dat")));
        for (String path : List.of("mods/a.jar", "mods/b.jar.disabled", "config/a.toml")) assertEquals("x", read(server, path));
        for (String path : List.of("logs", "run.sh", "server.jar", "user_jvm_args.txt", "libraries/net")) assertFalse(server.folder.has(path), path);
        assertEquals("eula=true\n", read(server, "eula.txt"));

        List<Definition.Extra> extra = server.read(one -> one.extra);
        assertEquals(List.of(new Definition.Extra(41001, "Chat de voz")), extra);
        assertEquals("port=41001\nbind_address=\n", read(server, "config/voicechat/voicechat-server.properties"));
        assertEquals("", server.read(one -> one.flags), "nobody asked for them");
        assertEquals(1024, server.<Integer>read(one -> one.memory));
        assertEquals(41000, server.<Integer>read(one -> one.port));
        assertNull(server.read(one -> one.brought));
        assertFalse(Files.exists(data.resolve("imports/" + ID + ".zip")), "it isn't needed anymore");

        assertEquals("21.1.211", read(server, "libraries/programa.jar"));
        server.install(false);
        until(() -> server.read(one -> one.install) == Definition.Install.READY);
        assertEquals("21.1.211", server.read(one -> one.build), "installed again, it is still the same");
        assertEquals("x", read(server, "config/a.toml"));
    }

    @Test
    void nothingIsAcceptedByItself() throws Exception {
        keep(old());
        for (String choice : List.of("online", "flags", "operators", "voice")) {
            JsonObject body = body();
            body.getAsJsonObject("brought").remove(choice);
            assertTrue(assertThrows(IllegalArgumentException.class, () -> servers.create(body), choice).getMessage().startsWith("Falta escolher"), choice);
        }
        JsonObject noMemory = body();
        noMemory.remove("memory");
        assertThrows(NullPointerException.class, () -> servers.create(noMemory));
        JsonObject eula = body();
        eula.addProperty("eula", false);
        assertThrows(IllegalArgumentException.class, () -> servers.create(eula));
        assertThrows(IllegalArgumentException.class, () -> servers.create(body("Intruso")));
        JsonObject older = body();
        older.addProperty("version", "1.20.1");
        assertTrue(assertThrows(IllegalArgumentException.class, () -> servers.create(older)).getMessage().contains("O mundo é do Minecraft 1.21.1"));
        JsonObject own = body();
        own.addProperty("software", "custom");
        assertThrows(IllegalArgumentException.class, () -> servers.create(own));
        for (String wrong : List.of("../../servers/a", "naoexiste123")) {
            JsonObject body = body();
            body.getAsJsonObject("brought").addProperty("id", wrong);
            assertThrows(IllegalArgumentException.class, () -> servers.create(body), wrong);
        }
        assertTrue(servers.all().isEmpty());
        assertTrue(Files.exists(data.resolve("imports/" + ID + ".zip")), "it can still be created");
    }

    @Test
    void noOperatorGoesOnWithoutBeingChosenAndTheOptionsOnlyWhenAsked() throws Exception {
        gate.countDown();
        keep(old());
        JsonObject body = body();
        body.getAsJsonObject("brought").addProperty("flags", true);
        body.getAsJsonObject("brought").addProperty("voice", false);
        body.getAsJsonObject("brought").addProperty("same", false);
        Server server = servers.create(body);
        until(() -> server.read(one -> one.install) == Definition.Install.READY);
        assertEquals("[]", read(server, "ops.json"));
        assertEquals("", read(server, "ops.txt").strip());
        assertEquals("-XX:+UseG1GC", server.read(one -> one.flags));
        assertEquals("o mais novo", server.read(one -> one.build));
        assertTrue(server.<Boolean>read(one -> one.extra.isEmpty()));
        assertEquals("port=24454\nbind_address=\n", read(server, "config/voicechat/voicechat-server.properties"));
    }

    @Test
    void aDaemonThatStopsInTheMiddleCanTryAgain() throws Exception {
        keep(old());
        Server server = servers.create(body());
        until(() -> server.folder.root.resolve("mods/a.jar").toFile().exists());
        //as if it had stopped before the files came
        server.change(one -> one.brought = new Definition.Brought(ID, true, List.of(), 0));
        Files.write(data.resolve("imports/" + ID + ".zip"), old());
        Files.delete(server.folder.root.resolve("mods/a.jar"));
        Servers next = again();
        try {
            Server same = next.get(server.id);
            assertEquals(Definition.Install.FAILED, same.read(one -> one.install));
            gate.countDown();
            same.install(false);
            until(() -> same.read(one -> one.install) == Definition.Install.READY);
            assertEquals("x", read(same, "mods/a.jar"));
        } finally {
            next.close();
        }
    }

    @Test
    void whatNobodyWantsGoesAway() throws Exception {
        Path file = data.resolve("imports/" + ID + ".zip");
        keep(old());
        assertEquals("neoforge", servers.imports().find(ID).get("software").getAsString());
        assertNull(servers.imports().find("../servers/x"));
        servers.imports().drop("../servers/x");
        servers.imports().sweep();
        assertTrue(Files.exists(file), "it waits for its server");
        servers.imports().drop(ID);
        assertFalse(Files.exists(file));
        keep(old());
        Files.setLastModifiedTime(file, java.nio.file.attribute.FileTime.fromMillis(System.currentTimeMillis() - 7 * 3_600_000));
        servers.imports().sweep();
        assertFalse(Files.exists(file));
    }

    @Test
    void oneThatGrowsTooMuchIsRefused() throws Exception {
        gate.countDown();
        keep(zip("", with(files("libraries/net/neoforged/neoforge/21.1.211/a"), "world/a.mca", new byte[120 << 20])));
        Server server = servers.create(body());
        until(() -> server.read(one -> one.install) == Definition.Install.FAILED);
        String error = server.read(one -> one.error);
        assertTrue(error.contains("armadilha"), error);
        assertFalse(server.folder.has("world"));
        try (var left = Files.list(data.resolve("temporary"))) {
            assertEquals(0, left.count());
        }
        servers.delete(server);
        assertFalse(Files.exists(data.resolve("imports/" + ID + ".zip")));
    }
}
