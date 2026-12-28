package yukirito.daemon;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Nothing that a plugin or a .zip says makes the daemon touch what is not of the server. */
class FolderTest {

    @TempDir
    Path data;
    private Path root, secret;
    private Folder folder;

    @BeforeEach
    void prepare() throws IOException {
        root = data.resolve("files/one");
        Files.createDirectories(data.resolve("temporary"));
        folder = new Folder(root, data.resolve("temporary"), 0);
        folder.create();
        secret = Files.writeString(data.resolve("segredo.txt"), "segredo");
        Files.createDirectories(data.resolve("files/two"));
        Files.writeString(data.resolve("files/two/dela.txt"), "dela");
    }

    private void write(String path, String text) throws IOException {
        folder.write(path, text.getBytes(StandardCharsets.UTF_8));
    }

    private String read(String path) throws IOException {
        byte[] bytes = folder.read(path, 1000);
        return bytes == null ? null : new String(bytes, StandardCharsets.UTF_8);
    }

    @Test
    void refusesPathsThatLeave() {
        for (String path : List.of("../two/dela.txt", "a/../../two/dela.txt", "..", "a/./b", "a\\..\\b", "a\nb", "a".repeat(256))) {
            assertThrows(IllegalArgumentException.class, () -> folder.read(path, 10), path);
            assertThrows(IllegalArgumentException.class, () -> write(path, "x"), path);
            assertThrows(IllegalArgumentException.class, () -> folder.delete(path), path);
            assertThrows(IllegalArgumentException.class, () -> folder.move("a", path), path);
        }
        assertThrows(IllegalArgumentException.class, () -> folder.delete(""), "the folder itself stays");
        assertThrows(IllegalArgumentException.class, () -> folder.delete("///"));
    }

    @Test
    void neverFollowsLinks() throws IOException {
        Files.createSymbolicLink(root.resolve("arquivo"), secret);
        Files.createSymbolicLink(root.resolve("pasta"), data.resolve("files/two"));
        assertNull(read("arquivo"));
        assertThrows(IllegalArgumentException.class, () -> folder.read("arquivo"));
        assertThrows(IOException.class, () -> folder.read("pasta/dela.txt"));
        assertThrows(IOException.class, () -> folder.list("pasta"));
        assertThrows(IOException.class, () -> write("pasta/nova.txt", "x"));
        assertThrows(IOException.class, () -> folder.delete("pasta/dela.txt"));
        assertThrows(IOException.class, () -> folder.move("pasta/dela.txt", "minha.txt"));
        write("arquivo", "meu"); //takes the place of the link, and not of what it points to
        assertEquals("segredo", Files.readString(secret));
        assertEquals("meu", read("arquivo"));
        folder.delete("pasta");
        assertTrue(Files.exists(data.resolve("files/two/dela.txt")), "only the link is erased");
    }

    @Test
    void doesNotCopyLinks() throws IOException {
        write("mundo/a.txt", "a");
        Files.createSymbolicLink(root.resolve("mundo/fora"), secret);
        assertEquals("mundo cópia", folder.copy("mundo"));
        assertEquals("a", read("mundo cópia/a.txt"));
        assertFalse(folder.has("mundo cópia/fora"));
        ByteArrayOutputStream zip = new ByteArrayOutputStream();
        Zips.make(folder, List.of("mundo"), zip, read -> {
        });
        assertFalse(zip.toString(StandardCharsets.ISO_8859_1).contains("fora"));
    }

    @Test
    void doesWhatPeopleAsk() throws IOException {
        write("plugins/a/config.yml", "x: 1");
        assertEquals(List.of("plugins"), folder.list("").stream().map(Folder.Entry::name).toList());
        folder.move("plugins/a/config.yml", "plugins/b/outro.yml");
        assertEquals("x: 1", read("plugins/b/outro.yml"));
        write("plugins/b/config.yml", "y");
        assertThrows(IllegalArgumentException.class, () -> folder.move("plugins/b/config.yml", "plugins/b/outro.yml"), "never over something");
        assertThrows(IllegalArgumentException.class, () -> folder.move("plugins", "plugins/b/dentro"));
        assertThrows(IllegalArgumentException.class, () -> write("plugins", "x"), "a file does not take the place of a folder");
        assertEquals("plugins/b/outro cópia.yml", folder.copy("plugins/b/outro.yml"));
        assertEquals("plugins/b/outro cópia 2.yml", folder.copy("plugins/b/outro.yml"));
        folder.delete("plugins");
        assertTrue(folder.list("").isEmpty());
        assertEquals(0, Files.list(data.resolve("temporary")).count(), "nothing is left in the middle");
    }

