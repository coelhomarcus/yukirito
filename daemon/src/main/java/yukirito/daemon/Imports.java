package yukirito.daemon;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParseException;
import com.google.gson.JsonParser;

import java.io.IOException;
import java.io.InputStream;
import java.io.StringReader;
import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.nio.file.DirectoryStream;
import java.nio.file.FileSystemException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.attribute.FileTime;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.zip.ZipEntry;
import java.util.zip.ZipException;
import java.util.zip.ZipFile;

/**
 * Servers that somebody already had in another place, each one a .zip of its folder. What is in it is only read, never run, and only suggests: how much RAM, the options of Java,
 * which accounts may enter, the operators and the ports count only after the person chooses them here. The program never comes from it.
 */
final class Imports {

    /** What can be chosen for the program. The others aren't a server of the game, or come by themselves. */
    private static final Set<String> PROGRAMS = Set.of("paper", "purpur", "vanilla", "fabric", "forge", "neoforge");
    /** Those whose mods may need the very build they were used with. */
    private static final Set<String> BUILT = Set.of("fabric", "forge", "neoforge");
    private static final List<String> VOICE = List.of("config/voicechat/voicechat-server.properties", "plugins/voicechat/voicechat-server.properties");
    private static final long UNUSED = 6 * 3_600_000;
    private static final int LARGEST = 1 << 20, MOST_NAMES = 200;
    /** What has to be chosen, by its name in the request. */
    private static final Map<String, String> CHOICES = new LinkedHashMap<>();

    static {
        CHOICES.put("flags", "se as opções do Java vêm junto");
        CHOICES.put("online", "quais contas entram");
        CHOICES.put("operators", "quais operadores continuam");
        CHOICES.put("voice", "se o chat de voz ganha uma porta");
    }

    private static final String OPS = "ops.json", OLD_OPS = "ops.txt", WHITELIST = "whitelist.json", USE = "Chat de voz";

    private final Servers servers;
    private final Path folder;

    Imports(Servers servers) {
        this.servers = servers;
        folder = servers.data().resolve("imports");
    }

    /** One that was opened. Each path in it was already checked. */
    private static final class Opened implements Detected.Source, AutoCloseable {
        private final ZipFile zip;
        /** What the folder of the server is called, or empty when it is the .zip itself. */
        private final String name;
        /** Those of the server, by their path in its folder. */
        private final Map<String, ZipEntry> files = new LinkedHashMap<>();

        private Opened(Path file) throws IOException {
            zip = open(file);
            try {
                Map<String, ZipEntry> all = new LinkedHashMap<>();
                int count = 0;
                for (ZipEntry entry : Collections.list(zip.entries())) {
                    if (++count > Zips.MOST_FILES) throw new IllegalArgumentException("Este .zip tem arquivos demais.");
                    String path = entry.getName().replace('\\', '/');
                    List<String> parts = Folder.parts(path);
                    if (path.startsWith("/")) throw new IllegalArgumentException("Este .zip tem um caminho que não vale: " + entry.getName());
                    if (path.endsWith("/") || parts.isEmpty() || parts.getFirst().equals("__MACOSX") || parts.getLast().equals(".DS_Store")) continue;
                    all.put(String.join("/", parts), entry);
                }
                String root = root(all.keySet());
                name = root.isEmpty() ? "" : root.substring(root.lastIndexOf('/') + 1);
                String start = root.isEmpty() ? "" : root + "/";
                all.forEach((path, entry) -> {
                    if (path.startsWith(start)) files.put(path.substring(start.length()), entry);
                });
            } catch (RuntimeException e) {
                zip.close();
                throw e;
            }
        }

        /** The names in one made by an old program of Windows aren't in UTF-8. */
        private static ZipFile open(Path file) throws IOException {
            try {
                return new ZipFile(file.toFile(), StandardCharsets.UTF_8);
            } catch (ZipException e) {
                try {
                    return new ZipFile(file.toFile(), Charset.isSupported("IBM850") ? Charset.forName("IBM850") : StandardCharsets.ISO_8859_1);
                } catch (ZipException again) {
                    throw new IllegalArgumentException("Este arquivo está estragado ou não é um .zip.");
                }
            }
        }

