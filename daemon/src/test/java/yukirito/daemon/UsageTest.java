package yukirito.daemon;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** What is kept of the last hour and of the last week. */
class UsageTest {

    private static final long MINUTE = 60_000, SECOND = 1_000_000_000;

    @TempDir
    Path data;
    private Servers servers;
    private String id;

    @BeforeEach
    void open() throws IOException {
        servers = again();
        JsonObject body = new JsonObject();
        body.addProperty("name", "Lobby");
        body.addProperty("software", "custom");
        body.addProperty("memory", 1024);
        body.addProperty("eula", true);
        id = servers.create(body).id;
    }

    private Servers again() throws IOException {
        return new Servers(data, new Ports("41100-41102", 1), Javas.ofMachine(), new Downloads(""), Map.of("custom", new Custom()), 4096);
    }

    private static JsonArray points(Usage usage, String name, Usage.Span span) {
        return usage.tell(name, span).getAsJsonArray("points");
    }

    @Test
    void itSurvivesTheDaemonAndEndsInAWeek() throws Exception {
        Usage usage = new Usage(servers, new Memory(), 1);
        long now = System.currentTimeMillis() / (10 * MINUTE) * 10 * MINUTE;
        for (int ago = 60 * 24 * 8; ago > 0; ago--) usage.note(id, 5, ago == 30 ? 900 : 500, (60 * 24 * 8 - ago) * 30 * SECOND, ago == 40 ? 100 : 25, now - ago * MINUTE); //half of a core
        usage.clean(System.currentTimeMillis());
        assertTrue(points(usage, id, Usage.Span.HOUR).size() >= 49);
        JsonArray week = points(usage, id, Usage.Span.WEEK);
        assertTrue(week.size() >= 1006 && week.size() <= 1008, week.size() + "");
        assertEquals(50, week.get(500).getAsJsonObject().get("processor").getAsDouble());
        assertFalse(week.get(500).getAsJsonObject().has("players"));
        assertEquals(20, week.get(500).getAsJsonObject().get("tps").getAsDouble());
        assertTrue(week.asList().stream().anyMatch(one -> one.getAsJsonObject().get("tps").getAsDouble() == 10), "the worst of them");
        assertTrue(week.asList().stream().anyMatch(one -> one.getAsJsonObject().get("memory").getAsInt() == 900));

        usage.save();
        Files.writeString(data.resolve("usage/all.txt"), "isto não é\n");
        Usage next = new Usage(servers, new Memory(), 1);
        next.recall();
        assertEquals(week, points(next, id, Usage.Span.WEEK));
        assertEquals(points(usage, id, Usage.Span.HOUR), points(next, id, Usage.Span.HOUR));
    }

    @Test
    void whatWasKeptBeforeTheTicksIsStillRead() throws Exception {
        long minute = System.currentTimeMillis() / MINUTE - 2;
        Files.writeString(data.resolve("usage/" + id + ".txt"), "H " + minute + " 700 12.5 3 4\n");
        Usage usage = new Usage(servers, new Memory(), 1);
        usage.recall();
        JsonObject point = points(usage, id, Usage.Span.HOUR).get(0).getAsJsonObject();
        assertEquals(4, point.get("players").getAsInt());
        assertFalse(point.has("tps"));
    }

    @Test
    void itGoesAwayWithItsServer() throws Exception {
        Path file = data.resolve("usage/" + id + ".txt");
        servers.usage().note(id, 5, 500, 0, 0, System.currentTimeMillis() - 5_000);
        servers.usage().note(id, 5, 500, SECOND, 0, System.currentTimeMillis());
        servers.usage().save();
        assertTrue(Files.exists(file));
        servers.delete(servers.get(id));
        servers.usage().save();
        assertFalse(Files.exists(file));
    }
}
