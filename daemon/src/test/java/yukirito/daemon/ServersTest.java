package yukirito.daemon;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.function.BooleanSupplier;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** The life of a server, with a program that installs at once and one that never ends installing. */
class ServersTest {

    private static final class Fake implements Software {
        private final CountDownLatch wait;
        private final String error;

        private Fake(CountDownLatch wait, String error) {
            this.wait = wait;
            this.error = error;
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
            return new Catalog(List.of("1.0"), "1.0");
        }

        @Override
        public Installed install(String version, Workshop workshop) throws IOException {
            if (error != null) throw new IOException(error);
            try {
                if (wait != null) wait.await();
            } catch (InterruptedException e) {
                throw new IOException("parou no meio");
            }
            workshop.folder().write(JAR, "jar".getBytes(StandardCharsets.UTF_8));
            return new Installed("1", 8, LAUNCH);
        }
    }

    @TempDir
    Path data;
    private Servers servers;
    private final CountDownLatch never = new CountDownLatch(1);

    @BeforeEach
    void open() throws IOException {
        Map<String, Software> software = new LinkedHashMap<>(Map.of("fake", new Fake(null, null), "slow", new Fake(never, null), "broken", new Fake(null, "a soma é outra"), "custom", new Custom()));
        servers = new Servers(data, new Ports("41000-41002", 1), Javas.ofMachine(), new Downloads(""), software, 4096);
    }

    @AfterEach
    void close() throws InterruptedException {
        servers.close();
    }

    private static JsonObject body(String name, String software) {
        JsonObject body = new JsonObject();
        body.addProperty("name", name);
        body.addProperty("software", software);
        body.addProperty("version", "1.0");
        body.addProperty("memory", 1024);
        body.addProperty("eula", true);
        body.addProperty("user", "eu");
        body.addProperty("start", false);
        return body;
    }

    private static void until(BooleanSupplier what) throws InterruptedException {
        for (int i = 0; i < 200 && !what.getAsBoolean(); i++) Thread.sleep(25);
        assertTrue(what.getAsBoolean());
    }

    private Server ready(String name) throws IOException, InterruptedException {
        Server server = servers.create(body(name, "fake"));
        until(() -> server.read(one -> one.install) == Definition.Install.READY);
        return server;
    }

    @Test
    void eachOneHasItsPortAndItsFolder() throws Exception {
        Server a = ready("A"), b = ready("B");
        assertEquals(41000, a.<Integer>read(one -> one.port));
        assertEquals(41001, b.<Integer>read(one -> one.port));
        assertNotEquals(a.<Integer>read(one -> one.user), b.<Integer>read(one -> one.user));
        assertTrue(a.id.matches("[a-z][a-z0-9]{7}"));
        assertEquals("eula=true\n", Files.readString(a.folder.root.resolve("eula.txt")));
        JsonObject port = body("C", "fake");
        port.addProperty("port", 41001);
        assertThrows(IllegalArgumentException.class, () -> servers.create(port), "of another one");
        port.addProperty("port", 50000);
        assertThrows(IllegalArgumentException.class, () -> servers.create(port), "not open to the outside");
        ready("C");
        assertThrows(IllegalArgumentException.class, () -> servers.create(body("D", "fake")), "no more ports");
    }

    @Test
    void refusesWhatIsNotRight() {
        Map<String, java.util.function.Consumer<JsonObject>> wrong = Map.of(
                "sem nome", body -> body.addProperty("name", "  "), "sem EULA", body -> body.addProperty("eula", false), "versão que não existe", body -> body.addProperty("version", "9.9"),
                "pouca memória", body -> body.addProperty("memory", 100), "memória demais", body -> body.addProperty("memory", 4000), "programa", body -> body.addProperty("software", "../x"), "java", body -> body.addProperty("java", 3));
        wrong.forEach((why, change) -> {
            JsonObject body = body("A", "fake");
            change.accept(body);
            assertThrows(IllegalArgumentException.class, () -> servers.create(body), why);
        });
        assertTrue(servers.all().isEmpty());
        for (String id : List.of("", "../../etc", "abcdefgh", "ABCDEFGH")) assertThrows(IllegalArgumentException.class, () -> servers.get(id), id);
    }

