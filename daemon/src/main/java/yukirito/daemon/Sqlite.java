package yukirito.daemon;

import org.sqlite.SQLiteConfig;
import org.sqlite.SQLiteConnection;

import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.nio.channels.Channels;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.TimeUnit;

/**
 * The SQLite databases of a server that is on, which its plugins may be writing to: read as common files, a copy of one could come out broken.
 * SQLite itself copies them, in a program of its own that runs as the user of the server, because what is in these files came from the server
 * and the daemon can do more than it.
 */
final class Sqlite {

    private static final byte[] HEADER = "SQLite format 3\0".getBytes(StandardCharsets.US_ASCII);
    /** What it writes next to a database. A copy is whole, and has none. */
    private static final List<String> COMPANIONS = List.of("-wal", "-shm", "-journal");
    /** Whoever writes to one may have to wait for its copy, so a larger one is not worth it. */
    private static final long LARGEST = 1L << 30;
    private static final int MOST = 500;
    private static final long PATIENCE = 5 * 60;

    private Sqlite() {
    }

    /** The copies, by the path of each database in the server. They go away when it closes. */
    record Copies(Path place, Folder folder, Map<String, String> names) implements AutoCloseable {

        static final Copies NONE = new Copies(null, null, Map.of());

        /** Null for what was not copied. */
        InputStream open(String path) throws IOException {
            String name = names.get(path);
            return name == null ? null : Channels.newInputStream(folder.read(name));
        }

        /** What was next to a database that was copied. */
        boolean leavesOut(String path) {
            return COMPANIONS.stream().anyMatch(end -> path.endsWith(end) && names.containsKey(path.substring(0, path.length() - end.length())));
        }

        @Override
        public void close() throws IOException {
            if (place != null) Folder.erase(place);
        }
    }

    /** @param copies where the folder with them is made, which the user of the server has to be able to go through @param spare how much of the disk has to be left */
    static Copies copy(Server server, Path copies, long spare) throws IOException {
        List<String> found = new ArrayList<>(), left = new ArrayList<>();
        long[] room = {copies.toFile().getUsableSpace() - spare};
        server.folder.walk("", (path, entry, content) -> {
            if (entry.folder() || !Arrays.equals(content.readNBytes(HEADER.length), HEADER)) return;
            boolean fits = entry.size() <= LARGEST && entry.size() <= room[0] && found.size() < MOST;
            (fits ? found : left).add(path);
            if (fits) room[0] -= entry.size();
        });
        if (found.isEmpty() && left.isEmpty()) return Copies.NONE;
        Path place = Files.createDirectory(copies.resolve(UUID.randomUUID().toString()));
        boolean whole = false;
        try {
            Identity.permit(place, "rwx------");
            Identity.own(place, server.read(one -> one.user));
            if (!found.isEmpty()) run(server, place, found);
            Folder folder = new Folder(place, place, 0);
            Map<String, String> names = new HashMap<>();
            for (int i = 0; i < found.size(); i++) {
                Folder.Entry copy = folder.find(name(i));
                if (copy != null && !copy.folder() && !copy.link()) names.put(found.get(i), name(i));
                else left.add(found.get(i));
            }
            for (String path : left) server.console.add("[yukirito] O banco " + path + " foi para o backup como um arquivo comum, com o servidor ligado: essa cópia pode vir estragada.");
            whole = true;
            return new Copies(place, folder, names);
        } finally {
            if (!whole) Folder.erase(place);
        }
    }

    private static String name(int i) {
        return i + ".db";
    }

    private static void run(Server server, Path place, List<String> paths) throws IOException {
        Path java = Path.of(System.getProperty("java.home"), "bin", "java");
        String program = String.join(File.pathSeparator, Arrays.stream(System.getProperty("java.class.path").split(File.pathSeparator)).map(one -> Path.of(one).toAbsolutePath().toString()).toList());
        List<String> command = new ArrayList<>(List.of(java.toString(), "-Xmx64M", "-XX:+UseSerialGC", "--enable-native-access=ALL-UNNAMED", "-Djava.io.tmpdir=" + place, "-cp", program, Sqlite.class.getName(), place.toString()));
        command.addAll(paths);
        Process process = server.builder(command, java, Map.of()).redirectErrorStream(true).redirectOutput(ProcessBuilder.Redirect.DISCARD).start();
        try {
            Identity.expendable(process.pid());
            process.getOutputStream().close();
            process.waitFor(PATIENCE, TimeUnit.SECONDS);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IOException("parou no meio");
        } finally {
            process.destroyForcibly();
        }
    }

    // ---- the program that copies

    /** @param args where the copies go, and the path of each database, from the folder of the server */
    public static void main(String[] args) {
        for (int i = 1; i < args.length; i++) {
            Path whole = Path.of(args[0], name(i - 1)), making = Path.of(args[0], "fazendo-" + i);
            try {
                copy(args[i], making);
                Files.move(making, whole); //only a whole one gets the name that is looked for
            } catch (Exception e) {
                System.err.println(args[i] + ": " + e.getMessage());
            }
        }
    }

    /** All at once, so that who keeps writing doesn't make it begin again. */
    static void copy(String from, Path to) throws Exception {
        SQLiteConfig config = new SQLiteConfig();
        config.setReadOnly(true);
        config.setBusyTimeout(15_000);
        try (SQLiteConnection connection = (SQLiteConnection) config.createConnection("jdbc:sqlite:./" + from)) {
            int code = connection.getDatabase().backup("main", to.toString(), null, 100, 150, -1);
            if (code != 0) throw new IOException("o SQLite respondeu " + code);
        }
    }
}
