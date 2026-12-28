package yukirito.panel;

import org.postgresql.ds.PGSimpleDataSource;

import javax.sql.DataSource;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.HexFormat;
import java.util.Map;
import java.util.TreeMap;
import java.util.stream.Stream;

/**
 * Brings the database to the version of the code, before anything else, so every deploy does it and nothing starts if it fails.
 * Each file runs once, in order, all of it or nothing.
 */
final class Migrations {

    /** Any number, the same for everybody who migrates this database. */
    private static final long LOCK = 0x79756B69;
    private static final long PATIENCE = 60_000;

    private Migrations() {
    }

    /** @param args the folder with the .sql files */
    static void main(String[] args) throws InterruptedException {
        if (!update(System.getenv("DATABASE_URL"), Path.of(args[0]), "migrations")) System.exit(1);
    }

    /**
     * Waits for the database and brings it up to date, telling on the console how it went.
     *
     * @param table where the files that ran are written down
     */
    static boolean update(String url, Path folder, String table) throws InterruptedException {
        try {
            PGSimpleDataSource source = DatabaseUrl.parse(url);
            source.setSocketTimeout(0); //a big table may take long
            waitFor(source);
            int count = run(source, folder, table);
            System.out.println(count == 0 ? "Banco de dados em dia." : "Banco de dados atualizado: " + count + (count == 1 ? " migration nova." : " migrations novas."));
            return true;
        } catch (SQLException | IOException | IllegalArgumentException | IllegalStateException e) {
            System.err.println("O banco de dados não foi atualizado: " + e.getMessage());
            return false;
        }
    }

    /** The database may still be starting, or restarting. */
    private static void waitFor(DataSource source) throws SQLException, InterruptedException {
        long end = System.currentTimeMillis() + PATIENCE;
        while (true) {
            try (Connection connection = source.getConnection()) {
                return;
            } catch (SQLException e) {
                String state = e.getSQLState();
                boolean mayPass = state != null && (state.startsWith("08") || state.equals("57P03"));
                if (!mayPass || System.currentTimeMillis() > end) throw e;
                System.out.println("Esperando o banco de dados...");
                Thread.sleep(3000);
            }
        }
    }

    /** @return how many were applied */
    static int run(DataSource source, Path folder, String table) throws SQLException, IOException {
        int applied = 0;
        try (Connection connection = source.getConnection()) {
            connection.setAutoCommit(false);
            for (Map.Entry<Integer, Path> file : files(folder).entrySet()) {
                if (apply(connection, table, file.getKey(), file.getValue())) applied++;
                connection.commit(); //closing without it undoes the file that failed
            }
        }
        return applied;
    }

    /**
     * The same in the transaction of the caller, only up to a file.
     *
     * @param last number of the last file
     */
    static void run(Connection connection, Path folder, String table, int last) throws SQLException, IOException {
        for (Map.Entry<Integer, Path> file : files(folder).headMap(last, true).entrySet()) apply(connection, table, file.getKey(), file.getValue());
    }

    /** By number, as they are written down when a file runs. */
    static Map<Integer, String> checksums(Path folder) throws IOException {
        Map<Integer, String> sums = new TreeMap<>();
        for (Map.Entry<Integer, Path> file : files(folder).entrySet()) sums.put(file.getKey(), sum(Files.readString(file.getValue())));
        return sums;
    }

    private static TreeMap<Integer, Path> files(Path folder) throws IOException {
        TreeMap<Integer, Path> files = new TreeMap<>();
        try (Stream<Path> list = Files.list(folder)) {
            for (Path file : list.filter(file -> file.toString().endsWith(".sql")).toList()) {
                String name = file.getFileName().toString();
                if (!name.matches("\\d{4}_\\w+\\.sql")) throw new IllegalStateException("nome inválido de migration: " + name);
                Path same = files.put(Integer.parseInt(name.substring(0, 4)), file);
                if (same != null) throw new IllegalStateException("duas migrations com o mesmo número: " + same.getFileName() + " e " + name);
            }
        }
        if (files.isEmpty()) throw new IllegalStateException("nenhuma migration em " + folder);
        return files;
    }

    private static boolean apply(Connection connection, String table, int id, Path file) throws SQLException, IOException {
        String name = file.getFileName().toString(), sql = Files.readString(file), sum = sum(sql);
        try (Statement statement = connection.createStatement()) {
            statement.execute("SET LOCAL client_min_messages = warning");
            statement.execute("SELECT pg_advisory_xact_lock(" + LOCK + ")");
            statement.execute("CREATE TABLE IF NOT EXISTS " + table + " (id INTEGER PRIMARY KEY, name TEXT NOT NULL, checksum TEXT NOT NULL, "
                    + "applied_at TIMESTAMPTZ NOT NULL DEFAULT now())");
            try (ResultSet rs = statement.executeQuery("SELECT checksum FROM " + table + " WHERE id = " + id)) {
                if (rs.next()) {
                    if (rs.getString(1).equals(sum)) return false;
                    throw new IllegalStateException(name + " mudou depois de aplicada. Desfaça a mudança e crie uma migration nova");
                }
            }
            try {
                statement.execute(sql);
            } catch (SQLException e) {
                throw new SQLException(name + ": " + e.getMessage(), e.getSQLState(), e);
            }
        }
        try (PreparedStatement statement = connection.prepareStatement("INSERT INTO " + table + " (id, name, checksum) VALUES (?, ?, ?)")) {
            statement.setInt(1, id);
            statement.setString(2, name);
            statement.setString(3, sum);
            statement.executeUpdate();
        }
        System.out.println("Migration aplicada: " + name);
        return true;
    }

    /** Git may change the line ends. */
    private static String sum(String sql) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(sql.replace("\r\n", "\n").getBytes(StandardCharsets.UTF_8)));
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException(e);
        }
    }
}
