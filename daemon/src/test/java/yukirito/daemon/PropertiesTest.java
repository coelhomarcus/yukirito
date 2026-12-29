package yukirito.daemon;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;

/** Who is behind a Velocity, as its file says. */
class PropertiesTest {

    @TempDir
    Path data;
    private Folder folder;

    @BeforeEach
    void create() throws IOException {
        folder = new Folder(data.resolve("server"), Files.createDirectory(data.resolve("temporary")), 0);
        folder.create();
    }

    private Set<Integer> behind(String text) throws IOException {
        Files.writeString(data.resolve("server/velocity.toml"), text);
        return Properties.behind(folder);
    }

    @Test
    void onlyTheListOfServersOfThisMachine() throws IOException {
        assertEquals(Set.of(25601, 25602, 25603), behind("""
                bind = "127.0.0.1:25565"
                [servers]
                # old = "127.0.0.1:25600"
                lobby = "127.0.0.1:25601" # the first
                  "my game" = 'localhost:25602'
                six = "[::1]:25603"\r
                far = "10.0.0.2:25604"
                try = ["lobby"]
                [forced-hosts]
                "play.example.com" = "127.0.0.1:25605"
                """));
    }

    @Test
    void withoutAListThereIsNobody() throws IOException {
        assertEquals(Set.of(), Properties.behind(folder));
        assertEquals(Set.of(), behind("isto não é um toml"));
        assertEquals(Set.of(), behind("[servers]\nlobby = \"127.0.0.1:999999\"\n= \"127.0.0.1:25601\""));
    }

    @Test
    void aLinkToAnotherFileIsNotFollowed() throws IOException {
        Path outside = Files.writeString(data.resolve("outside.toml"), "[servers]\nlobby = \"127.0.0.1:25601\"");
        Files.createSymbolicLink(data.resolve("server/velocity.toml"), outside);
        assertEquals(Set.of(), Properties.behind(folder));
    }
}
