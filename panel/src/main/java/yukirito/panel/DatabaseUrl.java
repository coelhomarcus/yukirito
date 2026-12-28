package yukirito.panel;

import org.postgresql.ds.PGSimpleDataSource;

import java.net.URI;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;

/** Reads DATABASE_URL as hosts give it: postgresql://user:password@host:port/database?sslmode=require */
final class DatabaseUrl {

    private DatabaseUrl() {
    }

    static PGSimpleDataSource parse(String url) {
        URI uri;
        try {
            uri = URI.create(url.trim());
        } catch (IllegalArgumentException e) {
            throw invalid(); //without the cause, which would print the password
        }
        String user = uri.getRawUserInfo(), path = uri.getRawPath();
        if (uri.getScheme() == null || !uri.getScheme().matches("postgres(ql)?") || uri.getHost() == null || user == null || path == null || path.length() < 2) {
            throw invalid();
        }
        PGSimpleDataSource source = new PGSimpleDataSource();
        source.setUrl("jdbc:postgresql://" + uri.getHost() + ":" + (uri.getPort() < 0 ? 5432 : uri.getPort()) + path
                + (uri.getRawQuery() == null ? "" : "?" + uri.getRawQuery()));
        String[] parts = user.split(":", 2);
        source.setUser(decode(parts[0]));
        if (parts.length == 2) source.setPassword(decode(parts[1]));
        source.setApplicationName("yukirito");
        source.setConnectTimeout(10);
        source.setSocketTimeout(30); //a dead connection must not hold a login for ever
        return source;
    }

    private static IllegalArgumentException invalid() {
        return new IllegalArgumentException("DATABASE_URL inválida. O formato é postgresql://usuario:senha@servidor:5432/banco, "
                + "e símbolos na senha precisam vir codificados (@ vira %40)");
    }

    private static String decode(String text) {
        return URLDecoder.decode(text.replace("+", "%2B"), StandardCharsets.UTF_8);
    }
}
