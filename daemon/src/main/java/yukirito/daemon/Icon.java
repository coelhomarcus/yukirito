package yukirito.daemon;

import java.io.IOException;
import java.nio.BufferUnderflowException;
import java.nio.ByteBuffer;
import java.util.zip.CRC32;

/** The picture of a server in the game's list. The game only takes a PNG of 64 by 64, and says nothing in the page when it refuses. */
final class Icon {

    static final String FILE = "server-icon.png";
    private static final long SIGNATURE = 0x89504E470D0A1A0AL;
    private static final int SIDE = 64, HEADER = 0x49484452, END = 0x49454E44, LARGEST = 128 << 10;

    private Icon() {
    }

    /** Null if there is none. What is there may be something that the game does not take: see {@link #isRight}. */
    static byte[] read(Folder folder) throws IOException {
        byte[] bytes = folder.read(FILE, LARGEST);
        return bytes == null && folder.has(FILE) ? new byte[0] : bytes;
    }

    /** Whole, a PNG and of the right size. */
    static boolean isRight(byte[] bytes) {
        if (bytes.length > LARGEST) return false;
        ByteBuffer file = ByteBuffer.wrap(bytes);
        try {
            if (file.getLong() != SIGNATURE) return false;
            for (boolean first = true; ; first = false) {
                int length = file.getInt(), from = file.position(), type = file.getInt();
                if (length < 0 || length > file.remaining() || first != (type == HEADER)) return false;
                if (first && (length != 13 || file.getInt(from + 4) != SIDE || file.getInt(from + 8) != SIDE)) return false;
                CRC32 sum = new CRC32();
                sum.update(bytes, from, 4 + length);
                file.position(from + 4 + length);
                if (file.getInt() != (int) sum.getValue()) return false;
                if (type == END) return true;
            }
        } catch (BufferUnderflowException | IndexOutOfBoundsException e) { //it ends in the middle
            return false;
        }
    }

    static void write(Folder folder, byte[] bytes) throws IOException {
        if (!isRight(bytes)) throw new IllegalArgumentException("O ícone precisa ser um PNG de 64 por 64 pixels.");
        folder.write(FILE, bytes);
    }

    static void remove(Folder folder) throws IOException {
        if (folder.has(FILE)) folder.delete(FILE);
    }
}