        @Override
        public Set<String> paths() {
            return files.keySet();
        }

        @Override
        public byte[] read(String path, int most) throws IOException {
            try (InputStream input = open(path)) {
                if (input == null) return null;
                byte[] bytes = input.readNBytes(most + 1);
                return bytes.length > most ? null : bytes;
            }
        }

        @Override
        public InputStream open(String path) throws IOException {
            ZipEntry entry = files.get(path);
            return entry == null ? null : zip.getInputStream(entry);
        }

        @Override
        public void close() throws IOException {
            zip.close();
        }
    }

    /** The folder where the server is, empty for the .zip itself: the one closest to the top with the file that every server has. */
    private static String root(Set<String> paths) {
        Set<String> found = new TreeSet<>();
        int depth = Integer.MAX_VALUE;
        boolean proxy = false, world = false;
        for (String path : paths) {
            int slash = path.lastIndexOf('/');
            String name = path.substring(slash + 1), place = slash < 0 ? "" : path.substring(0, slash);
            world |= name.equals("level.dat");
            boolean leads = name.equals("velocity.toml") || name.equals("waterfall.yml");
            if (!leads && !name.equals(Options.FILE)) continue;
            int deep = (int) path.chars().filter(each -> each == '/').count();
            if (deep > depth) continue;
            if (deep < depth) {
                found.clear();
                proxy = false;
            }
            depth = deep;
            proxy |= leads;
            found.add(place);
        }
        if (found.size() > 1) {
            List<String> names = found.stream().map(place -> place.isEmpty() ? "a raiz" : place).limit(6).toList();
            throw new IllegalArgumentException("Este .zip tem " + found.size() + " servidores: " + String.join(", ", names) + (found.size() > 6 ? " e outros" : "") + ". Envie um de cada vez.");
        }
        if (proxy) throw new IllegalArgumentException("Isto é um proxy, e não um servidor do jogo. Crie um em Rede de servidores e copie as configurações em Arquivos.");
        if (found.isEmpty()) throw new IllegalArgumentException(world ? "Este .zip só tem um mundo: falta o server.properties. Crie um servidor e envie o mundo em Arquivos." : "Não achei um servidor neste .zip: falta o server.properties, que todo servidor tem.");
        return found.iterator().next();
    }

    /** What the program leaves behind and brings again by itself, how it was started there, and what it wrote about who played. */
    static boolean isLeftOut(String path) {
        int slash = path.indexOf('/');
        if (slash < 0) return path.matches("(?i).+\\.(jar|jar\\.log|sh|bat|cmd|ps1|command|exe)|eula\\.txt|user_jvm_args\\.txt|variables\\.txt|version_history\\.json");
        return switch (path.substring(0, slash)) {
            case "libraries", "versions", "bundler", ".fabric", ".mixin.out", "logs", "crash-reports" -> true;
            case "cache" -> path.matches("cache/(mojang|patched)_[^/]+\\.jar");
            default -> false;
        };
    }

    // ---- what was sent

    private Path file(String id) {
        Path file = id.matches("[a-z0-9]{8,40}") ? folder.resolve(id + ".zip") : null;
        if (file == null || !Files.isRegularFile(file)) throw new IllegalArgumentException("O servidor que você enviou não está mais aqui: envie de novo.");
        return file;
    }

    /** Refuses what can't become a server here. @param sent goes away from where it is @return what is in it */
    JsonObject keep(String id, Path sent) throws IOException {
        sweep();
        JsonObject json;
        try (Opened one = new Opened(sent)) {
            json = tell(one);
        }
        Path file = folder.resolve(id + ".zip");
        Files.move(sent, file, StandardCopyOption.REPLACE_EXISTING);
        Files.setLastModifiedTime(file, FileTime.fromMillis(System.currentTimeMillis()));
        json.addProperty("id", id);
        return json;
    }

