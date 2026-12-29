package yukirito.daemon;

import com.google.gson.JsonObject;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;

import static org.junit.jupiter.api.Assertions.*;
import static org.junit.jupiter.api.Assumptions.assumeFalse;

/** The databases of a server that is on, copied while somebody writes to them. */
class SqliteTest {

    @TempDir
    Path data;
    private Servers servers;
    private Server server;

    @BeforeEach
    void open() throws Exception {
        servers = new Servers(data.resolve("yukirito"), new Ports("41000-41002", 1), Javas.ofMachine(), new Downloads(""), Map.of("custom", new Custom()), 4096);
        JsonObject body = new JsonObject();
        body.addProperty("name", "A");
        body.addProperty("software", "custom");
        body.addProperty("memory", 1024);
        body.addProperty("eula", true);
        body.addProperty("user", "eu");
        body.addProperty("start", false);
        server = servers.create(body);
        for (int i = 0; i < 200 && server.read(one -> one.install) != Definition.Install.READY; i++) Thread.sleep(25);
    }

    @AfterEach
    void close() throws InterruptedException {
        servers.close();
    }

    private static Connection connect(Path file) throws SQLException {
        return DriverManager.getConnection("jdbc:sqlite:" + file);
    }

    private static String ask(Statement statement, String sql) throws SQLException {
        try (ResultSet rs = statement.executeQuery(sql)) {
            return rs.next() ? rs.getString(1) : null;
        }
    }

    /** What a backup would have. */
    private Path unpacked() throws Exception {
        ByteArrayOutputStream zip = new ByteArrayOutputStream();
        try (Sqlite.Copies copies = Sqlite.copy(server, servers.copies(), 0)) {
            Zips.make(server.folder, List.of(""), zip, read -> {
            }, copies, java.util.Map.of());
        }
        try (Stream<Path> left = Files.list(servers.copies())) {
            assertEquals(0, left.count(), "the copies go away");
        }
        Path target = Files.createTempDirectory(data, "volta");
        Zips.extract(new ByteArrayInputStream(zip.toByteArray()), target, new Zips.Limits(1 << 30, 1000, 1000));
        return target;
    }

    /** The plugin: a program of its own, as SQLite lets go of its locks when somebody else of the same program reads the file. It writes to two tables at once until it is told to stop. */
    static final class Writer {
        public static void main(String[] args) throws Exception {
            try (Connection connection = connect(Path.of(args[0])); Statement statement = connection.createStatement()) {
                statement.execute("PRAGMA busy_timeout = 10000");
                statement.execute("PRAGMA journal_mode = " + args[1]);
                statement.execute("PRAGMA wal_autocheckpoint = 0"); //all of it stays next to the file
                statement.executeUpdate("CREATE TABLE a (n INTEGER, text TEXT); CREATE TABLE b (n INTEGER, text TEXT)");
                connection.setAutoCommit(false);
                for (int i = 1; System.in.available() == 0; i++) {
                    for (String table : new String[]{"a", "b"}) statement.executeUpdate("INSERT INTO " + table + " VALUES (" + i + ", hex(randomblob(2000)))");
                    connection.commit();
                    Thread.sleep(2);
                    if (i == 20) System.out.println("gravando");
                }
            }
        }
    }

    /** With each of the two ways it has of writing. */
    @Test
    void copiesWhatIsBeingWritten() throws Exception {
        assumeFalse(Identity.ACTIVE, "as root in the image being built, the user of the server reaches neither the program of the tests nor their folder");
        server.folder.write("plugins/x/a.txt", "a".getBytes());
        for (String mode : List.of("WAL", "DELETE")) {
            String path = "plugins/x/" + mode.toLowerCase() + ".db";
            Path file = server.folder.root.resolve(path);
            Process writer = new ProcessBuilder(Path.of(System.getProperty("java.home"), "bin", "java").toString(), "--enable-native-access=ALL-UNNAMED", "-cp", System.getProperty("java.class.path"),
                    Writer.class.getName(), file.toString(), mode).redirectError(ProcessBuilder.Redirect.DISCARD).start();
            try {
                assertEquals("gravando", writer.inputReader().readLine());
                for (int i = 0; i < 3; i++) {
                    Path copy = unpacked();
                    assertFalse(Files.exists(copy.resolve(path + "-wal")), "a copy is whole");
                    assertEquals("a", Files.readString(copy.resolve("plugins/x/a.txt")));
                    assertTrue(rows(copy.resolve(path)) >= 20, mode + ": also what had not gone to the file yet");
                }
                assertTrue(writer.isAlive(), "who was writing keeps writing");
                writer.getOutputStream().write('\n');
                writer.getOutputStream().flush();
                assertEquals(0, writer.waitFor());
                assertTrue(rows(file) > 20);
            } finally {
                writer.destroyForcibly();
            }
        }
    }

    /** Of a database that is right, with never half of what was written together. */
    private static int rows(Path file) throws SQLException {
        try (Connection back = connect(file); Statement read = back.createStatement()) {
            assertEquals("ok", ask(read, "PRAGMA integrity_check"));
            assertEquals(ask(read, "SELECT max(n) FROM a"), ask(read, "SELECT max(n) FROM b"));
            assertEquals(ask(read, "SELECT count(*) FROM a"), ask(read, "SELECT count(*) FROM b"));
            return Integer.parseInt(ask(read, "SELECT count(*) FROM a"));
        }
    }

    @Test
    void whatIsNotADatabaseGoesAsItIs() throws Exception {
        byte[] broken = ("SQLite format 3\0" + "x".repeat(5000)).getBytes(StandardCharsets.US_ASCII);
        server.folder.write("quebrado.db", broken);
        server.folder.write("quebrado.db-wal", "resto".getBytes());
        server.folder.write("outro.db", "nada".getBytes());
        Path copy = unpacked();
        assertArrayEquals(broken, Files.readAllBytes(copy.resolve("quebrado.db")));
        assertTrue(Files.exists(copy.resolve("quebrado.db-wal")), "it still needs what is next to it");
        assertEquals("nada", Files.readString(copy.resolve("outro.db")));
        assertTrue(server.console.after(0, 0).lines().stream().anyMatch(line -> line.contains("quebrado.db")), "and it says so");
    }

    @Test
    void neverLeavesTheFolder() throws Exception {
        Path outside = data.resolve("fora.db");
        try (Connection connection = connect(outside); Statement statement = connection.createStatement()) {
            statement.executeUpdate("CREATE TABLE segredo (a TEXT)");
        }
        Files.createSymbolicLink(server.folder.root.resolve("dentro.db"), outside);
        Files.createSymbolicLink(server.folder.root.resolve("pasta"), data);
        try (Sqlite.Copies copies = Sqlite.copy(server, servers.copies(), 0)) {
            assertTrue(copies.names().isEmpty());
        }
        Path copy = unpacked();
        assertFalse(Files.exists(copy.resolve("dentro.db")) || Files.exists(copy.resolve("pasta")));
    }

    @Test
    void withoutRoomItIsNotCopied() throws Exception {
        try (Connection connection = connect(server.folder.root.resolve("a.db")); Statement statement = connection.createStatement()) {
            statement.executeUpdate("CREATE TABLE a (a TEXT)");
        }
        try (Sqlite.Copies copies = Sqlite.copy(server, servers.copies(), Long.MAX_VALUE)) {
            assertTrue(copies.names().isEmpty());
        }
    }
}