    @Test
    void whatFailsToInstallDoesNotTurnOn() throws Exception {
        Server server = servers.create(body("A", "broken"));
        until(() -> server.read(one -> one.install) == Definition.Install.FAILED);
        assertEquals("a soma é outra.", server.read(one -> one.error));
        assertThrows(IllegalArgumentException.class, () -> server.turn("start"));
    }

    @Test
    void anInstallationCutInTheMiddleComesBackAsFailed() throws Exception {
        Server server = servers.create(body("A", "slow"));
        assertThrows(IllegalArgumentException.class, () -> server.turn("start"));
        Servers again = new Servers(data, new Ports("41000-41002", 1), Javas.ofMachine(), new Downloads(""), servers.software(), 4096);
        assertEquals(Definition.Install.FAILED, again.get(server.id).read(one -> one.install));
        again.close();
    }

    @Test
    void deletingLeavesNothing() throws Exception {
        Server slow = servers.create(body("A", "slow")), ready = ready("B");
        for (Server server : List.of(slow, ready)) {
            servers.delete(server);
            try (var left = Files.walk(data)) {
                assertFalse(left.anyMatch(path -> path.toString().contains(server.id)));
            }
            assertThrows(IllegalArgumentException.class, () -> servers.get(server.id));
        }
    }

    @Test
    void backupsComeBackAndKeepTheLocked() throws Exception {
        Server server = ready("A");
        Backups backups = new Backups(servers);
        server.folder.write("mundo/a.txt", "antes".getBytes());
        backups.makeNow(server, "bom", false);
        String name = backups.list(server).getAsJsonArray("backups").get(0).getAsJsonObject().get("name").getAsString();
        backups.relabel(server, name, "bom", true);
        assertThrows(IllegalArgumentException.class, () -> backups.delete(server, name));
        server.folder.write("mundo/a.txt", "depois".getBytes());
        server.folder.write("mundo/b.txt", "novo".getBytes());
        backups.restore(server, name);
        assertThrows(IllegalArgumentException.class, () -> server.turn("start"), "not while it is restoring");
        until(() -> server.busy() == null);
        assertEquals("antes", Files.readString(server.folder.root.resolve("mundo/a.txt")));
        assertFalse(server.folder.has("mundo/b.txt"), "exactly what it was");
        assertThrows(IllegalArgumentException.class, () -> backups.file(server, "../../servers/x"));
    }

    private static JsonObject extra(int... ports) {
        JsonArray list = new JsonArray();
        for (int port : ports) {
            JsonObject one = new JsonObject();
            one.addProperty("port", port);
            one.addProperty("use", "Chat de voz");
            list.add(one);
        }
        JsonObject body = new JsonObject();
        body.add("extra", list);
        return body;
    }

    @Test
    void noPortIsOfTwo() throws Exception {
        Server a = ready("A"), b = ready("B");
        servers.change(a, extra(0));
        List<Definition.Extra> own = a.read(one -> one.extra);
        assertEquals(List.of(new Definition.Extra(41002, "Chat de voz")), own);
        for (int wrong : new int[]{41000, 41001, 80, 50000}) assertThrows(IllegalArgumentException.class, () -> servers.change(a, extra(wrong)), "" + wrong);
        assertThrows(IllegalArgumentException.class, () -> servers.change(a, extra(41002, 41002)));
        assertThrows(IllegalArgumentException.class, () -> servers.change(a, extra(41002, 0)), "there are no more");
        for (Server each : List.of(a, b)) {
            JsonObject port = new JsonObject();
            port.addProperty("port", 41002);
            assertThrows(IllegalArgumentException.class, () -> servers.change(each, port));
        }
        assertThrows(IllegalArgumentException.class, () -> servers.create(body("C", "fake")));
        assertNotEquals(a.query(), b.query());
        servers.change(a, extra());
        assertEquals(41002, ready("C").<Integer>read(one -> one.port));
        assertEquals(List.of(40000, 40003), List.of(new Ports("40001-40002", 1).hidden(0), new Ports("40001-40002", 1).hidden(1)));
    }