    /** One that waits for its server, null if there is none. */
    JsonObject find(String id) throws IOException {
        if (!id.matches("[a-z0-9]{8,40}") || !Files.isRegularFile(folder.resolve(id + ".zip")) || used().contains(id)) return null;
        try (Opened one = new Opened(folder.resolve(id + ".zip"))) {
            JsonObject json = tell(one);
            json.addProperty("id", id);
            return json;
        }
    }

    private JsonObject tell(Opened one) throws IOException {
        java.util.Properties options = options(one);
        String world = world(one, options);
        Detected detected = Detected.of(one, world);
        long size = 0, left = 0;
        int mods = 0, modsOff = 0, plugins = 0, pluginsOff = 0, players = 0;
        for (Map.Entry<String, ZipEntry> each : one.files.entrySet()) {
            String path = each.getKey();
            long bytes = Math.max(0, each.getValue().getSize());
            if (isLeftOut(path)) left += bytes;
            else size += bytes;
            if (path.matches("mods/[^/]+\\.jar")) mods++;
            else if (path.matches("mods/[^/]+\\.jar\\.disabled")) modsOff++;
            else if (path.matches("plugins/[^/]+\\.jar")) plugins++;
            else if (path.matches("plugins/[^/]+\\.jar\\.disabled")) pluginsOff++;
            else if (path.startsWith(level(options) + "/playerdata/") && path.endsWith(".dat")) players++;
        }
        if (size > Zips.Limits.of(servers.data()).bytes()) throw new IllegalArgumentException("O que está neste .zip não cabe no disco.");
        JsonObject json = new JsonObject();
        json.addProperty("name", one.name);
        json.addProperty("size", size);
        json.addProperty("left", left);
        json.addProperty("software", detected.software());
        json.addProperty("version", detected.version());
        json.addProperty("build", detected.build());
        json.addProperty("like", detected.like());
        if (world != null) json.addProperty("world", world);
        json.addProperty("mods", mods);
        json.addProperty("modsOff", modsOff);
        json.addProperty("plugins", plugins);
        json.addProperty("pluginsOff", pluginsOff);
        json.addProperty("players", players);
        json.addProperty("memory", detected.memory());
        json.addProperty("flags", detected.flags());
        json.addProperty("online", !options.getProperty("online-mode", "true").strip().equalsIgnoreCase("false"));
        json.addProperty("whitelist", options.getProperty("white-list", "false").strip().equalsIgnoreCase("true"));
        json.addProperty("allowed", names(one.read(WHITELIST, LARGEST)).size());
        json.addProperty("remote", options.getProperty("enable-rcon", "false").strip().equalsIgnoreCase("true"));
        JsonArray operators = new JsonArray();
        operators(one).stream().limit(MOST_NAMES).forEach(operators::add);
        json.add("operators", operators);
        Integer port = number(options.getProperty("server-port", ""));
        if (port != null) json.addProperty("port", port);
        Integer voice = voice(one);
        if (voice != null) json.addProperty("voice", voice);
        return json;
    }

    private static java.util.Properties options(Opened one) throws IOException {
        java.util.Properties all = properties(one.read(Options.FILE, LARGEST));
        if (all == null) throw new IllegalArgumentException("O server.properties deste servidor não dá para ler. Corrija e envie de novo.");
        return all;
    }

    /** Null if it can't be read. */
    private static java.util.Properties properties(byte[] file) throws IOException {
        if (file == null) return null;
        java.util.Properties all = new java.util.Properties();
        try {
            all.load(new StringReader(new String(file, StandardCharsets.UTF_8)));
        } catch (IllegalArgumentException e) {
            return null;
        }
        return all;
    }

    private static String level(java.util.Properties options) {
        String name = options.getProperty("level-name", "").strip().replaceFirst("^(\\./)+", "").replaceFirst("/+$", "");
        return name.isEmpty() ? "world" : name;
    }

    private static String world(Opened one, java.util.Properties options) throws IOException {
        byte[] file = one.read(level(options) + "/level.dat", Level.LARGEST);
        return file == null ? null : Level.version(file);
    }

    private static Integer number(String text) {
        return text.strip().matches("\\d{1,5}") ? Integer.valueOf(text.strip()) : null;
    }

