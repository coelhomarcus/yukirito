package yukirito.panel;


import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.sql.SQLException;
import java.util.Base64;
import java.util.HexFormat;

/** Who may come in: the first account, made with a code from the log, and the login with password and authenticator app. */
final class Accounts {

    /** A new session. The token only goes to the browser, the database keeps its hash. */
    record Session(String username, String token) {
    }

    /** Between choosing a password and proving that the app works. */
    record Pending(String username, String password, String secret, long until) {
    }

    static final int SHORTEST = 8, LONGEST = 200;
    private static final String WRONG = "Usuário, senha ou código incorreto.";
    private static final String SLOW = "Muitas tentativas. Espere 15 minutos.";

    private final Store store;
    private final Attempts perAddress = new Attempts(10), perUser = new Attempts(300);
    private String setupCode;
    private Pending pending;

    Accounts(Store store) {
        this.store = store;
    }

    /** While there is no account, the code to make one is on the log: whoever reads the log owns the machine. */
    synchronized boolean needsSetup() throws SQLException {
        if (!store.isEmpty()) {
            setupCode = null;
            pending = null;
            return false;
        }
        if (setupCode == null) {
            setupCode = Totp.newSecret().substring(0, 12).replaceAll("(.{4})(?=.)", "$1-");
            System.out.println("O painel ainda não tem conta. Abra o painel e crie a sua com este código: " + setupCode);
        }
        return true;
    }

    /** First step. Returns what the QR code needs. */
    synchronized Pending setup(String code, String username, String password, String ip) throws SQLException {
        if (!needsSetup()) throw new Refusal(409, "O painel já tem uma conta. Entre com ela.");
        check(perAddress, ip);
        if (!same(setupCode, code.strip().toUpperCase())) {
            perAddress.fail(ip, now());
            throw new Refusal(403, "Código de instalação incorreto. Ele está no log do painel.");
        }
        if (!username.matches("[A-Za-z0-9_.-]{3,20}")) throw new Refusal(400, "O usuário precisa ter de 3 a 20 letras, números, ponto, hífen ou _.");
        checkNew(password, username);
        pending = new Pending(username, Passwords.hash(password), Totp.newSecret(), now() + 15 * 60_000);
        return pending;
    }

    /** Second step: the first code of the app. */
    synchronized Session confirm(String totp, String ip) throws SQLException {
        if (!needsSetup() || pending == null || pending.until < now()) throw new Refusal(409, "A criação da conta expirou. Recarregue a página e comece de novo.");
        check(perAddress, ip);
        long step = Totp.check(pending.secret, digits(totp), 0, now());
        if (step == 0) {
            perAddress.fail(ip, now());
            throw new Refusal(403, "Código incorreto. Confira se o relógio do celular está certo.");
        }
        if (!store.createFirst(pending.username, pending.password, pending.secret, step)) throw new Refusal(409, "O painel já tem uma conta. Entre com ela.");
        Store.Account account = store.account(pending.username);
        pending = null;
        setupCode = null;
        return open(account);
    }

    /** One at a time: checking a password is slow on purpose, and must neither fill the processor nor be tried many times at once. */
    synchronized Session login(String username, String password, String totp, String ip) throws SQLException {
        String user = username.toLowerCase();
        check(perAddress, ip);
        check(perUser, user);
        Store.Account account = store.account(username);
        boolean known = Passwords.matches(shorten(password), account == null ? null : account.password());
        long step = known ? Totp.check(account.secret(), digits(totp), account.totpStep(), now()) : 0;
        if (step == 0 || !store.useCode(account.id(), step)) {
            perAddress.fail(ip, now());
            perUser.fail(user, now());
            throw new Refusal(403, WRONG);
        }
        perAddress.clear(ip);
        perUser.clear(user);
        return open(account);
    }

    /** @return null if there is no such session */
    Store.Account of(String token) throws SQLException {
        return token == null ? null : store.ofSession(hash(token));
    }

    void logout(String token) throws SQLException {
        store.endSession(hash(token));
    }

    /** Everybody else who is in with this account has to come in again. */
    synchronized void changePassword(Store.Account account, String token, String current, String next, String ip) throws SQLException {
        check(perAddress, ip);
        if (!Passwords.matches(shorten(current), account.password())) {
            perAddress.fail(ip, now());
            throw new Refusal(403, "A senha atual está incorreta.");
        }
        checkNew(next, account.username());
        store.setPassword(account.id(), Passwords.hash(next));
        store.endOtherSessions(account.id(), hash(token));
    }

    private Session open(Store.Account account) throws SQLException {
        byte[] bytes = new byte[32];
        new SecureRandom().nextBytes(bytes);
        String token = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        store.addSession(hash(token), account.id());
        return new Session(account.username(), token);
    }

    private static void check(Attempts attempts, String key) {
        if (attempts.isBlocked(key, now())) throw new Refusal(429, SLOW);
    }

    private static void checkNew(String password, String username) {
        if (password.length() < SHORTEST) throw new Refusal(400, "A senha precisa ter pelo menos " + SHORTEST + " caracteres.");
        if (password.length() > LONGEST) throw new Refusal(400, "A senha pode ter no máximo " + LONGEST + " caracteres.");
        if (password.toLowerCase().contains(username.toLowerCase())) throw new Refusal(400, "A senha não pode conter o usuário.");
        if (password.chars().distinct().count() < 5) throw new Refusal(400, "A senha repete demais os mesmos caracteres.");
    }

    /** Nobody makes the server work on a book. */
    private static String shorten(String password) {
        return password.length() > LONGEST ? "" : password;
    }

    private static String digits(String code) {
        return code.replaceAll("\\s", "");
    }

    private static boolean same(String a, String b) {
        return MessageDigest.isEqual(a.getBytes(StandardCharsets.UTF_8), b.getBytes(StandardCharsets.UTF_8));
    }

    private static String hash(String token) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.UTF_8)));
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException(e);
        }
    }

    private static long now() {
        return System.currentTimeMillis();
    }
}
