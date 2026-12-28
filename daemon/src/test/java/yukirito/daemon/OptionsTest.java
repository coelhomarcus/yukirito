package yukirito.daemon;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class OptionsTest {

    @TempDir
    Path data;
    private Folder folder;

    @BeforeEach
    void create() throws IOException {
        folder = new Folder(data.resolve("server"), Files.createDirectory(data.resolve("temporary")), 0);
        folder.create();
    }

    private void given(String text) throws IOException {
        Files.writeString(data.resolve("server/server.properties"), text);
    }

    private String file() throws IOException {
        return Files.readString(data.resolve("server/server.properties"));
    }

    @Test
    void onlyTheseLinesChange() throws IOException {
        given("#Minecraft\nmotd=Oi\nrcon.password=segredo\ndifficulty=easy\npvp=true\n");
        Options.write(folder, Options.check(Map.of("difficulty", "hard", "motd", "§aOlá\nGalera \\o/")));
        assertEquals("#Minecraft\nmotd=\\u00A7aOl\\u00E1\\nGalera \\\\o/\nrcon.password=segredo\ndifficulty=hard\npvp=true\n", file());
        Map<String, String> now = Options.read(folder, Map.of());
        assertEquals("§aOlá\nGalera \\o/", now.get("motd"));
        assertEquals("true", now.get("pvp"));
        assertFalse(now.containsKey("rcon.password"));
        assertFalse(now.containsKey("allow-nether"), "this version does not have it");
    }

    @Test
    void oldVersionsKeepTheirNumbers() throws IOException {
        given("difficulty=1\ngamemode=0\n");
        assertEquals("easy", Options.read(folder, Map.of()).get("difficulty"));
        Options.write(folder, Map.of("difficulty", "hard", "gamemode", "creative"));
        assertEquals("difficulty=3\ngamemode=1\n", file());
    }

    @Test
    void withoutAFileThereIsWhatEveryVersionHas() throws IOException {
        assertEquals("20", Options.read(folder, Map.of()).get("max-players"));
        Options.write(folder, Map.of("difficulty", "hard", "max-players", "50"));
        assertTrue(file().contains("difficulty=3"), "every version takes the number");
        assertEquals("hard", Options.read(folder, Map.of()).get("difficulty"));
    }

    @Test
    void whatWaitsWinsOverTheFile() throws IOException {
        given("max-players=20\n");
        assertEquals("33", Options.read(folder, Map.of("max-players", "33")).get("max-players"));
        assertEquals(Map.of("max-players", "40"), Options.again("max-players=40\nmotd=a\n", Map.of("max-players", "33")));
    }

    @Test
    void refusesWhatTheGameWouldNotTake() {
        for (Map<String, String> wrong : new Map[]{Map.of("max-players", "0"), Map.of("max-players", "1e3"), Map.of("difficulty", "0"), Map.of("white-list", "sim"), Map.of("rcon.password", "a"), Map.of("motd", "a\nb\nc"), Map.of("motd", "a\u0007")}) {
            assertThrows(IllegalArgumentException.class, () -> Options.check(wrong), wrong.toString());
        }
    }

    @Test
    void someCountRightAway() {
        assertEquals("whitelist on", Options.command("white-list", "true"));
        assertEquals("difficulty hard", Options.command("difficulty", "hard"));
        assertEquals(null, Options.command("max-players", "5"));
    }
}
