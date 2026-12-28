package yukirito.panel;

import com.zaxxer.hikari.HikariConfig;
import com.zaxxer.hikari.HikariDataSource;

import javax.sql.DataSource;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.List;

/** The tables of the panel. */
final class Store implements AutoCloseable {

    /** @param totpStep the last code that was accepted */
    record Account(long id, String username, String password, String secret, long totpStep) {
    }

    /** @param server the id of the one it was done to, empty for none @param name what that one was called then */
    record Entry(long id, long at, String username, String kind, String action, String detail, String server, String name, String ip) {
    }

    private static final int DAYS = 7;

    private final HikariDataSource pool;

    Store(DataSource source) {
        HikariConfig config = new HikariConfig();
        config.setPoolName("painel");
        config.setDataSource(source);
        config.setMaximumPoolSize(3);
        config.setMinimumIdle(1);
        config.setConnectionTimeout(5000);
        pool = new HikariDataSource(config);
    }

    boolean isEmpty() throws SQLException {
        try (Connection connection = pool.getConnection(); PreparedStatement statement = prepare(connection, "SELECT 1 FROM accounts LIMIT 1"); ResultSet rs = statement.executeQuery()) {
            return !rs.next();
        }
    }

    /** @return false if somebody was faster */
    boolean createFirst(String username, String password, String secret, long totpStep) throws SQLException {
        try (Connection connection = pool.getConnection()) {
            connection.setAutoCommit(false);
            try (PreparedStatement lock = prepare(connection, "LOCK TABLE accounts IN EXCLUSIVE MODE");
                 PreparedStatement insert = prepare(connection, "INSERT INTO accounts (username, password, totp_secret, totp_step) "
                         + "SELECT ?, ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM accounts)", username, password, secret, totpStep)) {
                lock.execute();
                boolean created = insert.executeUpdate() == 1;
                connection.commit();
                return created;
            } catch (SQLException e) {
                connection.rollback();
                throw e;
            } finally {
                connection.setAutoCommit(true);
            }
        }
    }

    /** Null if there is none. */
    Account account(String username) throws SQLException {
        return account("SELECT * FROM accounts WHERE lower(username) = lower(?)", username);
    }

    Account ofSession(String tokenHash) throws SQLException {
        return account("SELECT a.* FROM accounts a JOIN sessions s ON s.account_id = a.id WHERE s.token_hash = ? AND s.expires_at > now()", tokenHash);
    }

    private Account account(String sql, String param) throws SQLException {
        try (Connection connection = pool.getConnection(); PreparedStatement statement = prepare(connection, sql, param); ResultSet rs = statement.executeQuery()) {
            return rs.next() ? new Account(rs.getLong("id"), rs.getString("username"), rs.getString("password"), rs.getString("totp_secret"), rs.getLong("totp_step")) : null;
        }
    }

    /** @return false if the code was used in the meantime */
    boolean useCode(long account, long step) throws SQLException {
        return update("UPDATE accounts SET totp_step = ? WHERE id = ? AND totp_step < ?", step, account, step) == 1;
    }

    void setPassword(long account, String password) throws SQLException {
        update("UPDATE accounts SET password = ? WHERE id = ?", password, account);
    }

    void addSession(String tokenHash, long account) throws SQLException {
        update("DELETE FROM sessions WHERE expires_at < now()");
        update("INSERT INTO sessions (token_hash, account_id, expires_at) VALUES (?, ?, now() + make_interval(days => ?))", tokenHash, account, DAYS);
    }

    void endSession(String tokenHash) throws SQLException {
        update("DELETE FROM sessions WHERE token_hash = ?", tokenHash);
    }

    void endOtherSessions(long account, String tokenHash) throws SQLException {
        update("DELETE FROM sessions WHERE account_id = ? AND token_hash <> ?", account, tokenHash);
    }

    void removeAccounts() throws SQLException {
        update("DELETE FROM accounts");
    }

    void log(Entry entry) throws SQLException {
        update("INSERT INTO activity (username, kind, action, detail, server, server_name, ip) VALUES (?, ?, ?, ?, ?, ?, ?)", entry.username, entry.kind, entry.action, entry.detail, entry.server, entry.name, entry.ip);
    }

    /**
     * @param before only the ones older than this number, 0 for the last ones
     * @param text   in the person, the action, the detail, the server or the address, empty for all
     * @param kind   empty for all
     * @param server the id of one, empty for all
     */
    record Search(long before, String text, String kind, String server) {
    }

    /** Newest first. */
    List<Entry> entries(Search search, int count) throws SQLException {
        List<Entry> entries = new ArrayList<>();
        try (Connection connection = pool.getConnection(); PreparedStatement statement = prepare(connection, "SELECT * FROM activity WHERE (? = 0 OR id < ?) "
                + "AND strpos(lower(username || ' ' || action || ' ' || detail || ' ' || server_name || ' ' || ip), lower(?)) > 0 AND (? = '' OR kind = ?) AND (? = '' OR server = ?) ORDER BY id DESC LIMIT ?",
                search.before, search.before, search.text, search.kind, search.kind, search.server, search.server, count); ResultSet rs = statement.executeQuery()) {
            while (rs.next()) entries.add(new Entry(rs.getLong("id"), rs.getTimestamp("at").getTime(), rs.getString("username"), rs.getString("kind"), rs.getString("action"), rs.getString("detail"), rs.getString("server"), rs.getString("server_name"), rs.getString("ip")));
        }
        return entries;
    }

    private int update(String sql, Object... params) throws SQLException {
        try (Connection connection = pool.getConnection(); PreparedStatement statement = prepare(connection, sql, params)) {
            return statement.executeUpdate();
        }
    }

    private static PreparedStatement prepare(Connection connection, String sql, Object... params) throws SQLException {
        PreparedStatement statement = connection.prepareStatement(sql);
        for (int i = 0; i < params.length; i++) statement.setObject(i + 1, params[i]);
        return statement;
    }

    @Override
    public void close() {
        pool.close();
    }
}
