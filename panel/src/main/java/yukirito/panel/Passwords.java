package yukirito.panel;

import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.PBEKeySpec;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Base64;

/** Keeps passwords, of the panel and of the players, as PBKDF2 with what is needed to check them: iterations:salt:hash. */
final class Passwords {

    private static final int ITERATIONS = 600_000;
    /** Checked when there is no such user, so that the answer takes as long. */
    private static final String NOBODY = hash("ninguém tem esta senha");

    private Passwords() {
    }

    static String hash(String password) {
        byte[] salt = new byte[16];
        new SecureRandom().nextBytes(salt);
        return ITERATIONS + ":" + Base64.getEncoder().encodeToString(salt) + ":" + Base64.getEncoder().encodeToString(derive(password, salt, ITERATIONS));
    }

    /** @param hash null if the user does not exist */
    static boolean matches(String password, String hash) {
        String[] parts = (hash == null ? NOBODY : hash).split(":");
        byte[] given = derive(password, Base64.getDecoder().decode(parts[1]), Integer.parseInt(parts[0]));
        return MessageDigest.isEqual(given, Base64.getDecoder().decode(parts[2])) & hash != null;
    }

    private static byte[] derive(String password, byte[] salt, int iterations) {
        try {
            return SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(new PBEKeySpec(password.toCharArray(), salt, iterations, 256)).getEncoded();
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException(e);
        }
    }
}