    @Test
    void theWorldGoesBackAlone() throws Exception {
        Server server = ready("A");
        Backups backups = new Backups(servers);
        assertThrows(java.io.IOException.class, () -> backups.makeNow(server, "", true), "there is no world yet");
        server.folder.write("server.properties", "level-name=mapa\n".getBytes());
        for (String path : List.of("mapa/level.dat", "mapa_nether/a", "outro/level.dat", "plugins/a.yml")) server.folder.write(path, "antes".getBytes());
        backups.makeNow(server, "só o mundo", true);
        JsonObject made = backups.list(server).getAsJsonArray("backups").get(0).getAsJsonObject();
        String name = made.get("name").getAsString();
        assertTrue(made.get("world").getAsBoolean());
        try (java.util.zip.ZipFile zip = new java.util.zip.ZipFile(backups.file(server, name).toFile())) {
            assertNull(zip.getEntry("plugins/a.yml"));
            assertNotNull(zip.getEntry("mapa_nether/a"));
            assertNotNull(zip.getEntry("outro/level.dat"));
        }
        for (String path : List.of("mapa/level.dat", "mapa/novo", "mapa_nether/a", "plugins/a.yml")) server.folder.write(path, "depois".getBytes());
        backups.restore(server, name);
        until(() -> server.busy() == null);
        assertEquals("antes", Files.readString(server.folder.root.resolve("mapa/level.dat")));
        assertEquals("antes", Files.readString(server.folder.root.resolve("mapa_nether/a")));
        assertEquals("depois", Files.readString(server.folder.root.resolve("plugins/a.yml")));
        assertFalse(server.folder.has("mapa/novo"));
        assertThrows(IllegalArgumentException.class, () -> servers.duplicate(server, "B", name));
        server.change(one -> one.version = "0.9");
        assertThrows(IllegalArgumentException.class, () -> backups.restore(server, name), "a world doesn't go back to an older Minecraft");
        for (String wrong : List.of("../fora", "a/../../b", "")) {
            server.folder.write("server.properties", ("level-name=" + wrong + "\n").getBytes());
            assertThrows(IllegalArgumentException.class, () -> Worlds.main(server.folder), wrong);
        }
    }

    @Test
    void oneIsMadeFromAnotherAndEachGoesItsWay() throws Exception {
        Server server = ready("A");
        Backups backups = new Backups(servers);
        server.folder.write("mundo/a.txt", "antes".getBytes());
        backups.makeNow(server, "bom", false);
        String name = backups.list(server).getAsJsonArray("backups").get(0).getAsJsonObject().get("name").getAsString();
        server.folder.write("mundo/a.txt", "depois".getBytes());
        server.change(one -> {
            one.version = "2.0";
            one.flags = "-XX:+UseG1GC";
            one.environment.put("SENHA", "abc");
            one.schedules.add(new Definition.Schedule(1, "Reinício", null, true, false, false, 5, 0, "", List.of()));
        });
        assertThrows(IllegalArgumentException.class, () -> servers.duplicate(server, "a", ""), "the name is taken");
        assertThrows(IllegalArgumentException.class, () -> servers.duplicate(server, "B", "../x"));

        Server now = servers.duplicate(server, "B", ""), before = servers.duplicate(server, "C", name);
        until(() -> now.read(one -> one.install) != Definition.Install.INSTALLING && before.read(one -> one.install) != Definition.Install.INSTALLING);
        for (Server one : List.of(now, before)) if (one.read(definition -> definition.install) == Definition.Install.FAILED) { //both at once, and one waited for nobody
            String error = one.read(definition -> definition.error);
            assertTrue(error.startsWith("Ele está sendo duplicado"), error);
            one.install(false);
            until(() -> one.read(definition -> definition.install) == Definition.Install.READY);
        }
        assertEquals("depois", Files.readString(now.folder.root.resolve("mundo/a.txt")));
        assertEquals("antes", Files.readString(before.folder.root.resolve("mundo/a.txt")));
        assertEquals("2.0", now.read(one -> one.version));
        assertEquals("1.0", before.read(one -> one.version), "the backup says which one it had");
        assertEquals("abc", now.read(one -> one.environment.get("SENHA")));
        boolean apart = now.read(one -> one.schedules.isEmpty() && one.copy == null && !one.wanted && one.origin == null);
        assertTrue(apart);
        assertEquals(3, List.of(server, now, before).stream().map(one -> one.read(definition -> definition.port)).distinct().count());
        assertEquals(3, List.of(server, now, before).stream().map(one -> one.read(definition -> definition.user)).distinct().count());

        now.folder.write("mundo/a.txt", "outro".getBytes());
        assertEquals("depois", Files.readString(server.folder.root.resolve("mundo/a.txt")));
        int own = server.read(one -> one.schedules.size());
        assertEquals(1, own);
        assertThrows(IllegalArgumentException.class, () -> servers.duplicate(server, "D", ""), "there are no more ports");
    }

