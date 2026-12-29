package yukirito.daemon;

import org.junit.jupiter.api.Test;

import java.io.ByteArrayOutputStream;
import java.io.DataOutputStream;
import java.io.IOException;
import java.util.zip.GZIPOutputStream;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

/** A level.dat with a bit of everything before what is looked for. */
class LevelTest {

    interface Writer {
        void write(DataOutputStream output) throws IOException;
    }

    static byte[] zipped(Writer writer) throws IOException {
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        try (DataOutputStream output = new DataOutputStream(new GZIPOutputStream(bytes))) {
            writer.write(output);
        }
        return bytes.toByteArray();
    }

    private static void name(DataOutputStream output, int type, String name) throws IOException {
        output.writeByte(type);
        output.writeUTF(name);
    }

    static byte[] level(String version) throws IOException {
        return zipped(output -> {
            name(output, 10, "");
            name(output, 10, "Data");
            name(output, 9, "Mods"); //a list of two compounds
            output.writeByte(10);
            output.writeInt(2);
            for (int i = 0; i < 2; i++) {
                name(output, 8, "Name");
                output.writeUTF("não é esta");
                name(output, 11, "Numbers");
                output.writeInt(2);
                output.writeLong(1);
                output.writeByte(0);
            }
            name(output, 9, "Empty");
            output.writeByte(0);
            output.writeInt(0);
            name(output, 4, "Time");
            output.writeLong(5);
            name(output, 10, "Version");
            name(output, 1, "Snapshot");
            output.writeByte(0);
            name(output, 8, "Name");
            output.writeUTF(version);
            output.writeByte(0);
            output.writeByte(0);
            output.writeByte(0);
        });
    }

    @Test
    void theVersionThatSavedIt() throws IOException {
        assertEquals("1.21.1", Level.version(level("1.21.1")));
    }

    @Test
    void whatIsWrongSaysNothing() throws IOException {
        assertNull(Level.version("isto não é um mundo".getBytes()));
        assertNull(Level.version(new byte[0]));
        byte[] whole = level("1.21.1");
        assertNull(Level.version(java.util.Arrays.copyOf(whole, whole.length / 2)));
        assertNull(Level.version(zipped(output -> { //says that it has two thousand million bytes, and less than nothing
            name(output, 10, "");
            name(output, 7, "a");
            output.writeInt(Integer.MAX_VALUE);
        })));
        assertNull(Level.version(zipped(output -> {
            name(output, 10, "");
            name(output, 7, "a");
            output.writeInt(-5);
        })));
        assertNull(Level.version(zipped(output -> { //one list inside another, without end
            name(output, 10, "");
            name(output, 9, "a");
            for (int i = 0; i < 100_000; i++) {
                output.writeByte(9);
                output.writeInt(1);
            }
        })));
        assertNull(Level.version(zipped(output -> { //an old one, without the version
            name(output, 10, "");
            name(output, 10, "Data");
            output.writeByte(0);
            output.writeByte(0);
        })));
    }
}
