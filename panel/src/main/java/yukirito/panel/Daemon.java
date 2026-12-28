package yukirito.panel;

import com.google.gson.JsonObject;
import com.google.gson.JsonParseException;
import com.google.gson.JsonParser;

import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;

/** Talks to the daemon, which has the servers, may be on another container and may be off. */
final class Daemon {

    /** When nobody answers. */
    static final String SILENT = "O daemon não responde. Os servidores podem estar no ar mesmo assim: veja se o serviço dele está ligado.";

    private final HttpClient http = HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1).connectTimeout(Duration.ofSeconds(3)).build();
    private final String url, token;

    Daemon(String url, String token) {
        this.url = url;
        this.token = token;
    }

    JsonObject ask(String path, JsonObject body) {
        return ask(path, body, 30);
    }

    JsonObject ask(String path, JsonObject body, int seconds) {
        HttpResponse<String> response;
        try {
            response = http.send(request(path, seconds).POST(HttpRequest.BodyPublishers.ofString(body.toString())).build(), HttpResponse.BodyHandlers.ofString());
        } catch (IOException e) {
            throw new Refusal(503, SILENT);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new Refusal(503, "O painel está desligando.");
        }
        return read(response.statusCode(), response.body());
    }

    /** Passes a file, or a piece of one, on to the daemon, without keeping it here. @param size how large it is, from the header of the request */
    JsonObject send(String query, InputStream content, long size) {
        HttpResponse<String> response;
        try {
            HttpRequest.BodyPublisher body = size == 0 ? HttpRequest.BodyPublishers.noBody() : HttpRequest.BodyPublishers.fromPublisher(HttpRequest.BodyPublishers.ofInputStream(() -> content), size);
            response = http.send(request("/upload?" + query, 600).POST(body).build(), HttpResponse.BodyHandlers.ofString());
        } catch (IOException e) {
            throw new Refusal(503, "O envio parou no meio. Tente de novo.");
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new Refusal(503, "O painel está desligando.");
        }
        return read(response.statusCode(), response.body());
    }

    /** A file of a server. Whoever asks reads and closes it. */
    HttpResponse<InputStream> open(String query) throws IOException {
        HttpResponse<InputStream> response;
        try {
            response = http.send(request("/download?" + query, 30).GET().build(), HttpResponse.BodyHandlers.ofInputStream());
        } catch (IOException e) {
            throw new Refusal(503, SILENT);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new Refusal(503, "O painel está desligando.");
        }
        if (response.statusCode() == 200) return response;
        try (InputStream body = response.body()) {
            read(response.statusCode(), new String(body.readNBytes(10_000), StandardCharsets.UTF_8));
        }
        throw new Refusal(502, "O daemon não mandou o arquivo.");
    }

    private HttpRequest.Builder request(String path, int seconds) {
        return HttpRequest.newBuilder(URI.create(url + path)).timeout(Duration.ofSeconds(seconds)).header("Authorization", "Bearer " + token);
    }

    private static JsonObject read(int status, String body) {
        if (status == 403) throw new Refusal(502, "O daemon recusou o painel: o DAEMON_TOKEN dos dois precisa ser o mesmo.");
        try {
            JsonObject answer = JsonParser.parseString(body).getAsJsonObject();
            if (status != 200) throw new Refusal(status == 400 ? 400 : 502, answer.get("error").getAsString());
            return answer;
        } catch (JsonParseException | IllegalStateException | NullPointerException e) {
            throw new Refusal(502, "O daemon respondeu algo que o painel não entende. As versões dos dois são as mesmas?");
        }
    }
}
