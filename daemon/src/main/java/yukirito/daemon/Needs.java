package yukirito.daemon;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParseException;
import com.google.gson.JsonParser;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;
import java.util.zip.ZipInputStream;

/** What a mod says it is, what comes inside of it, and which others it doesn't start without in a server. What isn't written is taken as nothing. */
record Needs(Set<String> own, Set<String> bundled, Set<String> others) {

    static final Needs NOTHING = new Needs(Set.of(), Set.of(), Set.of());
    /** Of the game and of the programs, which aren't files of the folder. */
    private static final Set<String> GIVEN = Set.of("minecraft", "java", "fabricloader", "fabric-loader", "mixinextras", "forge", "neoforge", "fml", "javafml");
    private static final String FABRIC = "fabric.mod.json", FORGE = "META-INF/mods.toml", NEOFORGE = "META-INF/neoforge.mods.toml";
    private static final Pattern PART = Pattern.compile("^\\s*\\[+\\s*\"?([\\w-]+)"), VALUE = Pattern.compile("^\\s*(\\w+)\\s*=\\s*[\"']?([^\"'#\\s]*)"), ID = Pattern.compile("[A-Za-z0-9_.-]{1,80}");
    private static final int LARGEST = 1 << 18, DEEPEST = 4;
    /** What comes out of the ones inside, in bytes: more than this isn't read to the end. */
    private static final long MOST = 1L << 29;

    /** @param jar already in a folder of the daemon @param software the program that will read it, since one .jar can be made for several */
    static Needs of(Path jar, String software) {
        try (ZipFile zip = new ZipFile(jar.toFile())) {
            Needs needs = NOTHING;
            for (String name : files(software)) {
                ZipEntry entry = zip.getEntry(name);
                if (entry == null) continue;
                try (InputStream input = zip.getInputStream(entry)) {
                    needs = read(name, input);
                }
                break;
            }
            if (needs == NOTHING && !software.equals("fabric") && zip.getEntry(FABRIC) != null) { //there are mods that make these work in the other programs
                try (InputStream input = zip.getInputStream(zip.getEntry(FABRIC))) {
                    needs = new Needs(read(FABRIC, input).own, Set.of(), Set.of());
                }
            }
            Set<String> bundled = new HashSet<>(), others = new HashSet<>(needs.others);
            long[] read = {0};
            for (ZipEntry entry : Collections.list(zip.entries())) {
                if (!entry.getName().startsWith("META-INF/") || !entry.getName().endsWith(".jar")) continue;
                try (InputStream input = zip.getInputStream(entry)) {
                    inside(new ZipInputStream(input), software, bundled, others, read, 1);
                }
            }
            return new Needs(needs.own, bundled, others);
        } catch (IOException | IllegalArgumentException e) { //it isn't a .jar that anyone could open, or a name in it isn't text
            return NOTHING;
        }
    }

    private static List<String> files(String software) {
        return switch (software) {
            case "fabric" -> List.of(FABRIC);
            case "forge" -> List.of(FORGE);
            case "neoforge" -> List.of(NEOFORGE, FORGE);
            default -> List.of();
        };
    }

    /** Fabric leaves out one inside of another that can't start, and Forge and NeoForge stop because of it. */
    private static void inside(ZipInputStream zip, String software, Set<String> bundled, Set<String> others, long[] read, int depth) throws IOException {
        byte[] buffer = new byte[1 << 16];
        for (ZipEntry entry; (entry = zip.getNextEntry()) != null; ) {
            if (files(software).contains(entry.getName())) {
                Needs needs = read(entry.getName(), zip);
                bundled.addAll(needs.own);
                if (!software.equals("fabric")) others.addAll(needs.others);
            } else if (entry.getName().endsWith(".jar") && depth < DEEPEST) inside(new ZipInputStream(zip), software, bundled, others, read, depth + 1);
            for (int count; (count = zip.read(buffer)) > 0; ) if ((read[0] += count) > MOST) throw new IOException("grande demais");
        }
    }

    private static Needs read(String name, InputStream input) throws IOException {
        String text = new String(input.readNBytes(LARGEST), StandardCharsets.UTF_8);
        return name.equals(FABRIC) ? json(text) : toml(text);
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
                if (id != null && ID.matcher(id).matches()) {
                    if (part.equals("mods")) own.add(id);
                    if (part.equals("dependencies") && values.getOrDefault("mandatory", "true").equals("true") && values.getOrDefault("type", "required").equalsIgnoreCase("required")
                            && !values.getOrDefault("side", "BOTH").equalsIgnoreCase("CLIENT")) others.add(id);
                }
                values.clear();
                part = start.group(1);
            } else if (value.find()) {
                values.putIfAbsent(value.group(1), value.group(2));
            }
        }
        return new Needs(own, Set.of(), others);
    }

    /** Of Fabric, which in a server doesn't even load one that is only of who plays. */
    static Needs json(String text) {
        try {
            JsonObject json = JsonParser.parseString(text).getAsJsonObject();
            if (json.has("environment") && json.get("environment").isJsonPrimitive() && json.get("environment").getAsString().equals("client")) return new Needs(Set.of(), Set.of(), Set.of());
            Set<String> own = new HashSet<>(), others = new HashSet<>();
            if (json.has("id")) own.add(json.get("id").getAsString());
            if (json.has("provides")) for (JsonElement each : json.getAsJsonArray("provides")) own.add(each.getAsString());
            if (json.has("depends")) for (String id : json.getAsJsonObject("depends").keySet()) if (ID.matcher(id).matches()) others.add(id);
            return new Needs(own, Set.of(), others);
        } catch (JsonParseException | IllegalStateException | ClassCastException | UnsupportedOperationException e) {
            return NOTHING;
        }
    }

    boolean has(String id) {
        return own.contains(id) || bundled.contains(id);
    }

    /** What is asked for and nobody brings, each one with who asks. @param all by the name of the file */
    static Map<String, List<String>> missing(Map<String, Needs> all) {
        Set<String> here = new HashSet<>(GIVEN);
        Collection<Needs> every = all.values();
        for (Needs one : every) {
            here.addAll(one.own);
            here.addAll(one.bundled);
        }
        Map<String, List<String>> missing = new TreeMap<>();
        all.forEach((file, one) -> {
            for (String id : one.others) if (!here.contains(id)) missing.computeIfAbsent(id, key -> new ArrayList<>()).add(file);
        });
        missing.values().forEach(Collections::sort);
        return missing;
    }
}
