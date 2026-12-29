package yukirito.daemon;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParseException;
import com.google.gson.JsonParser;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.URI;
import java.net.UnknownHostException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.HashMap;
import java.util.Map;
import java.util.zip.ZipException;
import java.util.zip.ZipFile;

/** The resource pack that who joins receives. The game downloads it from a link and only knows it is the right one, and that it changed, by its SHA-1. */
final class Textures {

    private static final String LINK = "resource-pack", NEEDED = "require-resource-pack", PROMPT = "resource-pack-prompt";
    /** What the newest versions of the game accept. */
    private static final long LARGEST = 250L << 20;
    private static final int LONGEST_PROMPT = 200, MOST_STEPS = 6;

    private Textures() {
    }

    private static String sumKey(Server server) {
        String version = server.read(one -> one.version);
        return !version.isEmpty() && Versions.ORDER.compare(version, "1.9") < 0 ? "resource-pack-hash" : "resource-pack-sha1";
    }

    /** Without `needed` in the versions where the player always chooses. */
    static JsonObject tell(Server server) throws IOException {
        Map<String, String> now = server.options();
        JsonObject json = new JsonObject();
        json.addProperty("link", now.getOrDefault(LINK, ""));
        json.addProperty("sum", now.getOrDefault(sumKey(server), ""));
        if (!asks(server, now)) return json;
        json.addProperty("needed", now.getOrDefault(NEEDED, "false").equals("true"));
        json.addProperty("prompt", plain(now.getOrDefault(PROMPT, "")));
        return json;
    }

    /** From 1.17 on. Before the first start there is no file to look at, only the version. */
    private static boolean asks(Server server, Map<String, String> now) throws IOException {
        String version = server.read(one -> one.version);
        return now.containsKey(NEEDED) || !server.folder.has(Options.FILE) && !version.isEmpty() && Versions.ORDER.compare(version, "1.17") >= 0;
    }

    /** Downloads it to see that it is one. An empty link takes it away. @param prompt what the player reads when asked */
    static void set(Server server, Downloads downloads, String given, boolean needed, String prompt) throws IOException {
        String link = given.strip(), message = prompt.strip();
        if (message.length() > LONGEST_PROMPT || message.chars().anyMatch(Character::isISOControl)) throw new IllegalArgumentException("O aviso tem no máximo " + LONGEST_PROMPT + " letras, numa linha só.");
        Map<String, String> now = server.options(), values = new HashMap<>();
        values.put(LINK, link);
        values.put(sumKey(server), link.isEmpty() ? "" : sum(server, downloads, link));
        if (asks(server, now)) {
            values.put(NEEDED, String.valueOf(needed && !link.isEmpty()));
            if (!message.equals(plain(now.getOrDefault(PROMPT, "")))) values.put(PROMPT, message.isEmpty() ? "" : written(message));
        }
        server.setOptions(values);
    }

    /** The game reads it as one of its texts, in JSON. */
    private static String written(String message) {
        JsonObject json = new JsonObject();
        json.addProperty("text", message);
        return json.toString();
    }

    /** One with colors, written by hand, stays as it is. */
    private static String plain(String prompt) {
        try {
            JsonElement json = JsonParser.parseString(prompt);
            if (json.isJsonPrimitive()) return json.getAsString();
            if (json.isJsonObject() && json.getAsJsonObject().size() == 1 && json.getAsJsonObject().has("text")) return json.getAsJsonObject().get("text").getAsString();
        } catch (JsonParseException | IllegalStateException | UnsupportedOperationException ignored) {
        }
        return prompt;
    }

    private static String sum(Server server, Downloads downloads, String link) throws IOException {
        Path file = server.folder.temporary();
        try {
            try (InputStream input = content(downloads, link); OutputStream output = Files.newOutputStream(file)) {
                byte[] buffer = new byte[1 << 16];
                long total = 0;
                for (int count; (count = input.read(buffer)) > 0; ) {
                    if ((total += count) > LARGEST) throw new IllegalArgumentException("O pacote passa de " + (LARGEST >> 20) + " MB, e o Minecraft não baixa.");
                    output.write(buffer, 0, count);
                }
            } catch (IOException e) {
                throw new IllegalArgumentException("Não deu para baixar o pacote: " + e.getMessage() + ".");
            }
            open(file);
            return Addons.sum(Files.newInputStream(file));
        } finally {
            Files.deleteIfExists(file);
        }
    }

    /** Each address on the way is checked, since the link of a public site can lead to one of inside. */
    private static InputStream content(Downloads downloads, String link) throws IOException {
        for (int i = 0; i < MOST_STEPS; i++) {
            check(link);
            Downloads.Answer answer = downloads.once(link, Duration.ofSeconds(30));
            if (answer.next() == null) return answer.body();
            link = answer.next();
        }
        throw new IOException("o link leva de um endereço a outro sem parar");
    }

    private static void open(Path file) throws IOException {
        try (ZipFile zip = new ZipFile(file.toFile())) {
            if (zip.getEntry("pack.mcmeta") != null) return;
            throw new IllegalArgumentException(zip.stream().anyMatch(one -> one.getName().endsWith("/pack.mcmeta")) ? "O pack.mcmeta está dentro de uma pasta do .zip. Compacte o que está nela, e não a pasta." : "Este .zip não é um pacote de texturas: falta o pack.mcmeta.");
        } catch (ZipException e) {
            throw new IllegalArgumentException("O link não leva direto a um .zip, e sim a uma página. Use o link de download direto.");
        }
    }

    /** The players download it from their homes, so an address that only this machine or its network reaches is a mistake. */
    private static void check(String link) {
        URI address;
        try {
            address = URI.create(link);
        } catch (IllegalArgumentException e) {
            throw new IllegalArgumentException("Isto não é um link.");
        }
        if (!"https".equals(address.getScheme()) || address.getHost() == null || address.getUserInfo() != null) throw new IllegalArgumentException("O link precisa começar com https://.");
        try {
            for (InetAddress each : InetAddress.getAllByName(address.getHost())) {
                boolean inside = each.isLoopbackAddress() || each.isAnyLocalAddress() || each.isLinkLocalAddress() || each.isSiteLocalAddress() || each.isMulticastAddress() || each.getAddress().length == 16 && (each.getAddress()[0] & 0xfe) == 0xfc;
                if (inside) throw new IllegalArgumentException("Os jogadores não chegam neste endereço: ele só existe dentro da rede da máquina.");
            }
        } catch (UnknownHostException e) {
            throw new IllegalArgumentException("O site " + address.getHost() + " não existe.");
        }
    }
}
