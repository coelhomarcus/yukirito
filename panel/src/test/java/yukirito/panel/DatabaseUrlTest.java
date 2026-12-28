package yukirito.panel;

import org.junit.jupiter.api.Test;
import org.postgresql.ds.PGSimpleDataSource;

import static org.junit.jupiter.api.Assertions.*;

class DatabaseUrlTest {

    @Test
    void theUrlOfAnyHostWorks() {
        PGSimpleDataSource source = DatabaseUrl.parse("postgres://yuki:a%40b+c%3A1@db.exemplo.com/jogo?sslmode=require");
        assertArrayEquals(new String[]{"db.exemplo.com"}, source.getServerNames());
        assertArrayEquals(new int[]{5432}, source.getPortNumbers());
        assertEquals("jogo", source.getDatabaseName());
        assertEquals("yuki", source.getUser());
        assertEquals("a@b+c:1", source.getPassword());
        assertEquals("require", source.getSslMode());
        assertEquals(6543, DatabaseUrl.parse("postgresql://yuki:x@banco:6543/jogo").getPortNumbers()[0]);
    }

    @Test
    void anErrorNeverShowsThePassword() {
        for (String url : new String[]{"postgresql://yuki:segredo^1@host/jogo", "mysql://yuki:segredo@host/jogo", "postgresql://yuki:segredo@host", ""}) {
            assertFalse(assertThrows(IllegalArgumentException.class, () -> DatabaseUrl.parse(url)).getMessage().contains("segredo"));
        }
    }
}
