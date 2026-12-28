package yukirito.daemon;

import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Where the players find this machine. The domain of the panel doesn't serve for that: behind something like Cloudflare it only lets pages through, and the game never gets here.
 * From inside a container the machine's own address isn't seen, so it asks who sees it from outside.
 */
final class Address {

    /** By number, so that the answer is always an IPv4, which every version of the game takes. */
    private static final List<String> SOURCES = List.of("https://1.1.1.1/cdn-cgi/trace", "https://checkip.amazonaws.com");
    private static final Pattern FOUND = Pattern.compile("(?m)^(?:ip=)?(\\d{1,3}(?:\\.\\d{1,3}){3})\\s*$");
    private static final Pattern CHOSEN = Pattern.compile("[A-Za-z0-9]([A-Za-z0-9.-]{0,251}[A-Za-z0-9])?");
    private static final Duration AGAIN = Duration.ofMinutes(1), LATER = Duration.ofHours(6);

    private volatile String known;
    private final boolean chosen;

    /** @param chosen the one to show, a domain or an IP. Empty to find it out */
    Address(String chosen) {
        if (!chosen.isEmpty() && !CHOSEN.matcher(chosen).matches()) throw new IllegalArgumentException("ADDRESS inválido: " + chosen + ". Ponha só o domínio ou o IP, sem https:// e sem a porta.");
        this.chosen = !chosen.isEmpty();
        known = this.chosen ? chosen : null;
    }

    /** Null while it isn't known. */
    String get() {
        return known;
    }

    void start() {
        if (chosen) return;
        Thread.ofVirtual().name("address").start(() -> {
            try (HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(8)).build()) {
                while (true) {
                    String found = ask(http);
                    if (found != null) known = found; //with the internet down, the last one stays
                    Thread.sleep(found == null ? AGAIN : LATER);
                }
            } catch (InterruptedException ignored) {
            }
        });
    }

    private static String ask(HttpClient http) throws InterruptedException {
        for (String source : SOURCES) {
            try {
                HttpResponse<InputStream> response = http.send(HttpRequest.newBuilder(URI.create(source)).timeout(Duration.ofSeconds(8)).build(), HttpResponse.BodyHandlers.ofInputStream());
                try (InputStream body = response.body()) {
                    String found = response.statusCode() == 200 ? read(new String(body.readNBytes(4096), StandardCharsets.UTF_8)) : null;
                    if (found != null) return found;
                }
            } catch (IOException ignored) {
            }
        }
        return null;
    }

    /** The address in an answer, null if there is none. */
    static String read(String answer) {
        Matcher found = FOUND.matcher(answer);
        if (!found.find()) return null;
        for (String part : found.group(1).split("\\.")) if (Integer.parseInt(part) > 255) return null;
        return found.group(1);
    }
}
