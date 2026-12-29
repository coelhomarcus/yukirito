package yukirito.daemon;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParseException;
import com.google.gson.JsonParser;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Duration;
import java.util.HexFormat;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Consumer;
import java.util.zip.ZipFile;

/** Fetches lists and programs, only by HTTPS and only from who makes them. */
class Downloads {

    /** @param algorithm null if whoever makes it does not tell a sum: then only its size and that it opens are checked @param size 0 if it is not known */
    record File(String url, String algorithm, String sum, long size) {
    }

    /** It is not there, which is different from not answering. */
    static final class Missing extends IOException {
        Missing(String url) {
            super("não existe: " + url);
        }
    }

    /** @param length 0 if they do not tell it @param next where the address leads instead of having the file, only from `once` */
    record Answer(InputStream body, long length, String next) {
        Answer(InputStream body, long length) {
            this(body, length, null);
        }
    }

    /** How much already came. */
    interface Watcher {
        /** @param total 0 if it is not known */
        void at(long done, long total);
    }

    private record Kept(JsonElement json, long at) {
    }

    private static final long FRESH = 30 * 60_000, LARGEST = 1L << 30;
    private static final int LARGEST_LIST = 32 << 20;

    private final HttpClient http = client(HttpClient.Redirect.NORMAL), still = client(HttpClient.Redirect.NEVER);
    private final Map<String, Kept> kept = new ConcurrentHashMap<>();
    private final String agent;

    /** @param contact where whoever offers the files finds who asks: they require it. Empty for none */
    Downloads(String contact) {
        agent = "yukirito/1.0" + (contact.isBlank() ? "" : " (" + contact.strip() + ")");
    }

    /** A list, asked again only every half an hour. If they do not answer, the one from before still counts. */
    JsonElement json(String url) throws IOException {
        Kept known = kept.get(url);
        if (known != null && System.currentTimeMillis() - known.at < FRESH) return known.json;
        try {
            JsonElement json = JsonParser.parseString(text(url));
            kept.put(url, new Kept(json, System.currentTimeMillis()));
            return json;
        } catch (JsonParseException e) {
            if (known != null) return known.json;
            throw new IOException(URI.create(url).getHost() + " respondeu algo que não se entende");
        } catch (Missing e) {
            throw e;
        } catch (IOException e) {
            if (known != null) return known.json;
            throw e;
        }
    }

    /** An answer that changes, and is never kept. @param body null to only read */
    JsonElement now(String url, JsonObject body) throws IOException {
        try (InputStream input = open(http, url, Duration.ofSeconds(20), body).body()) {
            byte[] bytes = input.readNBytes(LARGEST_LIST + 1);
            if (bytes.length > LARGEST_LIST) throw new IOException("a resposta de " + URI.create(url).getHost() + " é grande demais");
            return JsonParser.parseString(new String(bytes, StandardCharsets.UTF_8));
        }
    }

    String text(String url) throws IOException {
        try (InputStream body = open(url, Duration.ofSeconds(30)).body()) {
            byte[] bytes = body.readNBytes(LARGEST_LIST + 1);
            if (bytes.length > LARGEST_LIST) throw new IOException("a resposta de " + URI.create(url).getHost() + " é grande demais");
            return new String(bytes, StandardCharsets.UTF_8);
        }
    }

    /** Writes a program to a file, which is only left there if it is right. */
    void fetch(File file, Path target, Consumer<String> say, Watcher watcher) throws IOException {
        boolean whole = false;
        try {
            Answer answer = open(file.url, Duration.ofMinutes(2));
            long size = file.size > 0 ? file.size : answer.length, total = 0;
            say.accept("Baixando de " + URI.create(file.url).getHost() + (size > 0 ? ", " + Math.max(1, size >> 20) + " MB" : "") + "...");
            watcher.at(0, size);
            MessageDigest digest = MessageDigest.getInstance(file.algorithm == null ? "SHA-256" : file.algorithm);
            byte[] buffer = new byte[1 << 16];
            try (InputStream body = answer.body; OutputStream output = Files.newOutputStream(target)) {
                for (int count; (count = body.read(buffer)) > 0; ) {
                    total += count;
                    if (Thread.currentThread().isInterrupted()) throw new IOException("parou no meio");
                    if (total > LARGEST) throw new IOException("o arquivo é grande demais");
                    digest.update(buffer, 0, count);
                    output.write(buffer, 0, count);
                    watcher.at(total, size);
                }
            }
            if (size > 0 && total != size) throw new IOException("o arquivo veio pela metade");
            if (file.algorithm != null && !HexFormat.of().formatHex(digest.digest()).equalsIgnoreCase(file.sum)) {
                throw new IOException("o arquivo não é o que quem o faz publicou: a soma " + file.algorithm + " é outra");
            }
            if (!"SHA-512".equals(file.algorithm) || URI.create(file.url).getPath().toLowerCase().endsWith(".jar")) check(target, file.algorithm == null); //a modpack also has files that aren't a .jar
            whole = true;
            say.accept(file.algorithm == null ? "Baixado. Quem faz não publica uma soma para conferir." : "Baixado, com a soma " + file.algorithm + " conferida.");
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        } finally {
            if (!whole) Files.deleteIfExists(target);
        }
    }

    /** That it is a .jar, and not a page that says that something failed. @param strict if nobody told its sum */
    static void check(Path jar, boolean strict) throws IOException {
        try (ZipFile zip = new ZipFile(jar.toFile())) {
            if (strict && zip.getEntry("META-INF/MANIFEST.MF") == null) throw new IOException("o arquivo não é um programa em Java");
        } catch (java.util.zip.ZipException e) {
            throw new IOException("o arquivo veio estragado");
        }
    }

    Answer open(String url, Duration patience) throws IOException {
        return open(http, url, patience, null);
    }

    /** Doesn't go where the address leads, only says it: who asks looks at it first. */
    Answer once(String url, Duration patience) throws IOException {
        return open(still, url, patience, null);
    }

    private static HttpClient client(HttpClient.Redirect leads) {
        return HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).followRedirects(leads).build();
    }

    private Answer open(HttpClient client, String url, Duration patience, JsonObject body) throws IOException {
        URI address = URI.create(url);
        if (!"https".equals(address.getScheme())) throw new IOException("só se baixa por HTTPS: " + url);
        try {
            HttpRequest.Builder request = HttpRequest.newBuilder(address).timeout(patience).header("User-Agent", agent);
            if (body != null) request.header("Content-Type", "application/json").POST(HttpRequest.BodyPublishers.ofString(body.toString()));
            HttpResponse<InputStream> response = client.send(request.build(), HttpResponse.BodyHandlers.ofInputStream());
            if (response.statusCode() == 200) return new Answer(response.body(), response.headers().firstValueAsLong("Content-Length").orElse(0));
            response.body().close();
            String next = response.headers().firstValue("Location").orElse(null);
            if (client == still && response.statusCode() / 100 == 3 && next != null) return new Answer(InputStream.nullInputStream(), 0, address.resolve(next).toString());
            if (response.statusCode() == 404) throw new Missing(url);
            throw new IOException(address.getHost() + " respondeu com o erro " + response.statusCode());
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IOException("parou no meio");
        } catch (Missing e) {
            throw e;
        } catch (IOException e) {
            if (e.getMessage() != null && e.getMessage().startsWith(address.getHost())) throw e;
            throw new IOException(address.getHost() + " não respondeu", e);
        }
    }
}
