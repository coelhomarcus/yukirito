package yukirito.daemon;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.time.Duration;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.List;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

import static org.junit.jupiter.api.Assertions.*;

/** What comes wrong is never left in the folder of a server. */
class DownloadsTest {

    private static final String URL = "https://exemplo.test/server.jar";

    @TempDir
    Path folder;
    private Path target;

    @BeforeEach
    void place() {
        target = folder.resolve("server.jar");
    }

    private static byte[] jar(String inside) throws IOException {
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        try (ZipOutputStream zip = new ZipOutputStream(bytes)) {
            zip.putNextEntry(new ZipEntry(inside));
            zip.write(1);
        }
        return bytes.toByteArray();
    }

    /** Answers with these bytes, without asking anyone. */
    private void fetch(byte[] sent, long told, String algorithm, String sum, long size) throws IOException {
        new Downloads("") {
            @Override
            Answer open(String url, Duration patience) {
                return new Answer(new ByteArrayInputStream(sent), told);
            }
        }.fetch(new Downloads.File(URL, algorithm, sum, size), target, line -> {
        }, this::told);
    }

    private final List<String> seen = new ArrayList<>();

    private void told(long done, long total) {
        seen.add(done + "/" + total);
    }

    private void refused(String why, byte[] sent, long told, String algorithm, String sum, long size) {
        IOException refusal = assertThrows(IOException.class, () -> fetch(sent, told, algorithm, sum, size));
        assertTrue(refusal.getMessage().contains(why), refusal.getMessage());
        assertFalse(Files.exists(target), "nothing is left: " + why);
    }

    @Test
    void onlyWhatIsRightStays() throws Exception {
        byte[] jar = jar("META-INF/MANIFEST.MF");
        String sum = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(jar));
        fetch(jar, jar.length, "SHA-256", sum.toUpperCase(), jar.length);
        assertArrayEquals(jar, Files.readAllBytes(target));
        Files.delete(target);

        refused("a soma SHA-256 é outra", jar, jar.length, "SHA-256", "0".repeat(64), jar.length);
        refused("a soma SHA-1 é outra", jar, 0, "SHA-1", sum, 0);
        refused("veio pela metade", jar, 0, "SHA-256", sum, jar.length + 1);
    }

    @Test
    void withoutASumItsSizeAndContentCount() throws Exception {
        byte[] jar = jar("META-INF/MANIFEST.MF"), other = jar("leia.txt"), page = "<html>Erro</html>".getBytes();
        fetch(jar, jar.length, null, null, 0);
        Files.delete(target);
        refused("veio pela metade", jar, jar.length + 5, null, null, 0);
        refused("veio estragado", page, page.length, null, null, 0);
        refused("não é um programa em Java", other, other.length, null, null, 0);
    }

    @Test
    void itTellsHowMuchCame() throws Exception {
        byte[] jar = jar("META-INF/MANIFEST.MF");
        fetch(jar, jar.length, null, null, 0);
        assertEquals(List.of("0/" + jar.length, jar.length + "/" + jar.length), seen);
        seen.clear();
        fetch(jar, 0, null, null, 0);
        assertEquals(jar.length + "/0", seen.getLast());
    }

    @Test
    void onlyByHttps() {
        IOException refusal = assertThrows(IOException.class, () -> new Downloads("").fetch(new Downloads.File("http://exemplo.test/a.jar", null, null, 0), target, line -> {
        }, this::told));
        assertTrue(refusal.getMessage().contains("HTTPS"), refusal.getMessage());
        assertFalse(Files.exists(target));
    }
}
