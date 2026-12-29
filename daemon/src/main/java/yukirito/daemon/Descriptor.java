package yukirito.daemon;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

/** What a plugin or mod calls itself, written inside its .jar: it is also the name of the folder where its settings go. */
final class Descriptor {

    private static final Pattern YAML = Pattern.compile("(?m)^name:\\s*['\"]?([^'\"#\\r\\n]+)"), JSON = Pattern.compile("\"id\"\\s*:\\s*\"([^\"]+)\""), TOML = Pattern.compile("(?m)^\\s*modId\\s*=\\s*['\"]([^'\"]+)");
    /** By the program, because the same .jar can be a plugin and a mod, with a name for each. */
    private static final Map<String, Map<String, Pattern>> FILES = Map.of("paper", Map.of("plugin.yml", YAML, "paper-plugin.yml", YAML), "velocity", Map.of("velocity-plugin.json", JSON), "fabric", Map.of("fabric.mod.json", JSON),
            "forge", Map.of("META-INF/mods.toml", TOML), "neoforge", Map.of("META-INF/neoforge.mods.toml", TOML, "META-INF/mods.toml", TOML));
    private static final int LARGEST = 1 << 18;
    /** Whoever unpacks to more than this isn't read to the end. */
    private static final long MOST = 1L << 29;

    private static final Pattern COMMANDS = Pattern.compile("(?ms)^commands:[ \\t]*\\r?\\n(.*?)(?=^[^\\s#]|\\z)"), COMMAND = Pattern.compile("^([ \\t]+)['\"]?([\\w:.-]{1,60})['\"]?:");
    private static final int MOST_COMMANDS = 300;

    private Descriptor() {
    }

    /** The commands that a plugin says it has, in its plugin.yml. One can have others that it doesn't say. */
    static List<String> commands(InputStream jar) throws IOException {
        ZipInputStream zip = new ZipInputStream(jar);
        byte[] buffer = new byte[1 << 16];
        long read = 0;
        try {
            for (ZipEntry entry; (entry = zip.getNextEntry()) != null; ) {
                if (entry.getName().equals("plugin.yml")) return commands(new String(zip.readNBytes(LARGEST), StandardCharsets.UTF_8));
                for (int count; (count = zip.read(buffer)) > 0; ) if ((read += count) > MOST) return List.of();
            }
        } catch (IllegalArgumentException e) { //a name inside it isn't text
            throw new IOException(e);
        }
        return List.of();
    }

    /** The keys right inside of `commands`. */
    static List<String> commands(String yaml) {
        Matcher block = COMMANDS.matcher(yaml);
        if (!block.find()) return List.of();
        List<String> found = new ArrayList<>();
        String depth = null;
        for (String line : block.group(1).split("\\R")) {
            Matcher matcher = COMMAND.matcher(line);
            if (!matcher.find()) continue;
            if (depth == null) depth = matcher.group(1);
            if (depth.equals(matcher.group(1)) && found.size() < MOST_COMMANDS) found.add(matcher.group(2));
        }
        return found;
    }

    /** Empty if it doesn't say, or if the name couldn't be that of a folder. @param software the program that will read it */
    static String name(InputStream jar, String software) throws IOException {
        Map<String, Pattern> files = FILES.getOrDefault(software, FILES.get("paper"));
        ZipInputStream zip = new ZipInputStream(jar);
        byte[] buffer = new byte[1 << 16];
        long read = 0;
        try {
            for (ZipEntry entry; (entry = zip.getNextEntry()) != null; ) {
                Pattern pattern = files.get(entry.getName());
                if (pattern != null) {
                    Matcher matcher = pattern.matcher(new String(zip.readNBytes(LARGEST), StandardCharsets.UTF_8));
                    return matcher.find() && matcher.group(1).strip().matches("[\\w][\\w .+-]{0,63}") ? matcher.group(1).strip() : "";
                }
                for (int count; (count = zip.read(buffer)) > 0; ) if ((read += count) > MOST) return "";
            }
        } catch (IllegalArgumentException e) { //a name inside it isn't text
            throw new IOException(e);
        }
        return "";
    }
}
