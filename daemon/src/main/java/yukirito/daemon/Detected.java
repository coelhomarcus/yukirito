package yukirito.daemon;

import com.google.gson.JsonObject;
import com.google.gson.JsonParseException;
import com.google.gson.JsonParser;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.function.Function;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

/**
 * What a server from somewhere else runs, by the files that its program leaves behind. Nothing of it is ever run, and it only suggests: what isn't certain is left empty, for the person to say.
 *
 * @param software the id of a Software, or empty
 * @param build the one its mods were used with, or empty
 * @param like the program that it is instead, when the Software only takes its place, or empty
 * @param memory how much its program could use, in megabytes, or 0
 * @param flags the other options of its Java
 */
record Detected(String software, String version, String build, String like, int memory, String flags) {

    /** The files of the server, inside of a .zip. */
    interface Source {
        /** All of them, by their path in the folder of the server. */
        Set<String> paths();

        /** Null if there is none, or it is larger. */
        byte[] read(String path, int most) throws IOException;

        /** Null if there is none. */
        InputStream open(String path) throws IOException;
    }

    private static final int LARGEST = 1 << 18, MOST_JARS = 6;
    /** What comes out of a .jar, in bytes: more than this isn't read to the end. */
    private static final long MOST = 1L << 29;
    private static final String VERSION = "\\d+(?:\\.\\d+){1,3}", BUILD = "[\\w.+-]{1,60}";
    private static final Pattern NEOFORGE = Pattern.compile("libraries/net/neoforged/neoforge/(" + BUILD + ")/.+"), NEOFORGE_JAR = Pattern.compile("neoforge-(" + BUILD + ")-installer\\.jar"),
            FORGE = Pattern.compile("libraries/net/minecraftforge/forge/(" + VERSION + ")-(" + BUILD + ")/.+"), FORGE_JAR = Pattern.compile("forge-(" + VERSION + ")-([\\d.]+)(?:-.*)?\\.jar"),
            FABRIC = Pattern.compile("libraries/net/fabricmc/fabric-loader/(" + BUILD + ")/.+"), FABRIC_GAME = Pattern.compile("\\.fabric/server/(" + VERSION + ")-server\\.jar"),
            GAME = Pattern.compile("versions/(" + VERSION + ")/[^/]+\\.jar|cache/(?:mojang|patched)_(" + VERSION + ")\\.jar"), QUILT = Pattern.compile("quilt-server-launch\\.jar|\\.quilt/.+|libraries/org/quiltmc/quilt-loader/.+"),
            HISTORY = Pattern.compile("\\(MC: (" + VERSION + ")\\)|^(" + VERSION + ")-");
    /** Programs of others that mix two of them, or change what plugins can do: none of ours takes their place. */
    private static final Map<String, String> OTHERS = Map.of("mohist", "Mohist", "arclight", "Arclight", "magma", "Magma", "catserver", "CatServer", "youer", "Youer", "ketting", "Ketting", "folia", "Folia", "spongevanilla", "Sponge", "spongeforge", "Sponge", "cardboard", "Cardboard");
    private static final Pattern MEMORY = Pattern.compile("(?<!\\S)[\"']?-Xmx(\\d{1,12})([kKmMgGtT]?)"), FLAG = Pattern.compile("-(?:XX:|X(?!m[xs])|D)[^\\s\"'$%]+");
    private static final String GIVEN = "-Dlog4j2.formatMsgNoLookups=true", ARGUMENTS = "user_jvm_args.txt", VARIABLES = "variables.txt";

