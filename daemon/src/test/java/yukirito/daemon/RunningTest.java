package yukirito.daemon;

import com.google.gson.JsonObject;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.function.BooleanSupplier;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** A server that is on, with a real Java and a program that takes the place of the game. */
class RunningTest {

    @TempDir
    Path data;
    private Servers servers;
    private Server server;

    @BeforeEach
    void open() throws Exception {
        String here = Path.of(Game.class.getProtectionDomain().getCodeSource().getLocation().toURI()).toString();
        Software game = new Software() {
            @Override
            public String name() {
                return "Jogo";
            }

            @Override
            public String about() {
                return "";
            }

            @Override
            public Catalog catalog() {
                return new Catalog(List.of("1.21"), "1.21");
            }

            @Override
            public Installed install(String version, Workshop workshop) {
                return new Installed("1", 25, List.of("-cp", here, Game.class.getName()));
            }
        };
        servers = new Servers(data, new Ports("41200-41202", 1), Javas.ofMachine(), new Downloads(""), Map.of("game", game), 0);
        JsonObject body = new JsonObject();
        body.addProperty("name", "A");
        body.addProperty("software", "game");
        body.addProperty("version", "1.21");
        body.addProperty("memory", 512);
        body.addProperty("eula", true);
        body.addProperty("backup", true);
        server = servers.create(body);
        until(() -> server.unit.state() == Unit.State.ON);
    }

    @AfterEach
    void close() throws InterruptedException {
        servers.close();
    }

    private void until(BooleanSupplier what) throws InterruptedException {
        for (int i = 0; i < 600 && !what.getAsBoolean(); i++) Thread.sleep(25);
        assertTrue(what.getAsBoolean(), () -> String.join("\n", lines()));
    }

    private List<String> lines() {
        try {
            return server.console.after(0, 0).lines();
        } catch (InterruptedException e) {
            return List.of();
        }
    }

    private boolean printed(String text) {
        return lines().stream().anyMatch(line -> line.contains(text));
    }

    @Test
    void itsTicksAreReadAndNeverShown() throws Exception {
        until(() -> server.unit.tick() > 0);
        assertEquals(80, server.unit.tick(), "only of those that happened");
        assertEquals(12.5, Ticks.perSecond(server.unit.tick()));
        assertFalse(printed("ticks"), "neither the readings nor the option of Java");
        assertTrue(Files.readString(server.folder.root.resolve("server.properties")).contains("enable-jmx-monitoring=true"));
        server.turn("stop");
        server.unit.awaitEnd();
        assertEquals(0, server.unit.tick());
    }

    @Test
    void whyItCrashedIsKnownAfterItComesBack() throws Exception {
        long before = Unit.PAUSES[0];
        Unit.PAUSES[0] = 10;
        try {
            server.unit.command("crash");
            until(() -> !server.unit.crashes().isEmpty() && server.unit.state() == Unit.State.ON);
            assertTrue(server.unit.crashedBy().contains("memória RAM"), server.unit.crashedBy());
            assertNull(server.unit.why(), "it is up, and nothing is wrong now");
        } finally {
            Unit.PAUSES[0] = before;
        }
    }

    @Test
    void whoPlaysIsWarnedAndItCanBeCancelled() throws Exception {
        for (int wrong : new int[]{0, 5, 901}) assertThrows(IllegalArgumentException.class, () -> server.warn("stop", wrong));
        assertThrows(IllegalArgumentException.class, () -> server.warn("kill", 60));
        Countdown first = server.warn("stop", 300);
        until(() -> printed("say O servidor vai desligar em 5 minutos."));
        assertThrows(IllegalArgumentException.class, () -> server.warn("restart", 60), "one at a time");
        assertEquals("stop", server.leaving().action);
        server.cancel();
        assertFalse(first.await());
        until(() -> printed("say O servidor não vai mais desligar."));
        assertNull(server.leaving());
        assertThrows(IllegalArgumentException.class, () -> server.cancel());

        long pid = server.unit.pid();
        Countdown second = server.warn("restart", 10);
        assertTrue(second.await());
        assertTrue(printed("say O servidor vai reiniciar em 10 segundos.") && printed("say Reiniciando em 5 segundos.") && printed("say Reiniciando em 1 segundo."));
        until(() -> server.unit.pid() != 0 && server.unit.pid() != pid && server.unit.state() == Unit.State.ON);

        Countdown third = server.warn("restart", 60);
        server.turn("stop");
        assertFalse(third.await(), "somebody turned it off at once");
        server.unit.awaitEnd();
        assertFalse(server.unit.isWanted());
        assertThrows(IllegalArgumentException.class, () -> server.warn("stop", 60), "it is off");
    }

    @Test
    void theDailyBackupsOfTwoServersAreApart() {
        Definition.Schedule own = server.read(one -> one.schedules.getFirst());
        assertEquals("5:0", own.cron().hour() + ":" + own.cron().minute());
        assertTrue(own.active() && own.at() > System.currentTimeMillis());
        assertEquals("10", Agenda.daily(List.of(), servers.all()).cron().minute());
    }

    @Test
    void timesAreInWords() {
        assertEquals(List.of("1 segundo", "30 segundos", "1 minuto", "1 minuto e 30 segundos", "10 minutos"), java.util.stream.IntStream.of(1, 30, 60, 90, 600).mapToObj(Countdown::words).toList());
    }

    /** They are written twice, because the Reader is compiled apart. */
    @Test
    void theReaderSaysWhatIsRead() {
        assertEquals(yukirito.ticks.Reader.MARK, Ticks.MARK);
        assertEquals(List.of(0.0, 0.0, 0.0, 1.5), java.util.stream.Stream.of("", "NaN", "-1", " 1.5 ").map(Ticks::read).toList());
    }
}
