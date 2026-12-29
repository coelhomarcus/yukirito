package yukirito.daemon;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParseException;
import com.google.gson.JsonParser;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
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
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.zip.ZipEntry;
import java.util.zip.ZipException;
import java.util.zip.ZipFile;

/**
 * Servers that somebody already had in another place, each one a .zip of its folder. What is in it is only read, never run, and only suggests: how much RAM, the options of Java,
 * which accounts may enter, the operators, the ports, the schedules and the variables count only after the person chooses them here. The program never comes from it,
 * except the jar of somebody's own in one that was exported from here.
 */
final class Imports {

    /** What can be chosen for the program. The others aren't a server of the game, or come by themselves. */
    private static final Set<String> PROGRAMS = Set.of("paper", "purpur", "vanilla", "fabric", "forge", "neoforge");
    /** Those whose mods may need the very build they were used with. */
    private static final Set<String> BUILT = Set.of("fabric", "forge", "neoforge");
    private static final List<String> VOICE = List.of("config/voicechat/voicechat-server.properties", "plugins/voicechat/voicechat-server.properties");
    private static final long UNUSED = 6 * 3_600_000, LARGEST_PACK = 2L << 30;
    private static final int LARGEST = 1 << 20, MOST_NAMES = 200;
    /** What has to be chosen, by its name in the request. */
    private static final Map<String, String> CHOICES = new LinkedHashMap<>();

    static {
        CHOICES.put("flags", "se as opções do Java vêm junto");
        CHOICES.put("online", "quais contas entram");
        CHOICES.put("operators", "quais operadores continuam");
        CHOICES.put("voice", "se o chat de voz ganha uma porta");
        CHOICES.put("schedules", "se a agenda vem junto");
        CHOICES.put("extra", "se as portas extras são abertas");
        CHOICES.put("variables", "se as variáveis vêm junto");
    }

    /** The only ones that a proxy has. */
    private static final Set<String> OF_A_PROXY = Set.of("flags", "online");
    /** Those that only one exported from here has, and only when there is something to choose. */
    private static final Set<String> OF_EXPORTED = Set.of("schedules", "extra", "variables");
    private static final String VELOCITY = "velocity.toml", CUSTOM = "custom";
    private static final Pattern ONLINE = Pattern.compile("(?m)^[ \\t]*online-mode[ \\t]*=[ \\t]*(\\w+).*$");

    private static final String OPS = "ops.json", OLD_OPS = "ops.txt", WHITELIST = "whitelist.json", USE = "Chat de voz";

    private final Servers servers;
    private final Path folder;

    Imports(Servers servers) {
        this.servers = servers;
        folder = servers.data().resolve("imports");
    }