    /** The port of its voice chat, null without one, or when it uses that of the game. */
    private static Integer voice(Opened one) throws IOException {
        for (String path : VOICE) {
            java.util.Properties file = properties(one.read(path, LARGEST));
            Integer port = file == null ? null : number(file.getProperty("port", ""));
            if (port != null && port > 0) return port;
        }
        return null;
    }

    private static Set<String> operators(Opened one) throws IOException {
        Set<String> all = names(one.read(OPS, LARGEST));
        byte[] old = one.read(OLD_OPS, LARGEST); //of before 1.7.6, which the game still takes
        if (old != null) new String(old, StandardCharsets.UTF_8).lines().map(String::strip).filter(name -> name.matches("\\w{1,16}")).forEach(all::add);
        return all;
    }

    /** Of one of the lists of the game. */
    private static Set<String> names(byte[] file) {
        Set<String> names = new TreeSet<>(String.CASE_INSENSITIVE_ORDER);
        for (JsonObject one : people(file)) names.add(one.get("name").getAsString());
        return names;
    }

    private static List<JsonObject> people(byte[] file) {
        List<JsonObject> people = new ArrayList<>();
        if (file == null) return people;
        try {
            for (JsonElement each : JsonParser.parseString(new String(file, StandardCharsets.UTF_8)).getAsJsonArray()) {
                if (each.isJsonObject() && each.getAsJsonObject().has("name") && each.getAsJsonObject().get("name").isJsonPrimitive()) people.add(each.getAsJsonObject());
            }
        } catch (JsonParseException | IllegalStateException e) { //the game wouldn't read it either
            people.clear();
        }
        return people;
    }

    // ---- the server that is made with it

    /** Takes what the person chose, and refuses if something is missing: nothing that came is accepted by itself. @param voice gives it a port that the players reach */
    void choose(Definition one, JsonObject body, VoicePort voice) throws IOException {
        JsonObject chosen = body.getAsJsonObject("brought");
        String id = chosen.get("id").getAsString();
        if (!PROGRAMS.contains(one.software)) throw new IllegalArgumentException("Escolha o programa.");
        CHOICES.forEach((name, what) -> {
            if (!chosen.has(name) || chosen.get(name).isJsonNull()) throw new IllegalArgumentException("Falta escolher " + what + ".");
        });
        if (servers.all().stream().anyMatch(server -> server.read(other -> other.brought != null && other.brought.id().equals(id)))) throw new IllegalArgumentException("Já existe um servidor sendo feito com este .zip.");
        try (Opened opened = new Opened(file(id))) {
            JsonObject found = tell(opened);
            if (found.has("world") && Versions.isRelease(found.get("world").getAsString()) && Versions.ORDER.compare(found.get("world").getAsString(), one.version) > 0) {
                throw new IllegalArgumentException("O mundo é do Minecraft " + found.get("world").getAsString() + ", e não abre em uma versão mais velha, como a " + one.version + ".");
            }
            Set<String> known = operators(opened), kept = new TreeSet<>(String.CASE_INSENSITIVE_ORDER);
            for (JsonElement each : chosen.getAsJsonArray("operators")) {
                if (!known.contains(each.getAsString())) throw new IllegalArgumentException(each.getAsString() + " não era operador deste servidor.");
                kept.add(each.getAsString());
            }
            if (chosen.get("flags").getAsBoolean()) one.flags = found.get("flags").getAsString();
            boolean same = chosen.has("same") && chosen.get("same").getAsBoolean();
            if (same && BUILT.contains(one.software) && one.software.equals(found.get("software").getAsString()) && one.version.equals(found.get("version").getAsString())) one.pinned = found.get("build").getAsString();
            int port = found.has("voice") && chosen.get("voice").getAsBoolean() ? voice.take(USE) : 0;
            one.brought = new Definition.Brought(id, chosen.get("online").getAsBoolean(), List.copyOf(kept), port);
        }
    }

    interface VoicePort {
        /** @param use what it is for @return which one it is */
        int take(String use);
    }

