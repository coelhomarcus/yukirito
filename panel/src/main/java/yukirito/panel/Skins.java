package yukirito.panel;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Base64;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Semaphore;

/** The skin of the Minecraft account with a name. Asks Mojang, so it works with the servers off. */
final class Skins {

    /** What is known of a name. */
    enum Kind {
        /** It has its own, and the code says which. */
        OWN,
        /** The account uses one of the game's. */
        STANDARD,
        /** No account has this name, as in a server that doesn't ask for the original game. */
        NOBODY,
        /** Mojang didn't answer. */
        SILENT
    }

    /** @param code of the picture, in textures.minecraft.net @param slim with thin arms */
    record Skin(Kind kind, String code, boolean slim) {

        private Skin(Kind kind) {
            this(kind, "", false);
        }
    }

    private record Known(Skin skin, long until) {
    }

    private static final long DAY = 24 * 60 * 60_000, AGAIN = 60_000;
    private static final int MOST = 5000;

    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();
    private final Map<String, Known> known = new ConcurrentHashMap<>();
    /** A long whitelist asks for many at once, and Mojang refuses who asks too much. */
    private final Semaphore few = new Semaphore(4);

    /** Looks for a new skin once a day. If Mojang doesn't answer, the last one stays. */
    Skin of(String name) {
        if (!name.matches("[A-Za-z0-9_]{1,16}")) return new Skin(Kind.NOBODY);
        String key = name.toLowerCase(Locale.ROOT);
        Known last = known.get(key);
        if (last != null && System.currentTimeMillis() < last.until) return last.skin;
        few.acquireUninterruptibly();
        try {
            Known meanwhile = known.get(key);
            if (meanwhile != null && meanwhile != last) return meanwhile.skin;
            Known next;
            try {
                next = new Known(ask(name), System.currentTimeMillis() + DAY);
            } catch (IOException | RuntimeException e) {
                next = new Known(last == null ? new Skin(Kind.SILENT) : last.skin, System.currentTimeMillis() + AGAIN);
            }
            if (known.size() >= MOST) known.clear();
            known.put(key, next);
            return next.skin;
        } finally {
            few.release();
        }
    }

    private Skin ask(String name) throws IOException {
        JsonObject account = get("https://api.mojang.com/users/profiles/minecraft/" + name);
        if (account == null) return new Skin(Kind.NOBODY);
        String id = account.get("id").getAsString();
        if (!id.matches("[0-9a-f]{32}")) throw new IOException("a Mojang respondeu outra coisa");
        JsonObject profile = get("https://sessionserver.mojang.com/session/minecraft/profile/" + id);
        return profile == null ? new Skin(Kind.NOBODY) : read(profile);
    }

    /** From what Mojang says of an account. The code goes in an address on the page, so nothing else gets through. */
    static Skin read(JsonObject profile) {
        for (JsonElement element : profile.getAsJsonArray("properties")) {
            JsonObject property = element.getAsJsonObject();
            if (!property.get("name").getAsString().equals("textures")) continue;
            String text = new String(Base64.getDecoder().decode(property.get("value").getAsString()), StandardCharsets.UTF_8);
            JsonObject skin = JsonParser.parseString(text).getAsJsonObject().getAsJsonObject("textures").getAsJsonObject("SKIN");
            if (skin == null) break;
            String url = skin.get("url").getAsString(), code = url.substring(url.lastIndexOf('/') + 1);
            if (code.matches("[0-9a-f]{10,64}")) return new Skin(Kind.OWN, code, skin.has("metadata") && skin.getAsJsonObject("metadata").has("model"));
        }
        return new Skin(Kind.STANDARD);
    }

    private JsonObject get(String url) throws IOException {
        try {
            HttpResponse<String> response = http.send(HttpRequest.newBuilder(URI.create(url)).timeout(Duration.ofSeconds(6)).build(), HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() == 404 || response.statusCode() == 204) return null;
            if (response.statusCode() != 200) throw new IOException("a Mojang respondeu " + response.statusCode());
            return JsonParser.parseString(response.body()).getAsJsonObject();
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IOException(e);
        }
    }
}