    /** @param world the version that last saved the world, or null */
    static Detected of(Source source, String world) throws IOException {
        Set<String> paths = source.paths();
        List<String> jars = paths.stream().filter(path -> !path.contains("/") && path.endsWith(".jar")).sorted().toList();
        String variables = text(source, VARIABLES), scripts = scripts(source);
        Map<String, String> pack = lines(variables);
        for (String jar : jars) for (Map.Entry<String, String> other : OTHERS.entrySet()) if (jar.toLowerCase().startsWith(other.getKey())) throw unsupported(other.getValue());
        if (paths.stream().anyMatch(path -> QUILT.matcher(path).matches()) || pack.getOrDefault("MODLOADER", "").equalsIgnoreCase("quilt")) throw unsupported("Quilt");

        List<Detected> found = new ArrayList<>();
        Set<String> neo = all(paths, NEOFORGE, one -> one.group(1)), forge = all(paths, FORGE, one -> one.group(1) + "-" + one.group(2)), loaders = all(paths, FABRIC, one -> one.group(1));
        if (neo.isEmpty()) neo = all(paths, NEOFORGE_JAR, one -> one.group(1));
        if (forge.isEmpty()) forge = all(paths, FORGE_JAR, one -> one.group(1) + "-" + one.group(2));
        String said = pack.getOrDefault("MODLOADER", "").toLowerCase(), game = pack.getOrDefault("MINECRAFT_VERSION", ""), loader = pack.getOrDefault("MODLOADER_VERSION", "");
        if (!game.matches(VERSION) || !loader.matches(BUILD)) said = "";
        if (neo.isEmpty() && said.equals("neoforge")) neo = Set.of(loader);
        if (forge.isEmpty() && said.equals("forge")) forge = Set.of(game + "-" + loader);
        if (!neo.isEmpty()) {
            String build = started(neo, scripts), version = NeoForge.minecraft(build);
            found.add(new Detected("neoforge", version == null ? "" : version, version == null ? "" : build, "", 0, ""));
        }
        if (!forge.isEmpty()) {
            String[] both = started(forge, scripts).split("-", 3); //some have the version of Minecraft again at the end
            found.add(new Detected("forge", both[0], both[1], "", 0, ""));
        }

        JsonObject inside = null;
        java.util.Properties launcher = null;
        for (String jar : jars.subList(0, Math.min(MOST_JARS, jars.size()))) {
            Inside one = inside(source, jar);
            if (inside == null) inside = one.version;
            if (launcher == null) launcher = one.launcher;
        }
        boolean fabric = launcher != null || !loaders.isEmpty() || paths.contains("fabric-server-launch.jar") || said.equals("fabric");
        if (fabric) {
            String version = launcher != null ? launcher.getProperty("game-version", "") : said.equals("fabric") ? game : first(all(paths, FABRIC_GAME, one -> one.group(1)), all(paths, GAME, Detected::either));
            String build = launcher != null ? launcher.getProperty("fabric-loader-version", "") : said.equals("fabric") ? loader : loaders.size() == 1 ? loaders.iterator().next() : "";
            found.add(new Detected("fabric", version.matches(VERSION) ? version : "", build.matches(BUILD) ? build : "", "", 0, ""));
        }

        String history = field(source, "version_history.json", "currentVersion");
        if (history.contains("Folia") || paths.contains("config/folia-global.yml")) throw unsupported("Folia");
        String plugins = history.contains("Purpur") || paths.contains("purpur.yml") ? "purpur" : !history.isEmpty() || paths.contains("config/paper-global.yml") || paths.contains("paper.yml") ? "paper" : paths.contains("spigot.yml") ? "Spigot" : paths.contains("bukkit.yml") ? "CraftBukkit" : "";
        if (!plugins.isEmpty()) {
            Matcher now = HISTORY.matcher(history);
            String version = now.find() ? either(now) : inside != null ? release(inside) : first(all(paths, GAME, Detected::either));
            boolean own = plugins.equals("purpur") || plugins.equals("paper");
            found.add(new Detected(own ? plugins : "paper", version, "", own ? "" : plugins, 0, ""));
        }
        if (found.isEmpty() && inside != null && paths.stream().noneMatch(path -> path.matches("(mods|plugins)/[^/]+\\.jar"))) found.add(new Detected("vanilla", release(inside), "", "", 0, ""));

        //two of them were there, one after the other, and the files don't say which is the one of now
        Detected one = found.size() == 1 ? found.getFirst() : new Detected("", "", "", "", 0, "");
        String version = !one.version.isEmpty() ? one.version : world != null && Versions.isRelease(world) ? world : "";
        return new Detected(one.software, version, one.version.isEmpty() ? "" : one.build, one.like, memory(source, variables), flags(source, variables));
    }

    private static IllegalArgumentException unsupported(String name) {
        return new IllegalArgumentException("Este servidor é do " + name + ", que o painel não instala.");
    }

    private static Set<String> all(Set<String> paths, Pattern pattern, Function<Matcher, String> what) {
        Set<String> found = new TreeSet<>(Versions.ORDER.reversed());
        for (String path : paths) {
            Matcher one = pattern.matcher(path);
            if (one.matches()) found.add(what.apply(one));
        }
        return found;
    }

    private static String either(Matcher one) {
        return one.group(1) != null ? one.group(1) : one.group(2);
    }

    @SafeVarargs
    private static String first(Set<String>... places) {
        for (Set<String> each : places) if (each.size() == 1) return each.iterator().next();
        return "";
    }

    /** Older builds stay in the folder after an update: the one of now is the one that it is started with, or else the newest. */
    private static String started(Set<String> builds, String scripts) {
        return builds.stream().filter(build -> scripts.contains("/" + build + "/")).findFirst().orElseGet(() -> builds.iterator().next());
    }

    // ---- what is written in the files

    private record Inside(JsonObject version, java.util.Properties launcher) {
    }

