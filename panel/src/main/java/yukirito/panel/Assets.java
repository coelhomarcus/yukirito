package yukirito.panel;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HashMap;
import java.util.HexFormat;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.regex.Pattern;
import java.util.zip.GZIPOutputStream;

/**
 * The files of the page, which Vite makes from panel/web. Each name has a piece of what is in the file, as in
 * /assets/index-K6WC7Prb.js, so a copy kept from an old version is never used with the new ones.
 *
 * @param version changes when any file of the page does, so that an open one knows that it is old
 */
record Assets(Map<String, Asset> files, String version) {

    /** @param small the same with gzip, or null when it is already compressed */
    record Asset(String type, byte[] body, byte[] small) {
    }

    static final String PAGE = "/index.html";
    private static final Map<String, String> TYPES = Map.of("html", "text/html", "js", "text/javascript", "css", "text/css",
            "png", "image/png", "svg", "image/svg+xml", "webp", "image/webp", "woff2", "font/woff2", "ttf", "font/ttf");

    /** What React Router reads in the page: the first part of the address, as in panel/web/src/address.ts. A file open in the editor comes in it too, with any name. */
    private static final Pattern PLACE = Pattern.compile("/|/(?:servidor|modpacks|github|admin|conta)(?:/.*)?");

    /** The name of the file of an address, which is the page itself for any place of the panel. */
    static String nameOf(String path) {
        return PLACE.matcher(path).matches() ? PAGE : path;
    }

    static Assets load() throws IOException {
        byte[] list = read("manifest.json");
        Set<String> names = new TreeSet<>();
        for (JsonElement part : JsonParser.parseString(new String(list, StandardCharsets.UTF_8)).getAsJsonObject().asMap().values()) {
            JsonObject piece = part.getAsJsonObject();
            names.add(piece.get("file").getAsString());
            for (String more : new String[]{"css", "assets"}) {
                if (piece.has(more)) piece.getAsJsonArray(more).forEach(name -> names.add(name.getAsString()));
            }
        }
        Map<String, Asset> files = new HashMap<>();
        for (String name : names) files.put("/" + name, asset(name));
        files.put(PAGE, asset("index.html"));
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            digest.update(list);
            return new Assets(Map.copyOf(files), HexFormat.of().formatHex(digest.digest(files.get(PAGE).body), 0, 6));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    private static Asset asset(String name) throws IOException {
        String type = TYPES.get(name.substring(name.lastIndexOf('.') + 1));
        if (type == null) throw new IllegalStateException("Assets.TYPES não tem o tipo de " + name);
        byte[] body = read(name);
        if (!type.startsWith("text/")) return new Asset(type, body, null);
        ByteArrayOutputStream small = new ByteArrayOutputStream();
        try (GZIPOutputStream gzip = new GZIPOutputStream(small)) {
            gzip.write(body);
        }
        return new Asset(type, body, small.toByteArray());
    }

    private static byte[] read(String name) throws IOException {
        try (InputStream file = Assets.class.getResourceAsStream("/web/" + name)) {
            if (file == null) throw new IllegalStateException("Falta " + name + " da página do painel. Compile panel/web antes: bun install && bun run build");
            return file.readAllBytes();
        }
    }
}
