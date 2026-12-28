package yukirito.daemon;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class IconTest {

    @TempDir
    Path data;
    private Folder folder;

    @BeforeEach
    void create() throws IOException {
        folder = new Folder(data.resolve("server"), Files.createDirectory(data.resolve("temporary")), 0);
        folder.create();
    }

    private static byte[] picture(String type, int width, int height) throws IOException {
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        ImageIO.write(new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB), type, bytes);
        return bytes.toByteArray();
    }

    @Test
    void onlyWhatTheGameTakes() throws IOException {
        byte[] right = picture("png", 64, 64), changed = right.clone();
        changed[changed.length - 20] ^= 1;
        assertTrue(Icon.isRight(right));
        for (byte[] wrong : new byte[][]{picture("png", 65, 64), picture("png", 64, 128), picture("jpg", 64, 64), Arrays.copyOf(right, right.length - 6), changed, new byte[0], new byte[200 << 10]}) {
            assertFalse(Icon.isRight(wrong));
            assertThrows(IllegalArgumentException.class, () -> Icon.write(folder, wrong));
        }
        assertNull(Icon.read(folder));
        Icon.write(folder, right);
        assertArrayEquals(right, Icon.read(folder));
        Icon.remove(folder);
        assertNull(Icon.read(folder));
        Icon.remove(folder);
    }

    @Test
    void neverOutOfTheFolder() throws IOException {
        Path other = data.resolve("other.png");
        Files.writeString(other, "de outro");
        Files.createSymbolicLink(data.resolve("server/server-icon.png"), other);
        assertEquals(0, Icon.read(folder).length, "it is there, but it is not read");
        Icon.write(folder, picture("png", 64, 64));
        assertEquals("de outro", Files.readString(other));
        assertFalse(Files.isSymbolicLink(data.resolve("server/server-icon.png")));
    }
}
