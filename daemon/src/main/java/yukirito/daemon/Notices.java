package yukirito.daemon;

import com.google.gson.Gson;
import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParseException;
import com.google.gson.JsonParser;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.time.Duration;
import java.time.Instant;
import java.util.EnumSet;
import java.util.HashMap;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.Semaphore;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Tells a channel of Discord what somebody would only find out by opening the panel. Whoever has the address of the webhook can write there, so it never leaves this daemon. */
final class Notices {

    enum Kind {
        /** A server ended by itself and stays off. */
        CRASH(0xF04747),
        BACKUP(0xF04747),
        /** The disk is almost full. */
        DISK(0xF5B83D),
        /** A repository has a newer version. */
        VERSION(0x5B9DFF);

        private final int color;

        Kind(int color) {
            this.color = color;
        }
    }

    /** In data/notices.json. */
    private static final class Kept {
        /** What comes after the address of Discord, as id/token. Null while there is none. */
        String webhook;
        /** What it is called there. */
        String name = "";
        Set<Kind> kinds = EnumSet.allOf(Kind.class);
        /** If it was already told that the disk is filling, so that it isn't told again until there is room. */
        boolean full;
        /** The last version told, by the repository. */
        Map<String, String> told = new HashMap<>();
    }

    private static final Pattern WEBHOOK = Pattern.compile("https://(?:(?:ptb|canary)\\.)?discord(?:app)?\\.com/api/(?:v\\d{1,2}/)?webhooks/(\\d{15,21}/[\\w-]{20,120})/?");
    /** With less than this of the disk free it is told, and with more than this it can be told again. */
    private static final double TIGHT = .1, ROOMY = .15;
    /** How long to wait before each new try, in milliseconds. */
    private static final long[] PAUSES = {10_000, 60_000, 300_000};
    private static final long LONGEST_PAUSE = 600_000;
    private static final int LONGEST_TITLE = 250, LONGEST_TEXT = 1500, MOST_WAITING = 30;
    private static final Gson GSON = new Gson();

    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).followRedirects(HttpClient.Redirect.NEVER).build();
    private final String discord;
    private final Path file;
    private final Semaphore waiting = new Semaphore(MOST_WAITING);
    /** One at a time, in the order they came. */
    private final Object sending = new Object();
    private Kept kept = new Kept();
    /** Why the last one didn't arrive. */
    private volatile String error = "";

    Notices(Path data) throws IOException {
        this(data, "https://discord.com/api/webhooks/");
    }

    /** @param discord another one only in the tests */
    Notices(Path data, String discord) throws IOException {
        this.discord = discord;
        file = data.resolve("notices.json");
        if (!Files.exists(file)) return;
        try {
            Kept read = GSON.fromJson(Files.readString(file), Kept.class);
            if (read != null) kept = read;
        } catch (JsonParseException e) {
            System.err.println("O arquivo notices.json foi deixado de lado: conecte o Discord de novo.");
        }
    }

    private void save() throws IOException {
        Path fresh = file.resolveSibling("notices.novo");
        Files.writeString(fresh, GSON.toJson(kept));
        Identity.permit(fresh, "rw-------");
        Files.move(fresh, file, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
    }

    // ---- what the panel asks

    /** The address is never in it. */
    synchronized JsonObject status() {
        JsonObject answer = new JsonObject();
        answer.addProperty("connected", kept.webhook != null);
        if (kept.webhook == null) return answer;
        answer.addProperty("name", kept.name);
        JsonArray kinds = new JsonArray();
        kept.kinds.forEach(kind -> kinds.add(kind.name()));
        answer.add("kinds", kinds);
        if (!error.isEmpty()) answer.addProperty("error", error);
        return answer;
    }

    /** Asks Discord if it exists before keeping it. */
    JsonObject connect(String address) throws IOException {
        Matcher right = WEBHOOK.matcher(address.strip());
        if (!right.matches()) throw new IllegalArgumentException("Esse não é o endereço de um webhook do Discord. Ele começa com https://discord.com/api/webhooks/.");
        HttpResponse<String> response = ask(HttpRequest.newBuilder(URI.create(discord + right.group(1))));
        if (response.statusCode() / 100 == 4 && response.statusCode() != 429) throw new IllegalArgumentException("O Discord não conhece esse webhook. Copie o endereço de novo.");
        if (response.statusCode() != 200) throw new IOException("o Discord respondeu com o erro " + response.statusCode());
        String name;
        try {
            JsonElement given = JsonParser.parseString(response.body()).getAsJsonObject().get("name");
            name = given == null || given.isJsonNull() ? "" : given.getAsString();
        } catch (JsonParseException | IllegalStateException e) {
            throw new IOException("o Discord respondeu algo que não se entende");
        }
        synchronized (this) {
            kept.webhook = right.group(1);
            kept.name = name;
            save();
        }
        error = "";
        return status();
    }

    synchronized JsonObject choose(JsonArray given) throws IOException {
        Set<Kind> kinds = EnumSet.noneOf(Kind.class);
        given.forEach(one -> kinds.add(Kind.valueOf(one.getAsString())));
        kept.kinds = kinds;
        save();
        return status();
    }

    synchronized JsonObject forget() throws IOException {
        kept.webhook = null;
        kept.name = "";
        save();
        error = "";
        return status();
    }

    /** Sends one now, and waits for it. */
    JsonObject test() throws IOException {
        String webhook;
        synchronized (this) {
            webhook = kept.webhook;
        }
        if (webhook == null) throw new IllegalArgumentException("O Discord não está conectado.");
        send(webhook, message(0x43B581, "Os avisos do Yukirito chegam aqui", "Foi só um teste.", Instant.now()));
        error = "";
        return status();
    }

    // ---- what happens

    void crashed(String server, String why) {
        tell(Kind.CRASH, server + " caiu e não voltou", why);
    }

    void backupFailed(String server, String why) {
        tell(Kind.BACKUP, "O backup de " + server + " falhou", why);
    }

    /** @param free in megabytes, as the whole */
    void disk(long free, long whole) {
        boolean first;
        synchronized (this) {
            boolean full = free < whole * (kept.full ? ROOMY : TIGHT);
            if (whole <= 0 || full == kept.full || full && !wants(Kind.DISK)) return;
            first = kept.full = full;
            keep();
        }
        if (first) tell(Kind.DISK, "O disco da máquina está enchendo", "Restam " + (free >= 1024 ? Math.round(free / 102.4) / 10.0 + " GB" : free + " MB").replace('.', ',') + " livres, " + Math.round(free * 100.0 / whole) + "% do disco. Cheio, os mundos não salvam.");
    }

    /** Each one is told only once. */
    void version(String project, String name, String version, String label) {
        synchronized (this) {
            if (!wants(Kind.VERSION) || version.equals(kept.told.put(project, version))) return;
            keep();
        }
        tell(Kind.VERSION, "Saiu a versão " + label + " de " + name, "Para atualizar, abra Administração, GitHub.");
    }

    private void keep() {
        try {
            save();
        } catch (IOException e) {
            System.err.println("O que já foi avisado não foi salvo: " + e.getMessage());
        }
    }

    private synchronized boolean wants(Kind kind) {
        return kept.webhook != null && kept.kinds.contains(kind);
    }

    /** Never waits, nor fails: whoever calls it has something else to do. */
    private void tell(Kind kind, String title, String text) {
        if (!wants(kind) || !waiting.tryAcquire()) return;
        String message = message(kind.color, title, text, Instant.now());
        Thread.startVirtualThread(() -> {
            try {
                synchronized (sending) {
                    deliver(message);
                }
            } finally {
                waiting.release();
            }
        });
    }

    private void deliver(String message) {
        for (int i = 0; ; i++) {
            String webhook;
            synchronized (this) {
                webhook = kept.webhook;
            }
            if (webhook == null) return;
            try {
                send(webhook, message);
                error = "";
                return;
            } catch (IOException e) {
                error = "O último aviso não chegou: " + e.getMessage() + ".";
                if (i == PAUSES.length || e instanceof Refused) return;
                try {
                    Thread.sleep(e instanceof Late late ? Math.max(PAUSES[i], late.pause) : PAUSES[i]);
                } catch (InterruptedException stopped) {
                    return;
                }
            }
        }
    }

    /** Trying again would be the same. */
    private static final class Refused extends IOException {
        Refused(String why) {
            super(why);
        }
    }

    /** There were too many. */
    private static final class Late extends IOException {
        private final long pause;

        Late(long pause) {
            super("o Discord pediu para esperar");
            this.pause = pause;
        }
    }

    private void send(String webhook, String message) throws IOException {
        HttpResponse<String> response = ask(HttpRequest.newBuilder(URI.create(discord + webhook)).header("Content-Type", "application/json").POST(HttpRequest.BodyPublishers.ofString(message)));
        int status = response.statusCode();
        if (status / 100 == 2) return;
        if (status == 401 || status == 404) throw new Refused("o webhook foi apagado no Discord");
        if (status == 429) throw new Late(Math.clamp(response.headers().firstValue("Retry-After").filter(text -> text.matches("\\d{1,6}")).map(Long::parseLong).orElse(1L) * 1000, 1000, LONGEST_PAUSE));
        String why = "o Discord respondeu com o erro " + status;
        throw status / 100 == 4 ? new Refused(why) : new IOException(why);
    }

    /** What goes wrong never has the address in it. */
    private HttpResponse<String> ask(HttpRequest.Builder request) throws IOException {
        try {
            return http.send(request.timeout(Duration.ofSeconds(20)).header("User-Agent", "yukirito/1.0").build(), HttpResponse.BodyHandlers.ofString());
        } catch (IOException e) {
            throw new IOException("o Discord não respondeu");
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IOException("parou no meio");
        }
    }

    /** It never calls anybody, whatever the name of a server is. */
    private static String message(int color, String title, String text, Instant at) {
        JsonObject embed = new JsonObject(), message = new JsonObject(), mentions = new JsonObject();
        embed.addProperty("title", plain(title, LONGEST_TITLE));
        embed.addProperty("description", plain(text, LONGEST_TEXT));
        embed.addProperty("color", color);
        embed.addProperty("timestamp", at.toString());
        JsonArray embeds = new JsonArray();
        embeds.add(embed);
        mentions.add("parse", new JsonArray());
        message.addProperty("username", "Yukirito");
        message.add("embeds", embeds);
        message.add("allowed_mentions", mentions);
        return message.toString();
    }

    /** What means something in a message of Discord is only text here. */
    private static String plain(String text, int longest) {
        return (text.length() > longest ? text.substring(0, longest) + "…" : text).replaceAll("([\\\\*_~`|<>\\[\\]#])", "\\\\$1");
    }
}
