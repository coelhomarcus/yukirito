package yukirito.panel;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

class SecurityTest {

    /** "12345678901234567890", from the examples of RFC 6238. */
    private static final String SECRET = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";

    @Test
    void codesAreTheOnesOfTheStandard() {
        assertEquals("287082", Totp.code(SECRET, 59 / 30));
        assertEquals("081804", Totp.code(SECRET, 1111111109L / 30));
        assertEquals("005924", Totp.code(SECRET, 1234567890L / 30));
        assertEquals("353130", Totp.code(SECRET, 20000000000L / 30));
    }

    @Test
    void aCodeCountsOnceAndNotForLong() {
        long now = 1234567890_000L, step = now / 30_000;
        assertEquals(step, Totp.check(SECRET, "005924", 0, now));
        assertEquals(step, Totp.check(SECRET, "005924", 0, now + 30_000));
        assertEquals(0, Totp.check(SECRET, "005924", 0, now + 60_000));
        assertEquals(0, Totp.check(SECRET, "005924", step, now));
        assertEquals(0, Totp.check(SECRET, "", 0, now));
    }

    @Test
    void passwords() {
        String hash = Passwords.hash("porco rosa na lama");
        assertFalse(hash.contains("porco"));
        assertNotEquals(hash, Passwords.hash("porco rosa na lama"));
        assertTrue(Passwords.matches("porco rosa na lama", hash));
        assertFalse(Passwords.matches("porco rosa na grama", hash));
        assertFalse(Passwords.matches("ninguém tem esta senha", null));
    }

    @Test
    void whoFailsTooOftenWaits() {
        Attempts attempts = new Attempts(3);
        for (int i = 0; i < 3; i++) {
            assertFalse(attempts.isBlocked("a", 1000));
            attempts.fail("a", 1000);
        }
        assertTrue(attempts.isBlocked("a", 2000));
        assertFalse(attempts.isBlocked("b", 2000));
        assertFalse(attempts.isBlocked("a", 1001 + 15 * 60_000));
    }
}