    @Test
    void aProgramThatCrashesIsTriedAgainAndThenLeft() throws Exception {
        long[] before = Unit.PAUSES.clone();
        java.util.Arrays.fill(Unit.PAUSES, 10);
        try {
            List<String> ended = new ArrayList<>();
            Unit broken = unit("echo oi; exit 3", false, ended);
            broken.start();
            until(() -> !ended.isEmpty());
            assertEquals(1 + Unit.PAUSES.length, broken.crashes().size());
            assertFalse(broken.isWanted());
            assertTrue(broken.problem().startsWith("Caiu 4 vezes"));
            broken.close();
            ended.clear();
            Unit fine = unit("read x; exit 0", false, ended);
            fine.start();
            until(() -> fine.command("stop"));
            until(() -> !ended.isEmpty());
            assertTrue(fine.crashes().isEmpty(), "somebody typed stop: it stays off");
            assertEquals(null, fine.problem());
            fine.close();
            ended.clear();
            Unit eula = unit("echo 'You need to agree to the EULA in order to run the server.'; exit 0", false, ended);
            eula.start();
            until(() -> !ended.isEmpty());
            assertEquals(Causes.Fix.EULA, eula.cause().fix());
            assertEquals(eula.problem(), eula.why());
            assertTrue(eula.crashes().isEmpty());
            eula.close();
        } finally {
            System.arraycopy(before, 0, Unit.PAUSES, 0, before.length);
        }
    }

    @Test
    void aProgramThatEndsItsMatchComesBack() throws Exception {
        long[] before = Unit.PAUSES.clone();
        long small = Unit.SHORT[0];
        java.util.Arrays.fill(Unit.PAUSES, 10);
        try {
            List<String> ended = new ArrayList<>();
            Unit.SHORT[0] = 0;
            Unit match = unit("read x; exit 0", true, ended);
            match.start();
            for (int i = 0; i < 6; i++) { //more times than a crash would have
                until(() -> match.pid() != 0);
                long pid = match.pid();
                until(() -> match.command("end"));
                until(() -> match.pid() != 0 && match.pid() != pid);
            }
            assertTrue(match.crashes().isEmpty());
            assertTrue(ended.isEmpty());
            match.stop();
            match.awaitEnd();
            assertFalse(match.isWanted(), "turned off here, it stays off");
            match.close();
            Unit.SHORT[0] = 60_000;
            Unit hasty = unit("exit 0", true, ended);
            hasty.start();
            until(() -> !ended.isEmpty());
            assertFalse(hasty.isWanted(), "one that ends at once is not started for ever");
            assertTrue(hasty.problem().startsWith("Desligou logo"));
            hasty.close();
        } finally {
            System.arraycopy(before, 0, Unit.PAUSES, 0, before.length);
            Unit.SHORT[0] = small;
        }
    }

    private static Unit unit(String script, boolean again, List<String> ended) {
        return new Unit("teste", new Console(), new Unit.Launch() {
            @Override
            public ProcessBuilder prepare() {
                return new ProcessBuilder("/bin/sh", "-c", script);
            }

            @Override
            public String stop() {
                return "stop";
            }

            @Override
            public int probe() {
                return 0;
            }

            @Override
            public boolean again() {
                return again;
            }

            @Override
            public void ready() {
            }

            @Override
            public void ended() {
                ended.add("fim");
            }
        });
    }
}
