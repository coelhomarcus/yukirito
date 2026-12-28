package yukirito.panel;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.io.ByteArrayOutputStream;
import java.nio.ByteBuffer;
import java.security.GeneralSecurityException;
import java.security.SecureRandom;

/** The 6 digits of authenticator apps, new every 30 seconds (RFC 6238). */
final class Totp {

    private static final String BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

    private Totp() {
    }

    static String newSecret() {
        SecureRandom random = new SecureRandom();
        StringBuilder secret = new StringBuilder();
        for (int i = 0; i < 32; i++) secret.append(BASE32.charAt(random.nextInt(32)));
        return secret.toString();
    }

    static String code(String secret, long step) {
        try {
            Mac mac = Mac.getInstance("HmacSHA1");
            mac.init(new SecretKeySpec(decode(secret), "HmacSHA1"));
            byte[] hash = mac.doFinal(ByteBuffer.allocate(8).putLong(step).array());
            int number = ByteBuffer.wrap(hash, hash[19] & 15, 4).getInt() & 0x7fffffff;
            return "%06d".formatted(number % 1_000_000);
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException(e);
        }
    }

    /**
     * @param last the step of the last code that was accepted, and does not count again
     * @return the step of the code, 0 if it is wrong. Clocks may be half a minute apart
     */
    static long check(String secret, String code, long last, long millis) {
        long now = millis / 30_000;
        for (long step = now - 1; step <= now + 1; step++) if (step > last && code(secret, step).equals(code)) return step;
        return 0;
    }

    /** What the QR code says to the app. */
    static String link(String user, String secret) {
        return "otpauth://totp/Yukirito:" + user + "?secret=" + secret + "&issuer=Yukirito";
    }

    private static byte[] decode(String secret) {
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        int buffer = 0, bits = 0;
        for (char letter : secret.toCharArray()) {
            buffer = buffer << 5 | BASE32.indexOf(letter);
            if ((bits += 5) >= 8) bytes.write(buffer >> (bits -= 8));
        }
        return bytes.toByteArray();
    }
}
