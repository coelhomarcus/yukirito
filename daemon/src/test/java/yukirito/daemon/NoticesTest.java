package yukirito.daemon;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** What is told to Discord, with one of our own. */
class NoticesTest {

    private static final String SECRET = "123456789012345678/abcdefghijklmnopqrstuvwxyz-ABCDEFGH_0123456789", ADDRESS = "https://discord.com/api/webhooks/" + SECRET;

    @TempDir
    Path data;
    private HttpServer discord;
    private final BlockingQueue<JsonObject> arrived = new LinkedBlockingQueue<>();
    private volatile int status = 204;
    private Notices notices;

    @BeforeEach
    void open() throws IOException {
        discord = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        discord.createContext("/", exchange -> {
            boolean known = exchange.getRequestURI().getPath().equals("/" + SECRET);
            if (exchange.getRequestMethod().equals("POST")) {
                arrived.add(JsonParser.parseString(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8)).getAsJsonObject());
                exchange.sendResponseHeaders(status, -1);
            } else {
                byte[] body = "{\"name\": \"Avisos\"}".getBytes(StandardCharsets.UTF_8);
                exchange.sendResponseHeaders(known ? 200 : 404, body.length);
                exchange.getResponseBody().write(body);
            }
            exchange.close();
        });
        discord.start();
        notices = again();
    }

    @AfterEach
    void close() {
        discord.stop(0);
    }

    private Notices again() throws IOException {
        return new Notices(data, "http://127.0.0.1:" + discord.getAddress().getPort() + "/");
    }

    private JsonObject next() throws InterruptedException {
        JsonObject message = arrived.poll(5, TimeUnit.SECONDS);
        return message == null ? null : message.getAsJsonArray("embeds").get(0).getAsJsonObject();
    }

    private void nothing() throws InterruptedException {
        assertNull(arrived.poll(300, TimeUnit.MILLISECONDS));
    }

    @Test
    void theAddressStaysHere() throws Exception {
        for (String wrong : new String[]{"", "http://discord.com/api/webhooks/" + SECRET, "https://discord.com.example.com/api/webhooks/" + SECRET, "https://example.com/api/webhooks/" + SECRET, ADDRESS + "/../../users", ADDRESS + "?a=b"}) {
            assertThrows(IllegalArgumentException.class, () -> notices.connect(wrong), wrong);
        }
        assertThrows(IllegalArgumentException.class, () -> notices.connect(ADDRESS + "x"));
        assertFalse(notices.status().get("connected").getAsBoolean());

        JsonObject answer = notices.connect(" " + ADDRESS + " ");
        assertEquals("Avisos", answer.get("name").getAsString());
        assertFalse(answer.toString().contains("abcdef"));
        assertEquals(answer, again().status());
        notices.forget();
        assertFalse(Files.readString(data.resolve("notices.json")).contains("abcdef"));
        notices.crashed("Lobby", "Caiu.");
        nothing();
    }

    @Test
    void aNameCallsNobody() throws Exception {
        notices.connect(ADDRESS);
        notices.crashed("**@everyone**", "Faltou memória RAM.");
        JsonObject whole = arrived.poll(5, TimeUnit.SECONDS), embed = whole.getAsJsonArray("embeds").get(0).getAsJsonObject();
        assertEquals("\\*\\*@everyone\\*\\* caiu e não voltou", embed.get("title").getAsString());
        assertEquals("Faltou memória RAM.", embed.get("description").getAsString());
        assertTrue(whole.getAsJsonObject("allowed_mentions").getAsJsonArray("parse").isEmpty());
    }

    @Test
    void onlyWhatWasChosen() throws Exception {
        notices.connect(ADDRESS);
        JsonArray kinds = new JsonArray();
        kinds.add("BACKUP");
        notices.choose(kinds);
        notices.crashed("Lobby", "Caiu.");
        nothing();
        notices.backupFailed("Lobby", "O disco está cheio.");
        assertEquals("O backup de Lobby falhou", next().get("title").getAsString());
        kinds.add("OUTRO");
        assertThrows(IllegalArgumentException.class, () -> notices.choose(kinds));
    }

    @Test
    void theDiskIsToldOnceUntilThereIsRoom() throws Exception {
        notices.connect(ADDRESS);
        notices.disk(50_000, 100_000);
        nothing();
        notices.disk(9_000, 100_000);
        assertTrue(next().get("description").getAsString().startsWith("Restam 8,8 GB livres, 9% do disco."));
        notices.disk(8_000, 100_000);
        notices.disk(12_000, 100_000);
        notices = again(); //not even after the daemon starts again
        notices.disk(9_000, 100_000);
        nothing();
        notices.disk(20_000, 100_000);
        notices.disk(9_000, 100_000);
        assertTrue(next().get("title").getAsString().contains("disco"));
    }

    @Test
    void eachVersionIsToldOnce() throws Exception {
        notices.version("p1", "Rede", "10", "v1"); //without anybody to tell
        notices.connect(ADDRESS);
        notices.version("p1", "Rede", "10", "v1");
        assertEquals("Saiu a versão v1 de Rede", next().get("title").getAsString());
        notices = again();
        notices.version("p1", "Rede", "10", "v1");
        nothing();
        notices.version("p1", "Rede", "11", "v2");
        assertEquals("Saiu a versão v2 de Rede", next().get("title").getAsString());
    }

    @Test
    void whatIsRefusedIsShown() throws Exception {
        notices.connect(ADDRESS);
        status = 404;
        notices.crashed("Lobby", "Caiu.");
        next();
        for (int i = 0; i < 50 && !notices.status().has("error"); i++) Thread.sleep(50);
        assertEquals("O último aviso não chegou: o webhook foi apagado no Discord.", notices.status().get("error").getAsString());
        nothing();
        assertThrows(IOException.class, () -> notices.test());
        status = 204;
        arrived.clear();
        assertFalse(notices.test().has("error"));
        assertEquals("Os avisos do Yukirito chegam aqui", next().get("title").getAsString());
    }
}