    /** One that was opened. Each path in it was already checked. */
    private final class Opened implements Detected.Source, AutoCloseable {
        private final ZipFile zip;
        /** What the folder of the server is called, or empty when it is the .zip itself. */
        private final String name;
        /** Those of the server, by their path in its folder. */
        private final Map<String, ZipEntry> files = new LinkedHashMap<>();
        /** What it says of itself, null in one that wasn't exported from here. */
        private final Exports.Sent sent;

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
                sent = files.containsKey(Exports.MANIFEST) ? Exports.read(read(Exports.MANIFEST, LARGEST), servers.software().keySet()) : null;
            } catch (IOException | RuntimeException e) {
                zip.close();
                throw e;
            }
        }

        /** The names in one made by an old program of Windows aren't in UTF-8. */
        private ZipFile open(Path file) throws IOException {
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

        private boolean isProxy() {
            return sent != null && !sent.software().isEmpty() && servers.software(sent.software()).isProxy();
        }

        /** If its program is a jar of somebody's own, which only comes from there. */
        private boolean isCustom() {
            return sent != null && sent.software().equals(CUSTOM) && files.containsKey(Software.JAR);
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
        boolean proxy = false, world = false, exported = false;
        for (String path : paths) {
            int slash = path.lastIndexOf('/');
            String name = path.substring(slash + 1), place = slash < 0 ? "" : path.substring(0, slash);
            world |= name.equals("level.dat");
            boolean leads = name.equals(VELOCITY) || name.equals("waterfall.yml"), ours = name.equals(Exports.MANIFEST);
            if (!leads && !ours && !name.equals(Options.FILE)) continue;
            int deep = (int) path.chars().filter(each -> each == '/').count();
            if (deep > depth) continue;
            if (deep < depth) {
                found.clear();
                proxy = exported = false;
            }
            depth = deep;
            proxy |= leads;
            exported |= ours;
            found.add(place);
        }
        if (found.size() > 1) {
            List<String> names = found.stream().map(place -> place.isEmpty() ? "a raiz" : place).limit(6).toList();
            throw new IllegalArgumentException("Este .zip tem " + found.size() + " servidores: " + String.join(", ", names) + (found.size() > 6 ? " e outros" : "") + ". Envie um de cada vez.");
        }
        if (proxy && !exported) throw new IllegalArgumentException("Isto é um proxy, e não um servidor do jogo. Crie um em Rede de servidores e copie as configurações em Arquivos.");
        if (found.isEmpty()) throw new IllegalArgumentException(world ? "Este .zip só tem um mundo: falta o server.properties. Crie um servidor e envie o mundo em Arquivos." : "Não achei um servidor neste .zip: falta o server.properties, que todo servidor tem.");
        return found.iterator().next();
    }

    /** What the program leaves behind and brings again by itself, how it was started there, and what it wrote about who played. */
    static boolean isLeftOut(String path, boolean custom) {
        if (path.equals(Exports.MANIFEST) || path.equals(Exports.PACK) || path.equals("eula.txt") || path.startsWith("logs/") || path.startsWith("crash-reports/")) return true;
        if (custom) return false; //nobody can bring its program again
        int slash = path.indexOf('/');
        if (slash < 0) return path.matches("(?i).+\\.(jar|jar\\.log|sh|bat|cmd|ps1|command|exe)|user_jvm_args\\.txt|variables\\.txt|version_history\\.json");
        return switch (path.substring(0, slash)) {
            case "libraries", "versions", "bundler", ".fabric", ".mixin.out" -> true;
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
        Exports.Sent sent = one.sent;
        String world = one.isProxy() ? null : world(one, options), software, version, build, like = "";
        int memory;
        String flags;
        if (sent != null && !sent.software().isEmpty()) {
            software = sent.software();
            version = sent.version();
            build = sent.packBuild().isEmpty() ? sent.build() : sent.packBuild();
            memory = sent.memory();
            flags = sent.flags();
        } else {
            Detected detected = Detected.of(one, world);
            software = detected.software();
            version = detected.version();
            build = detected.build();
            like = detected.like();
            memory = detected.memory();
            flags = detected.flags();
        }
        boolean custom = one.isCustom();
        if (software.equals(CUSTOM) && !custom) software = "";
        long size = 0, left = 0;
        int mods = 0, modsOff = 0, plugins = 0, pluginsOff = 0, players = 0;
        for (Map.Entry<String, ZipEntry> each : one.files.entrySet()) {
            String path = each.getKey();
            long bytes = Math.max(0, each.getValue().getSize());
            if (isLeftOut(path, custom)) left += bytes;
            else size += bytes;
            if (path.matches("mods/[^/]+\\.jar")) mods++;
            else if (path.matches("mods/[^/]+\\.jar\\.disabled")) modsOff++;
            else if (path.matches("plugins/[^/]+\\.jar")) plugins++;
            else if (path.matches("plugins/[^/]+\\.jar\\.disabled")) pluginsOff++;
            else if (path.startsWith(level(options) + "/playerdata/") && path.endsWith(".dat")) players++;
        }
        if (size > Zips.Limits.of(servers.data()).bytes()) throw new IllegalArgumentException("O que está neste .zip não cabe no disco.");
        JsonObject json = new JsonObject();
        json.addProperty("name", sent == null || sent.name().isEmpty() ? one.name : sent.name());
        json.addProperty("size", size);
        json.addProperty("left", left);
        json.addProperty("software", software);
        json.addProperty("version", version);
        json.addProperty("build", build);
        json.addProperty("like", like);
        if (world != null) json.addProperty("world", world);
        json.addProperty("mods", mods);
        json.addProperty("modsOff", modsOff);
        json.addProperty("plugins", plugins);
        json.addProperty("pluginsOff", pluginsOff);
        json.addProperty("players", players);
        json.addProperty("memory", memory);
        json.addProperty("flags", flags);
        json.addProperty("online", one.isProxy() ? isOnline(one.read(VELOCITY, LARGEST)) : !options.getProperty("online-mode", "true").strip().equalsIgnoreCase("false"));
        json.addProperty("whitelist", options.getProperty("white-list", "false").strip().equalsIgnoreCase("true"));
        json.addProperty("allowed", names(one.read(WHITELIST, LARGEST)).size());
        json.addProperty("remote", options.getProperty("enable-rcon", "false").strip().equalsIgnoreCase("true"));
        JsonArray operators = new JsonArray();
        operators(one).stream().limit(MOST_NAMES).forEach(operators::add);
        json.add("operators", operators);
        Integer port = sent != null ? Integer.valueOf(sent.port()) : number(options.getProperty("server-port", ""));
        if (port != null) json.addProperty("port", port);
        Integer voice = voice(one);
        if (voice != null) json.addProperty("voice", voice);
        if (sent == null) return json;
        json.addProperty("exported", true);
        if (one.isProxy()) json.addProperty("proxy", true);
        if (sent.java() > 0) json.addProperty("java", sent.java());
        if (sent.internal()) json.addProperty("internal", true);
        JsonArray schedules = new JsonArray(), extra = new JsonArray(), variables = new JsonArray();
        sent.schedules().forEach(each -> schedules.add(Agenda.tell(each)));
        extra(sent, voice).forEach(each -> {
            JsonObject own = new JsonObject();
            own.addProperty("port", each.port());
            own.addProperty("use", each.use());
            extra.add(own);
        });
        sent.environment().keySet().forEach(variables::add); //only their names: they may have passwords
        json.add("schedules", schedules);
        json.add("extra", extra);
        json.add("variables", variables);
        return json;
    }

    /** That of the voice chat is asked about apart. */
    private static List<Definition.Extra> extra(Exports.Sent sent, Integer voice) {
        return sent.extra().stream().filter(each -> voice == null || each.port() != voice).toList();
    }

    /** As the file of a Velocity says. */
    private static boolean isOnline(byte[] velocity) {
        Matcher one = ONLINE.matcher(velocity == null ? "" : new String(velocity, StandardCharsets.UTF_8));
        return !one.find() || !one.group(1).equals("false");
    }

    private static java.util.Properties options(Opened one) throws IOException {
        if (one.sent != null && !one.files.containsKey(Options.FILE)) return new java.util.Properties(); //a proxy, or one that never started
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

    /** The modpack that one exported from here had, null without one, or if nobody has it anymore: its files come anyway. */
    Modpacks.Choice pack(String id, Modpacks modpacks) throws IOException {
        Path copy = null;
        try (Opened one = new Opened(file(id))) {
            if (one.sent == null || one.sent.packBuild().isEmpty()) return null;
            if (!one.sent.release().isEmpty()) return modpacks.choose(one.sent.release());
            InputStream input = one.open(Exports.PACK);
            if (input == null) return null;
            copy = Files.createTempFile(servers.temporary(), "modpack", ".mrpack");
            try (input; OutputStream output = Files.newOutputStream(copy)) {
                long left = Math.min(LARGEST_PACK, Zips.Limits.of(servers.data()).bytes());
                byte[] buffer = new byte[1 << 16];
                for (int count; (count = input.read(buffer)) > 0; output.write(buffer, 0, count)) if ((left -= count) < 0) throw new IllegalArgumentException("O modpack que veio junto é grande demais.");
            }
            return servers.packs().choose(servers.packs().keep(copy).get("id").getAsString());
        } catch (IOException | IllegalArgumentException e) {
            System.err.println("O modpack do servidor importado ficou de fora: " + e.getMessage());
            return null;
        } finally {
            if (copy != null) Files.deleteIfExists(copy);
        }
    }

    /**
     * Takes what the person chose, and refuses if something is missing: nothing that came is accepted by itself.
     *
     * @param pack the modpack it had, null for none
     * @param ports gives it ports that the players reach
     * @return what the person has to know when it is made
     */
    List<String> choose(Definition one, JsonObject body, Modpacks.Choice pack, Ports ports) throws IOException {
        JsonObject chosen = body.getAsJsonObject("brought");
        String id = chosen.get("id").getAsString();
        List<String> notes = new ArrayList<>();
        if (servers.all().stream().anyMatch(server -> server.read(other -> other.brought != null && other.brought.id().equals(id)))) throw new IllegalArgumentException("Já existe um servidor sendo feito com este .zip.");
        try (Opened opened = new Opened(file(id))) {
            JsonObject found = tell(opened);
            boolean proxy = opened.isProxy();
            if (proxy ? !one.software.equals(opened.sent.software()) : !PROGRAMS.contains(one.software) && !(one.software.equals(CUSTOM) && opened.isCustom())) throw new IllegalArgumentException("Escolha o programa.");
            CHOICES.forEach((name, what) -> {
                if (proxy && !OF_A_PROXY.contains(name) && !OF_EXPORTED.contains(name) || OF_EXPORTED.contains(name) && (!found.has(name) || found.getAsJsonArray(name).isEmpty())) return;
                if (!chosen.has(name) || chosen.get(name).isJsonNull()) throw new IllegalArgumentException("Falta escolher " + what + ".");
            });
            if (found.has("world") && !one.version.isEmpty() && Versions.isRelease(found.get("world").getAsString()) && Versions.ORDER.compare(found.get("world").getAsString(), one.version) > 0) {
                throw new IllegalArgumentException("O mundo é do Minecraft " + found.get("world").getAsString() + ", e não abre em uma versão mais velha, como a " + one.version + ".");
            }
            Set<String> known = operators(opened), kept = new TreeSet<>(String.CASE_INSENSITIVE_ORDER);
            if (!proxy) for (JsonElement each : chosen.getAsJsonArray("operators")) {
                if (!known.contains(each.getAsString())) throw new IllegalArgumentException(each.getAsString() + " não era operador deste servidor.");
                kept.add(each.getAsString());
            }
            if (chosen.get("flags").getAsBoolean()) {
                one.flags = found.get("flags").getAsString();
                if (found.has("java") && servers.javas().has(found.get("java").getAsInt())) one.java = found.get("java").getAsInt();
            }
            boolean same = chosen.has("same") && chosen.get("same").getAsBoolean();
            if (same && BUILT.contains(one.software) && one.software.equals(found.get("software").getAsString()) && one.version.equals(found.get("version").getAsString())) one.pinned = found.get("build").getAsString();
            Exports.Sent sent = opened.sent;
            List<Definition.Extra> wanted = new ArrayList<>();
            boolean voice = !proxy && found.has("voice") && chosen.get("voice").getAsBoolean();
            if (voice) wanted.add(new Definition.Extra(sent == null ? 0 : found.get("voice").getAsInt(), USE));
            if (sent != null && isChosen(chosen, "extra")) wanted.addAll(extra(sent, found.has("voice") ? found.get("voice").getAsInt() : null));
            List<Definition.Extra> given = wanted.isEmpty() ? List.of() : ports.take(wanted);
            for (int i = voice ? 1 : 0; i < given.size(); i++) {
                int before = wanted.get(i).port(), now = given.get(i).port();
                if (before != now) notes.add("A porta " + before + (wanted.get(i).use().isEmpty() ? "" : " (" + wanted.get(i).use() + ")") + " agora é a " + now + ". Mude também na configuração do plugin ou mod que usa ela.");
            }
            one.brought = new Definition.Brought(id, chosen.get("online").getAsBoolean(), List.copyOf(kept), voice ? given.getFirst().port() : 0);
            if (sent == null) return notes;
            one.again = sent.again();
            if (isChosen(chosen, "schedules")) one.schedules = new ArrayList<>(sent.schedules());
            if (isChosen(chosen, "variables")) one.environment = new LinkedHashMap<>(sent.environment());
            if (pack != null && pack.software().equals(one.software) && pack.version().equals(one.version)) {
                Definition.Pack had = pack.pack();
                one.pack = new Definition.Pack(had.project(), had.slug(), had.title(), had.version(), had.file(), had.needed(), sent.packBuild());
            } else if (!sent.packBuild().isEmpty()) {
                notes.add("Os arquivos do modpack vieram, mas o painel não achou ele de novo: para atualizar, troque os mods um a um.");
            }
        }
        return notes;
    }

    private static boolean isChosen(JsonObject chosen, String name) {
        return chosen.has(name) && chosen.get(name).getAsBoolean();
    }

    interface Ports {
        /** @param wanted the same numbers, if nobody has them, or 0 for any @return which ones they are, in the same order */
        List<Definition.Extra> take(List<Definition.Extra> wanted);
    }

    /** Its files into the folder of a server that is being installed. If the daemon stops in the middle, it is done again. */
    void place(Server server, Definition.Brought brought, Software.Workshop workshop) throws IOException {
        Path file = file(brought.id()), fresh = server.folder.temporary();
        try {
            int user = server.read(one -> one.user);
            boolean custom = server.read(one -> one.software.equals(CUSTOM)), proxy = servers.software(server.read(one -> one.software)).isProxy();
            Folder inside = new Folder(fresh, servers.temporary(), user);
            Files.createDirectory(fresh);
            try (Opened one = new Opened(file)) {
                Map<String, ZipEntry> files = new LinkedHashMap<>();
                one.files.forEach((path, entry) -> {
                    if (!isLeftOut(path, custom)) files.put(path, entry);
                });
                long total = files.values().stream().mapToLong(entry -> Math.max(0, entry.getSize())).sum();
                Zips.extract(one.zip, files, fresh, Zips.Limits.of(servers.data()), done -> workshop.downloading(done, Math.max(done, total)));
            } catch (FileSystemException e) {
                throw new IOException("um arquivo do .zip não pôde ser criado: " + fresh.relativize(Path.of(String.valueOf(e.getFile()))), e);
            }
            if (proxy) adaptProxy(inside, brought);
            else adapt(inside, brought);
            Identity.permit(fresh, "rwx------");
            Identity.own(fresh, user);
            Folder.erase(server.folder.root);
            Files.move(fresh, server.folder.root);
            server.change(one -> one.brought = null);
            workshop.say(custom ? "Vieram todos os arquivos, menos os logs." : (proxy ? "Vieram os plugins e as configurações." : "Vieram o mundo, os plugins ou mods e as configurações.") + " Ficaram de fora o programa, que vem agora da fonte oficial, os scripts e os logs.");
        } finally {
            Folder.erase(fresh);
        }
        Files.deleteIfExists(file);
    }

    private static void adaptProxy(Folder folder, Definition.Brought brought) throws IOException {
        byte[] file = folder.read(VELOCITY, LARGEST);
        if (file == null) throw new IllegalArgumentException("Falta o velocity.toml deste proxy.");
        String text = new String(file, StandardCharsets.UTF_8), line = "online-mode = " + brought.online();
        Matcher now = ONLINE.matcher(text);
        folder.write(VELOCITY, (now.find() ? now.replaceFirst(line) : line + "\n" + text).getBytes(StandardCharsets.UTF_8));
    }

    /** What the person chose, over what came. */
    private static void adapt(Folder folder, Definition.Brought brought) throws IOException {
        byte[] options = folder.has(Options.FILE) ? folder.read(Options.FILE, LARGEST) : new byte[0];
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
