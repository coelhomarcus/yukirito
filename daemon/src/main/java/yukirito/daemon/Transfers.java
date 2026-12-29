package yukirito.daemon;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.file.DirectoryStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;

/** Large files come in pieces, one request each, and only go to the server when the last one is here. */
final class Transfers {

    static final int LARGEST_PIECE = 8 << 20;
    private static final long OLD = 6 * 3_600_000, LEAST_DISK = 1L << 30;

    private final Path folder;

    Transfers(Path temporary) {
        folder = temporary;
    }

    /**
     * @param id made by who sends, the same for all the pieces
     * @param from where this piece begins, which has to be where the last one ended
     * @return true if it was the last one
     */
    boolean receive(Folder target, String path, String id, long from, long total, InputStream input) throws IOException {
        Folder.parts(path);
        Path file = receive(id, from, total, input);
        if (file == null) return false;
        try {
            target.take(file, path);
        } finally {
            Files.deleteIfExists(file);
        }
        return true;
    }

    /** One that doesn't go to a server. @return where it is when it is whole, for who asks to take away, and null before */
    Path receive(String id, long from, long total, InputStream input) throws IOException {
        if (!id.matches("[a-z0-9]{8,40}") || from < 0 || total < 0 || from > total) throw new IllegalArgumentException("Pedido inválido.");
        Path file = folder.resolve("envio-" + id);
        if (from == 0) {
            clean();
            Files.deleteIfExists(file);
            if (Files.getFileStore(folder).getUsableSpace() - total < LEAST_DISK) throw new IllegalArgumentException("O arquivo não cabe no disco.");
            Files.createFile(file);
        }
        if (!Files.exists(file) || Files.size(file) != from) throw new IllegalArgumentException("O envio se perdeu no meio. Mande o arquivo de novo.");
        long size;
        try (OutputStream output = Files.newOutputStream(file, StandardOpenOption.APPEND)) {
            size = from + copy(input, output, Math.min(LARGEST_PIECE, total - from));
        } catch (IOException e) { //the same piece can come again
            try (var channel = Files.newByteChannel(file, StandardOpenOption.WRITE)) {
                channel.truncate(from);
            }
            throw e;
        }
        return size < total ? null : file;
    }

    private static long copy(InputStream input, OutputStream output, long most) throws IOException {
        byte[] buffer = new byte[1 << 16];
        long total = 0;
        for (int count; (count = input.read(buffer)) > 0; ) {
            total += count;
            if (total > most) throw new IOException("veio mais do que o arquivo tem");
            output.write(buffer, 0, count);
        }
        return total;
    }

    /** Those that nobody finished. */
    private void clean() throws IOException {
        try (DirectoryStream<Path> files = Files.newDirectoryStream(folder, "envio-*")) {
            for (Path file : files) if (Files.getLastModifiedTime(file).toMillis() < System.currentTimeMillis() - OLD) Files.deleteIfExists(file);
        }
    }
}
