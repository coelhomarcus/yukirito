package yukirito.daemon;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParseException;
import com.google.gson.JsonParser;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;

/** What a mod says it is, and which others it doesn't start without in a server. What isn't written is taken as nothing. */
record Needs(Set<String> own, Set<String> others) {

    private static final Needs NOTHING = new Needs(Set.of(), Set.of());
    private static final Pattern PART = Pattern.compile("^\\s*\\[+\\s*\"?([\\w-]+)"), VALUE = Pattern.compile("^\\s*(\\w+)\\s*=\\s*[\"']?([^\"'#\\s]*)");
    private static final int LARGEST = 1 << 18;

    /** @param jar already here, and not in the folder of a server */
    static Needs of(Path jar) {
        try (ZipFile zip = new ZipFile(jar.toFile())) {
            for (String name : new String[]{"META-INF/neoforge.mods.toml", "META-INF/mods.toml"}) {
                String text = text(zip, name);
                if (text != null) return toml(text);
            }
            String text = text(zip, "fabric.mod.json");
            return text == null ? NOTHING : json(text);
        } catch (IOException | IllegalArgumentException e) { //it isn't a .jar that anyone could open, or a name in it isn't text
            return NOTHING;
        }
    }

    private static String text(ZipFile zip, String name) throws IOException {
        ZipEntry entry = zip.getEntry(name);
        if (entry == null) return null;
        try (InputStream input = zip.getInputStream(entry)) {
            return new String(input.readNBytes(LARGEST), StandardCharsets.UTF_8);
        }
    }

    /** Of Forge and NeoForge: a part for each mod, and one for each thing it needs. */
    static Needs toml(String text) {
        Set<String> own = new HashSet<>(), others = new HashSet<>();
        Map<String, String> values = new HashMap<>();
        String part = "";
        for (String line : (text + "\n[end]").split("\\R")) {
            Matcher start = PART.matcher(line), value = VALUE.matcher(line);
            if (start.find()) {
                String id = values.get("modId");
                if (id != null && part.equals("mods")) own.add(id);
                if (id != null && part.equals("dependencies") && values.getOrDefault("mandatory", "true").equals("true") && values.getOrDefault("type", "required").equalsIgnoreCase("required")
                        && !values.getOrDefault("side", "BOTH").equalsIgnoreCase("CLIENT")) others.add(id);
                values.clear();
                part = start.group(1);
            } else if (value.find()) {
                values.putIfAbsent(value.group(1), value.group(2));
            }
        }
        return new Needs(own, others);
    }

    /** Of Fabric, which in a server doesn't even load one that is only of who plays. */
    static Needs json(String text) {
        try {
            JsonObject json = JsonParser.parseString(text).getAsJsonObject();
            Set<String> own = new HashSet<>();
            if (json.has("id")) own.add(json.get("id").getAsString());
            if (json.has("provides")) for (JsonElement each : json.getAsJsonArray("provides")) own.add(each.getAsString());
            boolean client = json.has("environment") && json.get("environment").isJsonPrimitive() && json.get("environment").getAsString().equals("client");
            return new Needs(own, client || !json.has("depends") ? Set.of() : json.getAsJsonObject("depends").keySet());
        } catch (JsonParseException | IllegalStateException | ClassCastException | UnsupportedOperationException e) {
            return NOTHING;
        }
    }
}