    private Path extract(byte[] zip, Zips.Limits limits) throws IOException {
        Path out = Files.createDirectory(folder.temporary());
        try {
            Zips.extract(new ByteArrayInputStream(zip), out, limits);
            folder.merge(out, "");
        } finally {
            Folder.erase(out);
        }
        return out;
    }

    private static byte[] zip(String name, byte[] content, int times) throws IOException {
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        try (ZipOutputStream zip = new ZipOutputStream(bytes)) {
            zip.putNextEntry(new ZipEntry(name));
            for (int i = 0; i < times; i++) zip.write(content);
        }
        return bytes.toByteArray();
    }

    private static final Zips.Limits PLENTY = new Zips.Limits(1L << 30, 100, 200);

    @Test
    void refusesZipsThatLeave() throws IOException {
        for (String name : List.of("../fora.txt", "a/../../fora.txt", "/fora.txt", "..\\fora.txt")) {
            assertThrows(IllegalArgumentException.class, () -> extract(zip(name, new byte[]{1}, 1), PLENTY), name);
        }
        assertFalse(Files.exists(data.resolve("temporary/fora.txt")));
        assertFalse(Files.exists(data.resolve("files/fora.txt")));
    }

    @Test
    void refusesZipsThatGrow() throws IOException {
        byte[] bomb = zip("zeros", new byte[1 << 20], 300);
        assertThrows(IllegalArgumentException.class, () -> extract(bomb, PLENTY));
        assertThrows(IllegalArgumentException.class, () -> extract(zip("a", new byte[2000], 1), new Zips.Limits(1000, 100, 200)));
        ByteArrayOutputStream many = new ByteArrayOutputStream();
        try (ZipOutputStream zip = new ZipOutputStream(many)) {
            for (int i = 0; i < 101; i++) zip.putNextEntry(new ZipEntry("f" + i));
        }
        assertThrows(IllegalArgumentException.class, () -> extract(many.toByteArray(), PLENTY));
        assertThrows(IllegalArgumentException.class, () -> extract("isto não é um zip".getBytes(StandardCharsets.UTF_8), PLENTY));
        assertTrue(folder.list("").isEmpty());
    }

    @Test
    void zipsComeBackTheSame() throws IOException {
        write("mundo/level.dat", "nível");
        write("server.properties", "a=1");
        folder.newFolder("vazia");
        ByteArrayOutputStream zip = new ByteArrayOutputStream();
        Zips.make(folder, List.of(""), zip, read -> {
        });
        write("mundo/level.dat", "outro");
        folder.delete("vazia");
        extract(zip.toByteArray(), PLENTY);
        assertEquals("nível", read("mundo/level.dat"));
        assertTrue(folder.find("vazia").folder());
    }

    @Test
    void aFileInPiecesIsOnlyThereWhenItIsWhole() throws IOException {
        Transfers transfers = new Transfers(data.resolve("temporary"));
        assertFalse(transfers.receive(folder, "plugins/a.jar", "abcdefgh12", 0, 6, new ByteArrayInputStream("abc".getBytes())));
        assertFalse(folder.has("plugins/a.jar"));
        assertThrows(IllegalArgumentException.class, () -> transfers.receive(folder, "plugins/a.jar", "abcdefgh12", 1, 6, new ByteArrayInputStream("x".getBytes())), "in the wrong place");
        assertThrows(IOException.class, () -> transfers.receive(folder, "plugins/a.jar", "abcdefgh12", 3, 6, new ByteArrayInputStream("defg".getBytes())), "more than it said");
        assertTrue(transfers.receive(folder, "plugins/a.jar", "abcdefgh12", 3, 6, new ByteArrayInputStream("def".getBytes())), "the same piece can come again");
        assertEquals("abcdef", read("plugins/a.jar"));
        assertThrows(IllegalArgumentException.class, () -> transfers.receive(folder, "a", "../../x", 0, 1, new ByteArrayInputStream(new byte[1])));
    }
}
