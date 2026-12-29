package yukirito.daemon;

import com.google.gson.JsonObject;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.file.DirectoryStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/** Large files come in pieces, one request each, and only go to the server when the last one is here. */
final class Transfers {

    static final int LARGEST_PIECE = 8 << 20;
    private static final long OLD = 6 * 3_600_000, LEAST_DISK = 1L << 30;
    private static final int REMEMBERED = 200;

    /** Who is writing one now. A connection that dropped may still be here when the piece comes again by another, and only the last to arrive writes. */
    private static final class Turn {
        private int number;
        /** Where the piece being written began, or -1 between two of them. */
        private long from = -1;
    }

    private final Path folder;
    private final Map<String, Turn> turns = new ConcurrentHashMap<>();
    /** What was answered to the last piece of each one, for who didn't hear it. */
    private final Map<String, JsonObject> done = Collections.synchronizedMap(new LinkedHashMap<>() {
        @Override
        protected boolean removeEldestEntry(Map.Entry<String, JsonObject> eldest) {
            return size() > REMEMBERED;
        }
    });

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
        if (from < 0 || total < 0 || from > total) throw new IllegalArgumentException("Pedido inválido.");
        Path file = file(id);
        Turn turn = turns.computeIfAbsent(id, one -> new Turn());
        int own;
        synchronized (turn) {
            if (from == 0) {
                clean();
                Files.deleteIfExists(file);
                if (Files.getFileStore(folder).getUsableSpace() - total < LEAST_DISK) throw new IllegalArgumentException("O arquivo não cabe no disco.");
                Files.createFile(file);
            } else {
                stop(turn, file);
            }
            if (!Files.exists(file) || Files.size(file) != from) throw new IllegalArgumentException("O envio se perdeu no meio. Mande o arquivo de novo.");
            own = ++turn.number;
            turn.from = from;
        }
        long size;
        try (OutputStream output = Files.newOutputStream(file, StandardOpenOption.APPEND)) {
            size = from + copy(input, output, Math.min(LARGEST_PIECE, total - from), turn, own);
        } catch (IOException e) { //the same piece can come again
            synchronized (turn) {
                if (turn.number == own) stop(turn, file);
            }
            throw e;
        }
        synchronized (turn) {
            if (turn.number != own) throw new IOException("o pedaço veio de novo por outra conexão");
            turn.from = -1;
        }
        if (size < total) return null;
        turns.remove(id);
        return file;
    }

    private Path file(String id) {
        if (!id.matches("[a-z0-9]{8,40}")) throw new IllegalArgumentException("Pedido inválido.");
        return folder.resolve("envio-" + id);
    }

    /** Whoever was writing a piece no longer does, and what came of it goes away. */
    private static void stop(Turn turn, Path file) throws IOException {
        turn.number++;
        if (turn.from >= 0 && Files.exists(file)) {
            try (var channel = Files.newByteChannel(file, StandardOpenOption.WRITE)) {
                channel.truncate(turn.from);
            }
        }
        turn.from = -1;
    }

    /** From where to go on after a connection that dropped: how much is here, or what was answered at the end. */
    JsonObject arrived(String id) throws IOException {
        Path file = file(id);
        JsonObject answer = new JsonObject(), last = done.get(id);
        if (last != null) answer.add("done", last);
        Turn turn = turns.get(id);
        if (turn != null) {
            synchronized (turn) {
                stop(turn, file);
            }
        }
        answer.addProperty("size", Files.exists(file) ? Files.size(file) : 0);
        return answer;
    }

    /** What the last piece was answered. */
    void finish(String id, JsonObject answer) {
        done.put(id, answer);
    }

    /** Nobody wants it anymore. */
    void drop(String id) throws IOException {
        Path file = file(id);
        Turn turn = turns.remove(id);
        if (turn != null) {
            synchronized (turn) {
                turn.number++;
                Files.deleteIfExists(file);
            }
        }
        Files.deleteIfExists(file);
        done.remove(id);
    }

    private static long copy(InputStream input, OutputStream output, long most, Turn turn, int own) throws IOException {
        byte[] buffer = new byte[1 << 16];
        long total = 0;
        for (int count; (count = input.read(buffer)) > 0; ) {
            total += count;
            if (total > most) throw new IOException("veio mais do que o arquivo tem");
            synchronized (turn) {
                if (turn.number != own) throw new IOException("o pedaço veio de novo por outra conexão");
                output.write(buffer, 0, count);
            }
        }
        return total;
    }

    /** Those that nobody finished. */
    private void clean() throws IOException {
        try (DirectoryStream<Path> files = Files.newDirectoryStream(folder, "envio-*")) {
            for (Path file : files) {
                if (Files.getLastModifiedTime(file).toMillis() >= System.currentTimeMillis() - OLD) continue;
                Files.deleteIfExists(file);
                turns.remove(file.getFileName().toString().substring("envio-".length()));
            }
        }
    }
}
