package yukirito.daemon;

import java.io.ByteArrayInputStream;
import java.io.DataInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.zip.GZIPInputStream;

/** The level.dat of a world, of which only the version of Minecraft that saved it is read. It may come from anyone, so nothing in it is believed: how deep it goes and how much is read have an end. */
final class Level {

    static final int LARGEST = 8 << 20;
    private static final int MOST = 64 << 20, DEEPEST = 64;
    private static final int END = 0, BYTE = 1, SHORT = 2, INT = 3, LONG = 4, FLOAT = 5, DOUBLE = 6, BYTES = 7, TEXT = 8, LIST = 9, COMPOUND = 10, INTS = 11, LONGS = 12;

    private final DataInputStream input;
    private long left = MOST;

    private Level(InputStream input) {
        this.input = new DataInputStream(input);
    }

    /** @param file as it is in the folder of the world @return null if it doesn't say, as before 1.9, or can't be read */
    static String version(byte[] file) {
        try (InputStream open = new GZIPInputStream(new ByteArrayInputStream(file))) {
            Level level = new Level(open);
            if (level.input.readUnsignedByte() != COMPOUND) return null;
            level.input.readUTF();
            return level.find(0, "Data", "Version", "Name");
        } catch (IOException e) {
            return null;
        }
    }

    /** Goes through a compound until the one it looks for. */
    private String find(int at, String... path) throws IOException {
        for (int type; (type = input.readUnsignedByte()) != END; ) {
            String name = input.readUTF();
            take(3 + name.length());
            if (name.equals(path[at])) {
                if (at == path.length - 1) return type == TEXT ? input.readUTF() : null;
                return type == COMPOUND ? find(at + 1, path) : null;
            }
            skip(type, 0);
        }
        return null;
    }

    private void skip(int type, int depth) throws IOException {
        if (depth > DEEPEST) throw new IOException("fundo demais");
        switch (type) {
            case BYTE -> pass(1);
            case SHORT -> pass(2);
            case INT, FLOAT -> pass(4);
            case LONG, DOUBLE -> pass(8);
            case BYTES -> pass(input.readInt());
            case TEXT -> pass(input.readUnsignedShort());
            case INTS -> pass(4L * input.readInt());
            case LONGS -> pass(8L * input.readInt());
            case LIST -> {
                int inside = input.readUnsignedByte(), count = input.readInt();
                for (int i = 0; i < count; i++) {
                    take(1);
                    if (inside != END) skip(inside, depth + 1);
                }
            }
            case COMPOUND -> {
                for (int inside; (inside = input.readUnsignedByte()) != END; ) {
                    take(1);
                    pass(input.readUnsignedShort());
                    skip(inside, depth + 1);
                }
            }
            default -> throw new IOException("não é um level.dat");
        }
    }

    private void take(long bytes) throws IOException {
        if (bytes < 0 || (left -= bytes) < 0) throw new IOException("grande demais");
    }

    private void pass(long bytes) throws IOException {
        take(bytes);
        input.skipNBytes(bytes);
    }
}
