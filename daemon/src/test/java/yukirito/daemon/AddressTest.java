package yukirito.daemon;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;

class AddressTest {

    @Test
    void itReadsTheAnswerOfEachSource() {
        assertEquals("203.0.113.7", Address.read("fl=1\nh=1.1.1.1\nip=203.0.113.7\nts=1.2\n"));
        assertEquals("203.0.113.7", Address.read("203.0.113.7\n"));
        assertNull(Address.read("ip=2001:db8::1\n"));
        assertNull(Address.read("ip=999.0.113.7\n"));
        assertNull(Address.read("<html>203.0.113.7</html>"));
    }

    @Test
    void oneThatWasChosenIsWhatShows() {
        assertEquals("jogar.example.com", new Address("jogar.example.com").get());
        assertNull(new Address("").get());
        for (String wrong : new String[]{"https://example.com", "example.com:25565", "a b", "-x"}) assertThrows(IllegalArgumentException.class, () -> new Address(wrong), wrong);
    }
}
