package yukirito.daemon;

import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.time.Duration;
import java.util.HashMap;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class TexturesTest {

    /** An address of nobody, reserved for documentation, so that no name is asked to anyone. */
    private static final String SITE = "https://203.0.113.7/";

    @TempDir
    Path data;
    private Servers servers;
    private Downloads downloads;
    private final Map<String, byte[]> files = new HashMap<>();
    private final Map<String, String> leads = new HashMap<>();

    @BeforeEach
    void open() throws IOException {
        downloads = new Downloads("") {
            @Override
            Answer once(String url, Duration patience) throws IOException {
                if (leads.containsKey(url)) return new Answer(InputStream.nullInputStream(), 0, leads.get(url));
                if (!files.containsKey(url)) throw new Missing(url);
                return new Answer(new ByteArrayInputStream(files.get(url)), 0);
            }
        };
        servers = new Servers(data, new Ports("41060-41062", 1), Javas.ofMachine(), downloads, Map.of("custom", new Custom()), 4096);
        files.put(SITE + "a.zip", zip("pack.mcmeta"));
        files.put(SITE + "pasta.zip", zip("pacote/pack.mcmeta"));
        files.put(SITE + "outro.zip", zip("leia.txt"));
        files.put(SITE + "pagina", "<html>".getBytes());
    }

    @AfterEach
    void close() throws InterruptedException {
        servers.close();
    }

    private static byte[] zip(String name) throws IOException {
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        try (ZipOutputStream zip = new ZipOutputStream(bytes)) {
            zip.putNextEntry(new ZipEntry(name));
            zip.write("{}".getBytes());
        }
        return bytes.toByteArray();
    }

    private Server server(String version) throws Exception {
        Server server = servers.create(JsonParser.parseString("{name: '" + (version.isEmpty() ? "Um" : version) + "', software: 'custom', memory: 1024, eula: true, start: false}").getAsJsonObject());
        for (int i = 0; i < 200 && server.read(one -> one.install) == Definition.Install.INSTALLING; i++) Thread.sleep(25);
        server.change(one -> one.version = version);
        return server;
    }

    private String line(Server server, String key) throws IOException {
        var file = new java.util.Properties();
        try (var reader = Files.newBufferedReader(server.folder.root.resolve("server.properties"))) {
            file.load(reader);
        }
        return file.getProperty(key);
    }

    @Test
    void theSumIsOfWhatTheLinkGives() throws Exception {
        Server server = server("1.21.1");
        String sum = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-1").digest(files.get(SITE + "a.zip")));
        assertEquals("{\"link\":\"\",\"sum\":\"\",\"needed\":false,\"prompt\":\"\"}", Textures.tell(server).toString());
        Textures.set(server, downloads, " " + SITE + "a.zip ", true, "Use as \"nossas\" texturas");
        assertEquals(SITE + "a.zip", line(server, "resource-pack"));
        assertEquals(sum, line(server, "resource-pack-sha1"));
        assertEquals("true", line(server, "require-resource-pack"));
        assertEquals("Use as \"nossas\" texturas", JsonParser.parseString(line(server, "resource-pack-prompt")).getAsJsonObject().get("text").getAsString());
        JsonObject told = Textures.tell(server);
        assertEquals("Use as \"nossas\" texturas", told.get("prompt").getAsString());
        assertTrue(told.get("needed").getAsBoolean());

        for (String wrong : List.of("nada.zip", "pasta.zip", "outro.zip", "pagina")) assertThrows(IllegalArgumentException.class, () -> Textures.set(server, downloads, SITE + wrong, false, ""), wrong);
        assertEquals(told, Textures.tell(server), "nothing changes if it isn't right");
        Textures.set(server, downloads, "", true, "");
        assertEquals(", , false, ", line(server, "resource-pack") + ", " + line(server, "resource-pack-sha1") + ", " + line(server, "require-resource-pack") + ", " + line(server, "resource-pack-prompt"));
    }

    @Test
    void eachVersionHasItsOptions() throws Exception {
        Server old = server("1.8.9");
        assertFalse(Textures.tell(old).has("needed"));
        Textures.set(old, downloads, SITE + "a.zip", true, "");
        assertEquals(40, line(old, "resource-pack-hash").length());
        assertEquals(null, line(old, "require-resource-pack"));
        assertEquals(40, Textures.tell(old).get("sum").getAsString().length());

        Server colored = server("1.20.1");
        Files.writeString(colored.folder.root.resolve("server.properties"), "require-resource-pack=false\nresource-pack-prompt={\"text\"\\:\"Oi\",\"color\"\\:\"red\"}\n");
        String prompt = Textures.tell(colored).get("prompt").getAsString();
        assertTrue(prompt.contains("red"));
        Textures.set(colored, downloads, SITE + "a.zip", false, prompt);
        assertTrue(line(colored, "resource-pack-prompt").contains("\"color\":\"red\""), "one written by hand stays");
    }

    @Test
    void onlyFromWhereThePlayersAlsoReach() throws Exception {
        Server server = server("1.21.1");
        for (String link : List.of("http://203.0.113.7/a.zip", "file:///etc/passwd", "https://localhost/a.zip", "https://127.0.0.1/a.zip", "https://10.0.0.2/a.zip", "https://192.168.0.2/a.zip", "https://169.254.169.254/a", "https://[::1]/a", "https://[fd00::1]/a", "https://a@203.0.113.7/a.zip", "não é um link", "/a.zip")) {
            assertThrows(IllegalArgumentException.class, () -> Textures.set(server, downloads, link, false, ""), link);
        }
        leads.put(SITE + "certo", SITE + "a.zip");
        leads.put(SITE + "dentro", "https://127.0.0.1/a.zip");
        leads.put(SITE + "volta", SITE + "volta");
        files.put("https://127.0.0.1/a.zip", files.get(SITE + "a.zip"));
        for (String link : List.of("dentro", "volta")) assertThrows(IllegalArgumentException.class, () -> Textures.set(server, downloads, SITE + link, false, ""), link);
        Textures.set(server, downloads, SITE + "certo", false, "");
        assertEquals(SITE + "certo", line(server, "resource-pack"));
        assertThrows(IllegalArgumentException.class, () -> Textures.set(server, downloads, "", false, "duas\nlinhas"));
    }
}
