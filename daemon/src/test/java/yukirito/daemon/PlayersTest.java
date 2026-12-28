package yukirito.daemon;

import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

class PlayersTest {

    @Test
    void readsWhoIsOn() throws IOException {
        String text = "splitnum\0\u0080\0" + "hostname\0Um servidor\0numplayers\0" + "2\0maxplayers\0" + "20\0\0" + "\u0001player_\0\0" + "Notch\0jeb_\0\0";
        Query.Answer answer = Query.read(text.getBytes(StandardCharsets.ISO_8859_1));
        assertEquals(2, answer.count());
        assertEquals(20, answer.most());
        assertEquals(List.of("Notch", "jeb_"), answer.names());
        assertThrows(IOException.class, () -> Query.read(new byte[]{1, 2, 3}), "cut in the middle");
    }

    @Test
    void aNameNeverBecomesAnotherCommand() {
        assertEquals("ban Notch xingou no chat", Players.command("ban", " Notch ", "xingou\nno  chat"));
        assertEquals("kick .Bedrock", Players.command("kick", ".Bedrock", " "));
        assertEquals("whitelist add jeb_", Players.command("allow", "jeb_", "sem motivo aqui"));
        for (String name : new String[]{"", "a b", "a\nstop", "@a", "nome_com_letras_demais", "é"}) assertThrows(IllegalArgumentException.class, () -> Players.command("op", name, ""), name);
    }
}