    /** The two files with which a program says what it is. */
    private static Inside inside(Source source, String jar) throws IOException {
        JsonObject version = null;
        java.util.Properties launcher = null;
        long left = MOST;
        byte[] passed = new byte[1 << 16];
        try (InputStream file = source.open(jar); ZipInputStream zip = new ZipInputStream(file, StandardCharsets.UTF_8)) {
            for (ZipEntry entry; left > 0 && (version == null || launcher == null) && (entry = zip.getNextEntry()) != null; ) {
                if (entry.getName().equals("version.json")) {
                    version = json(new String(zip.readNBytes(LARGEST), StandardCharsets.UTF_8));
                } else if (entry.getName().equals("install.properties")) {
                    java.util.Properties all = new java.util.Properties();
                    all.load(new java.io.StringReader(new String(zip.readNBytes(LARGEST), StandardCharsets.UTF_8)));
                    if (all.containsKey("fabric-loader-version")) launcher = all;
                } else {
                    for (int count; left > 0 && (count = zip.read(passed)) > 0; ) left -= count;
                }
            }
        } catch (IOException | IllegalArgumentException e) { //it isn't a program, or it is broken: it says nothing
            return new Inside(version, launcher);
        }
        return new Inside(version, launcher);
    }

    private static String release(JsonObject version) {
        for (String key : new String[]{"id", "name"}) if (version.has(key) && version.get(key).isJsonPrimitive() && Versions.isRelease(version.get(key).getAsString())) return version.get(key).getAsString();
        return "";
    }

    private static JsonObject json(String text) {
        try {
            return JsonParser.parseString(text).getAsJsonObject();
        } catch (JsonParseException | IllegalStateException e) {
            return null;
        }
    }

    private static String field(Source source, String path, String name) throws IOException {
        JsonObject json = json(text(source, path));
        return json != null && json.has(name) && json.get(name).isJsonPrimitive() ? json.get(name).getAsString() : "";
    }

    private static String text(Source source, String path) throws IOException {
        byte[] bytes = source.read(path, LARGEST);
        return bytes == null ? "" : new String(bytes, StandardCharsets.UTF_8);
    }

    private static Map<String, String> lines(String text) {
        return text.lines().map(String::strip).filter(line -> line.matches("[A-Z_]+=.*")).map(line -> line.split("=", 2)).collect(Collectors.toMap(sides -> sides[0], sides -> sides[1].replace("\"", "").strip(), (a, b) -> b));
    }

    // ---- how it was started

    /** The lines of the scripts of the folder that start a Java, without what they only write or explain. */
    private static String scripts(Source source) throws IOException {
        StringBuilder all = new StringBuilder();
        for (String path : source.paths().stream().filter(path -> path.matches("[^/]+\\.(sh|bat|cmd|ps1|command)")).sorted().toList()) {
            text(source, path).lines().map(String::strip).filter(line -> line.toLowerCase().contains("java") && !line.matches("(?i)(#|::|rem\\b|echo\\b|@echo\\b).*")).forEach(line -> all.append(line).append('\n'));
        }
        return all.toString();
    }

    /** Where the options of Java can be, from the one that counts the most to the one that counts the least. */
    private static List<String> places(Source source, String variables) throws IOException {
        Map<String, String> pack = lines(variables);
        String own = text(source, ARGUMENTS).lines().map(String::strip).filter(line -> !line.startsWith("#")).collect(Collectors.joining("\n"));
        return List.of(own, pack.getOrDefault("JAVA_ARGS", "") + " " + pack.getOrDefault("ADDITIONAL_ARGS", ""), scripts(source));
    }

    private static int memory(Source source, String variables) throws IOException {
        for (String place : places(source, variables)) {
            Matcher one = MEMORY.matcher(place);
            if (!one.find()) continue;
            long megabytes = switch (one.group(2).toLowerCase()) {
                case "k" -> Long.parseLong(one.group(1)) >> 10;
                case "m" -> Long.parseLong(one.group(1));
                case "g" -> Long.parseLong(one.group(1)) << 10;
                case "t" -> Long.parseLong(one.group(1)) << 20;
                default -> Long.parseLong(one.group(1)) >> 20;
            };
            if (megabytes > 0 && megabytes < 1 << 24) return (int) megabytes;
        }
        return 0;
    }

    /** Those that would be taken if somebody wrote them in the panel. An agent or a command of the other machine isn't here, and stays out. */
    private static String flags(Source source, String variables) throws IOException {
        for (String place : places(source, variables)) {
            Set<String> flags = new LinkedHashSet<>();
            Matcher one = FLAG.matcher(place);
            while (one.find()) if (!one.group().equals(GIVEN) && !one.group().matches("-XX:On(Error|OutOfMemoryError)=.*")) flags.add(one.group());
            try {
                String all = Servers.checkFlags(String.join(" ", flags));
                if (!all.isEmpty()) return all;
            } catch (IllegalArgumentException ignored) { //too many of them
            }
        }
        return "";
    }
}