    /** Its files into the folder of a server that is being installed. If the daemon stops in the middle, it is done again. */
    void place(Server server, Definition.Brought brought, Software.Workshop workshop) throws IOException {
        Path file = file(brought.id()), fresh = server.folder.temporary();
        try {
            int user = server.read(one -> one.user);
            Folder inside = new Folder(fresh, servers.temporary(), user);
            Files.createDirectory(fresh);
            try (Opened one = new Opened(file)) {
                Map<String, ZipEntry> files = new LinkedHashMap<>();
                one.files.forEach((path, entry) -> {
                    if (!isLeftOut(path)) files.put(path, entry);
                });
                long total = files.values().stream().mapToLong(entry -> Math.max(0, entry.getSize())).sum();
                Zips.extract(one.zip, files, fresh, Zips.Limits.of(servers.data()), done -> workshop.downloading(done, Math.max(done, total)));
            } catch (FileSystemException e) {
                throw new IOException("um arquivo do .zip não pôde ser criado: " + fresh.relativize(Path.of(String.valueOf(e.getFile()))), e);
            }
            adapt(inside, brought);
            Identity.permit(fresh, "rwx------");
            Identity.own(fresh, user);
            Folder.erase(server.folder.root);
            Files.move(fresh, server.folder.root);
            server.change(one -> one.brought = null);
            workshop.say("Vieram o mundo, os plugins ou mods e as configurações. Ficaram de fora o programa, que vem agora da fonte oficial, os scripts e os logs.");
        } finally {
            Folder.erase(fresh);
        }
        Files.deleteIfExists(file);
    }

    /** What the person chose, over what came. */
    private static void adapt(Folder folder, Definition.Brought brought) throws IOException {
        byte[] options = folder.read(Options.FILE, LARGEST);
        if (options == null) throw new IllegalArgumentException("O server.properties deste servidor é grande demais.");
        folder.write(Options.FILE, Properties.with(new String(options, StandardCharsets.UTF_8), Map.of("online-mode", String.valueOf(brought.online()), "enable-rcon", "false")).getBytes(StandardCharsets.UTF_8));
        Set<String> kept = new HashSet<>();
        brought.operators().forEach(name -> kept.add(name.toLowerCase()));
        if (folder.has(OPS)) {
            JsonArray all = new JsonArray();
            people(folder.read(OPS, LARGEST)).stream().filter(one -> kept.contains(one.get("name").getAsString().toLowerCase())).forEach(all::add);
            folder.write(OPS, all.toString().getBytes(StandardCharsets.UTF_8));
        }
        byte[] old = folder.read(OLD_OPS, LARGEST);
        if (old != null) folder.write(OLD_OPS, (String.join("\n", new String(old, StandardCharsets.UTF_8).lines().map(String::strip).filter(name -> kept.contains(name.toLowerCase())).toList()) + "\n").getBytes(StandardCharsets.UTF_8));
        else if (folder.has(OLD_OPS)) folder.delete(OLD_OPS);
        if (brought.voice() == 0) return;
        for (String path : VOICE) {
            byte[] voice = folder.read(path, LARGEST);
            if (voice != null) folder.write(path, Properties.with(new String(voice, StandardCharsets.UTF_8), Map.of("port", String.valueOf(brought.voice()))).getBytes(StandardCharsets.UTF_8));
        }
    }

    // ---- those that nobody wants anymore

    void drop(String id) throws IOException {
        if (id.matches("[a-z0-9]{8,40}") && !used().contains(id)) Files.deleteIfExists(folder.resolve(id + ".zip"));
    }

    private Set<String> used() {
        Set<String> used = new HashSet<>();
        for (Server server : servers.all()) {
            Definition.Brought brought = server.read(one -> one.brought);
            if (brought != null) used.add(brought.id());
        }
        return used;
    }

    /** One that was just sent waits for its server. */
    void sweep() throws IOException {
        Set<String> used = used();
        try (DirectoryStream<Path> files = Files.newDirectoryStream(folder, "*.zip")) {
            for (Path file : files) {
                if (used.contains(file.getFileName().toString().replace(".zip", "")) || Files.getLastModifiedTime(file).toMillis() > System.currentTimeMillis() - UNUSED) continue;
                Files.deleteIfExists(file);
            }
        }
    }
}
