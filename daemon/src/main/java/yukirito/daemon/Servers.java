package yukirito.daemon;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.google.gson.JsonParseException;

import java.io.IOException;
import java.net.ServerSocket;
import java.nio.file.DirectoryStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Stream;
import java.util.concurrent.ConcurrentHashMap;

/** All the servers. Each one is a file in data/servers, which is all that is needed to bring it back. */
final class Servers {

    static final int LEAST_MEMORY = 512, LEAST_PROXY_MEMORY = 128, LONGEST_NAME = 40, MOST_VARIABLES = 50, MOST_EXTRA = 10, LONGEST_VARIABLE = 4000;
    static final String VARIABLE = "[A-Za-z_][A-Za-z0-9_]{0,99}";
    /** Kept for the daemon itself, in megabytes. */
    private static final int OWN = 256;
    private static final Gson GSON = new GsonBuilder().setPrettyPrinting().disableHtmlEscaping().create();
    private static final String ID = "[a-z][a-z0-9]{7}", LETTERS = "abcdefghijklmnopqrstuvwxyz0123456789";

    private final Path data;
    private final Ports ports;
    private final Javas javas;
    private final Downloads downloads;
    private final Map<String, Software> software;
    private final Map<String, Server> all = new ConcurrentHashMap<>();
    private final int memory;
    private final Usage usage;
    final Memory meter = new Memory();
    private final OwnPacks packs;
    private final Imports imports;
    private final Exports exports;
    private final Notices notices;
    private volatile boolean closing;
    private volatile Projects projects;
    private volatile Backups backups;

    /** @param memory how much all of them may use together, in megabytes, 0 if it is not known */
    Servers(Path data, Ports ports, Javas javas, Downloads downloads, Map<String, Software> software, int memory) throws IOException {
        this.data = data.toAbsolutePath().normalize();
        this.ports = ports;
        this.javas = javas;
        this.downloads = downloads;
        this.software = software;
        this.memory = memory;
        packs = new OwnPacks(this);
        imports = new Imports(this);
        exports = new Exports(this);
        notices = new Notices(this.data);
        usage = new Usage(this, meter, Runtime.getRuntime().availableProcessors());
        Folder.erase(temporary()); //what was left in the middle by the time before
        Folder.erase(copies());
        for (String name : new String[]{"servers", "files", "backups", "logs", "temporary", "copies", "projects", "origins", "packs", "imports", "exports", "ticks", "usage"}) {
            Path folder = Files.createDirectories(this.data.resolve(name));
            Identity.permit(folder, Set.of("files", "copies", "ticks").contains(name) ? "rwx--x--x" : "rwx------");
        }
        Identity.permit(this.data, "rwx--x--x");
        try {
            Ticks.prepare(ticks());
        } catch (IOException e) { //the servers go on without it
            System.err.println("Os ticks dos servidores não vão ser medidos: " + e.getMessage());
        }
        load();
        imports.sweep();
        exports.sweep(true);
    }

    private void load() throws IOException {
        try (DirectoryStream<Path> files = Files.newDirectoryStream(data.resolve("servers"), "*.json")) {
            for (Path file : files) {
                Definition definition;
                try {
                    definition = GSON.fromJson(Files.readString(file), Definition.class);
                    if (definition == null || definition.id == null || !file.getFileName().toString().equals(definition.id + ".json") || !software.containsKey(definition.software)) throw new JsonParseException("não é de um servidor");
                } catch (JsonParseException e) {
                    System.err.println("O arquivo " + file.getFileName() + " foi deixado de lado: " + e.getMessage());
                    continue;
                }
                if (definition.install == Definition.Install.INSTALLING) {
                    definition.install = Definition.Install.FAILED;
                    definition.error = definition.copy == null ? "O daemon parou no meio da instalação." : "O daemon parou no meio da cópia.";
                    save(definition);
                }
                Server server = join(definition);
                server.folder.create();
                server.recall();
            }
        }
    }

    private Server join(Definition definition) {
        Server server = new Server(this, definition, new Folder(data.resolve("files").resolve(definition.id), temporary(), definition.user), data.resolve("logs").resolve(definition.id + ".log"));
        all.put(definition.id, server);
        return server;
    }

    /** Those that were on come back, one at a time so that the machine does not choke. */
    void start() {
        usage.recall();
        usage.start();
        Thread.ofVirtual().name("sobras").start(() -> {
            while (!closing) {
                try {
                    Thread.sleep(3_600_000);
                    imports.sweep();
                    exports.sweep(false);
                } catch (InterruptedException e) {
                    return;
                } catch (IOException e) {
                    System.err.println("Sobrou um .zip sem servidor: " + e.getMessage());
                }
            }
        });
        List<Server> wanted = sorted().stream().filter(server -> server.read(one -> one.wanted)).toList();
        Thread.ofPlatform().daemon().name("volta").start(() -> {
            for (Server server : wanted) {
                try {
                    if (closing) return;
                    server.turn("start");
                    for (int i = 0; i < 60 && server.unit.state() != Unit.State.ON && server.unit.isWanted(); i++) Thread.sleep(500);
                } catch (IOException | IllegalArgumentException e) {
                    server.unit.say("Não ligou de novo: " + e.getMessage());
                    notices.crashed(server.name(), "O daemon voltou, e ele não ligou de novo: " + e.getMessage());
                } catch (InterruptedException e) {
                    return;
                }
            }
        });
    }

    /** All of them save and end, and will come back with the daemon. */
    void close() throws InterruptedException {
        closing = true;
        for (Server server : all.values()) server.unit.close();
        for (Server server : all.values()) server.unit.awaitEnd();
        usage.save();
    }

    boolean isClosing() {
        return closing;
    }

    Path data() {
        return data;
    }

    Path temporary() {
        return data.resolve("temporary");
    }

    /** Where the databases of a server that is on are copied. The user of each server goes through it, only to the folder that is of it. */
    Path copies() {
        return data.resolve("copies");
    }

    /** Where the .jar is that reads how long the ticks of a server take. */
    Path ticks() {
        return data.resolve("ticks");
    }

    Path backups(Server server) {
        return data.resolve("backups").resolve(server.id);
    }

    /** Where it is kept what a repository put in a server. */
    Path placed(String id) {
        return data.resolve("origins").resolve(id + ".json");
    }

    Projects projects() {
        return projects;
    }

    /** Who makes the copies. */
    Backups backups() {
        return backups;
    }

    void backups(Backups backups) {
        this.backups = backups;
    }

    void projects(Projects projects) {
        this.projects = projects;
    }

    /** The modpacks that somebody sent. */
    OwnPacks packs() {
        return packs;
    }

    /** The servers from other places that somebody sent. */
    Imports imports() {
        return imports;
    }

    /** The servers that somebody is taking to another place. */
    Exports exports() {
        return exports;
    }

    Usage usage() {
        return usage;
    }

    Notices notices() {
        return notices;
    }

    Ports ports() {
        return ports;
    }

    Javas javas() {
        return javas;
    }

    Downloads downloads() {
        return downloads;
    }

    Map<String, Software> software() {
        return software;
    }

    Software software(String id) {
        Software one = software.get(id);
        if (one == null) throw new IllegalArgumentException("Escolha o programa.");
        return one;
    }

    Collection<Server> all() {
        return all.values();
    }

    List<Server> sorted() {
        return all.values().stream().sorted(Comparator.comparingLong(server -> server.read(one -> one.created))).toList();
    }

    /** Its id also is the name of a folder, so nothing else than one is even looked at. */
    Server get(String id) {
        Server server = id.matches(ID) ? all.get(id) : null;
        if (server == null) throw new IllegalArgumentException("Este servidor não existe mais.");
        return server;
    }

    /** Whole or not at all. */
    void save(Definition definition) throws IOException {
        Path file = data.resolve("servers").resolve(definition.id + ".json"), fresh = file.resolveSibling(definition.id + ".novo");
        Files.writeString(fresh, GSON.toJson(definition));
        Identity.permit(fresh, "rw-------");
        Files.move(fresh, file, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
    }

    // ---- memory

    /** How much is left for one more, in megabytes, or -1 if it is not known. */
    int room(Server except) {
        if (memory <= 0) return -1;
        return Math.max(0, memory - OWN - all.values().stream().filter(server -> server != except && server.isRunning()).mapToInt(Server::reserve).sum());
    }

    void checkRoom(Server server) {
        int room = room(server);
        if (room >= 0 && server.reserve() > room) {
            throw new IllegalArgumentException("Não cabe na memória RAM: ele reserva " + server.reserve() + " MB e sobram " + room + " MB. Desligue outro servidor ou diminua a RAM deste.");
        }
    }

    private void checkMemory(int megabytes, boolean proxy, int java) {
        int least = proxy ? LEAST_PROXY_MEMORY : LEAST_MEMORY;
        if (megabytes < least) throw new IllegalArgumentException("São pelo menos " + least + " MB de memória RAM.");
        if (memory > 0 && Server.reserve(megabytes, java) > memory - OWN) throw new IllegalArgumentException("A máquina não tem tanta memória RAM: todos juntos podem usar " + (memory - OWN) + " MB, e o Java precisa de uma folga.");
    }

    // ---- what the panel asks

    Server create(JsonObject body) throws IOException {
        return create(body, null);
    }

    /** @param chosen the modpack that says the program and the version, or that one from another place already has. Null for none */
    synchronized Server create(JsonObject body, Modpacks.Choice chosen) throws IOException {
        Server server = add(body, chosen, null);
        try {
            server.install(!server.read(one -> one.software).equals("custom") && starts(body));
        } catch (IOException | RuntimeException e) {
            drop(server);
            throw e;
        }
        return server;
    }

    /** One like another, off, with a port of its own and out of what happens by itself. @param backup which one it is made from, or empty for how the other is now */
    synchronized Server duplicate(Server from, String name, String backup) throws IOException {
        if (closing) throw new IllegalArgumentException("O daemon está desligando.");
        backups.checkCopy(from, backup);
        Definition one = from.read(definition -> GSON.fromJson(GSON.toJson(definition), Definition.class));
        one.name = checkName(name, null);
        one.copy = new Definition.Copy(from.id, backup);
        one.origin = null;
        one.undo = one.error = "";
        one.wanted = one.paused = false;
        one.schedules.clear();
        one.extra.clear();
        one.port = freePort(0, one.internal, Set.of());
        Server server = add(one);
        server.install(false);
        return server;
    }

    /** Those of a repository, all or none. @param bodies as those of create, by where each one comes from */
    synchronized List<Server> create(Map<Definition.Origin, JsonObject> bodies) throws IOException {
        List<Server> made = new ArrayList<>();
        try {
            for (Map.Entry<Definition.Origin, JsonObject> each : bodies.entrySet()) made.add(add(each.getValue(), null, each.getKey()));
        } catch (IOException | RuntimeException e) {
            for (Server server : made) drop(server);
            throw e;
        }
        List<JsonObject> given = List.copyOf(bodies.values());
        for (int i = 0; i < made.size(); i++) made.get(i).install(starts(given.get(i)));
        return made;
    }

    private static boolean starts(JsonObject body) {
        return !body.has("start") || body.get("start").getAsBoolean();
    }

    /** Of one that never came to be. */
    private void drop(Server server) throws IOException {
        all.remove(server.id);
        Folder.erase(server.folder.root);
        Files.deleteIfExists(data.resolve("servers").resolve(server.id + ".json"));
    }

    private Server add(JsonObject body, Modpacks.Choice pack, Definition.Origin origin) throws IOException {
        Modpacks.Choice chosen = body.has("brought") ? null : pack;
        List<String> notes = List.of();
        if (closing) throw new IllegalArgumentException("O daemon está desligando.");
        Definition one = new Definition();
        one.name = checkName(body.get("name").getAsString(), null);
        one.software = chosen == null ? body.get("software").getAsString() : chosen.software();
        Software program = software(one.software);
        boolean custom = one.software.equals("custom");
        one.version = custom ? "" : chosen == null ? body.get("version").getAsString() : chosen.version();
        if (chosen != null) one.pack = chosen.pack();
        if (!custom && !program.catalog().versions().contains(one.version)) throw Software.missing(program.name(), one.version);
        one.memory = body.get("memory").getAsInt();
        checkMemory(one.memory, program.isProxy(), 17);
        one.java = checkJava(body.has("java") ? body.get("java").getAsInt() : 0);
        one.internal = body.has("internal") && body.get("internal").getAsBoolean();
        one.port = body.has("port") ? checkPort(body.get("port").getAsInt(), one.internal, null) : nextPort();
        if (!program.isProxy()) {
            if (!body.has("eula") || !body.get("eula").getAsBoolean()) throw new IllegalArgumentException("Aceite a EULA do Minecraft para criar o servidor.");
            one.eulaBy = body.has("user") ? body.get("user").getAsString() : "";
            one.eulaAt = System.currentTimeMillis();
        }
        if (body.has("brought")) {
            notes = imports.choose(one, body, pack, wanted -> {
                List<Integer> taken = taken(null);
                JsonArray extra = new JsonArray();
                for (Definition.Extra each : wanted) {
                    JsonObject port = new JsonObject();
                    port.addProperty("port", each.port() != one.port && ports.all().contains(each.port()) && !taken.contains(each.port()) ? each.port() : 0);
                    port.addProperty("use", each.use());
                    extra.add(port);
                }
                return one.extra = checkExtra(extra, one.port, null);
            });
        }
        if (body.has("backup") && body.get("backup").getAsBoolean()) one.schedules.add(Agenda.daily(one.schedules, all.values()));
        if (origin != null) {
            one.origin = origin;
            one.flags = origin.wish().flags();
            one.again = origin.wish().again();
            one.environment = new LinkedHashMap<>(origin.wish().variables());
        }
        Server server = add(one);
        notes.forEach(server::say);
        return server;
    }

    /** With an id, a user and a folder of its own. */
    private Server add(Definition one) throws IOException {
        one.created = System.currentTimeMillis();
        one.id = newId();
        one.user = all.values().stream().mapToInt(server -> server.read(other -> other.user)).max().orElse(Identity.FIRST - 1) + 1;
        Server server = join(one);
        try {
            server.folder.create();
            save(one);
        } catch (IOException | RuntimeException e) {
            drop(server);
            throw e;
        }
        return server;
    }

    private String newId() {
        SecureRandom random = new SecureRandom();
        while (true) {
            StringBuilder id = new StringBuilder();
            for (int i = 0; i < 8; i++) id.append(LETTERS.charAt(random.nextInt(i == 0 ? 26 : LETTERS.length())));
            if (!all.containsKey(id.toString()) && !Files.exists(data.resolve("files").resolve(id.toString())) && !Files.exists(data.resolve("backups").resolve(id.toString()))) return id.toString();
        }
    }

    private String checkName(String given, Server own) {
        String name = given.replaceAll("\\p{Cntrl}", " ").strip();
        if (name.isEmpty()) throw new IllegalArgumentException("Dê um nome ao servidor.");
        if (name.length() > LONGEST_NAME) throw new IllegalArgumentException("O nome passa de " + LONGEST_NAME + " letras.");
        if (isTaken(name, own)) throw new IllegalArgumentException("Já existe um servidor com esse nome.");
        return name;
    }

    private int checkJava(int java) {
        if (java != 0 && !javas.has(java)) throw new IllegalArgumentException("O Java " + java + " não está nesta máquina.");
        return java;
    }

    private List<Integer> taken(Server except) {
        return all.values().stream().filter(server -> server != except).flatMap(server -> server.read(one -> Stream.concat(Stream.of(one.port), one.extra.stream().map(Definition.Extra::port)).toList()).stream()).toList();
    }

    private int nextPort() {
        List<Integer> taken = taken(null);
        for (int port : ports.all()) if (!taken.contains(port)) return port;
        throw new IllegalArgumentException("As portas acabaram: são " + ports.all().size() + ". Apague um servidor ou aumente PORTS.");
    }

    /** The one asked for, or the next that somebody can have. @param others of who comes together */
    synchronized int freePort(int wanted, boolean internal, Set<Integer> others) {
        List<Integer> taken = taken(null);
        if (wanted > 0 && !taken.contains(wanted) && (internal ? wanted >= 1024 && wanted != ports.own() : ports.all().contains(wanted))) return wanted;
        if (!internal) return ports.all().stream().filter(port -> !taken.contains(port) && !others.contains(port)).findFirst().orElseThrow(() -> new IllegalArgumentException("As portas acabaram: são " + ports.all().size() + ". Apague um servidor ou aumente PORTS."));
        int port = Math.max(wanted, 25601);
        while (taken.contains(port) || others.contains(port) || port == ports.own() || ports.all().contains(port)) port++;
        return port;
    }

    /** What the button does about why it doesn't start, with what it changes to. Null if there is nothing to press. */
    synchronized JsonObject fix(Server server, Causes.Cause cause) {
        if (cause == null || cause.fix() == null) return null;
        JsonObject json = new JsonObject();
        json.addProperty("kind", cause.fix().name());
        Definition one = server.read(definition -> definition);
        switch (cause.fix()) {
            case JAVA -> {
                Integer java = cause.least() + cause.most() > 0 ? javas.between(cause.least(), cause.most()) : one.needs > 0 ? javas.between(one.needs, 0) : null;
                if (java == null || java == one.java || one.java == 0 && java.equals(javas.between(Math.max(one.needs, 1), 0))) return null;
                json.addProperty("java", java);
            }
            case MEMORY -> {
                int more = (one.memory * 3 / 2 + 511) / 512 * 512, room = room(server);
                while (room >= 0 && more > one.memory && Server.reserve(more, one.needs) > room) more -= 512;
                if (more > one.memory) json.addProperty("memory", more);
            }
            case PORT -> {
                List<Integer> taken = taken(null);
                Stream<Integer> all = one.internal ? Stream.iterate(25601, port -> port < 26000, port -> port + 1).filter(port -> !ports.all().contains(port) && port != ports.own()) : ports.all().stream();
                Integer port = all.filter(each -> !taken.contains(each) && isFree(each)).findFirst().orElse(null);
                if (port == null) return null;
                json.addProperty("port", port);
            }
            case PROGRAM -> {
                if (one.software.equals("custom")) return null;
            }
            case FLAGS -> {
                if (one.flags.isBlank()) return null;
            }
            default -> {
            }
        }
        return json;
    }

    /** If no program of the machine is on it. */
    private static boolean isFree(int port) {
        try (ServerSocket socket = new ServerSocket(port)) {
            return true;
        } catch (IOException e) {
            return false;
        }
    }

    /** The one asked for, or with a number after it. */
    synchronized String freeName(String wanted) {
        String name = wanted;
        for (int i = 2; isTaken(name, null); i++) name = (wanted.length() > LONGEST_NAME - 4 ? wanted.substring(0, LONGEST_NAME - 4) : wanted) + " " + i;
        return name;
    }

    private boolean isTaken(String name, Server own) {
        return all.values().stream().anyMatch(server -> server != own && server.name().equalsIgnoreCase(name));
    }

    private int checkPort(int port, boolean internal, Server own) {
        if (internal ? port < 1024 || port > 65535 || port == ports.own() : !ports.all().contains(port)) {
            throw new IllegalArgumentException(internal ? "Escolha uma porta de 1024 a 65535." : "Esta porta não é aberta para fora. As que são: " + ports + ".");
        }
        if (taken(own).contains(port)) throw new IllegalArgumentException("A porta " + port + " é de outro servidor.");
        return port;
    }

    /** Only what comes in the request changes. */
    synchronized void change(Server server, JsonObject body) throws IOException {
        String name = body.has("name") ? checkName(body.get("name").getAsString(), server) : null;
        Integer megabytes = body.has("memory") ? body.get("memory").getAsInt() : null;
        if (megabytes != null) checkMemory(megabytes, software(server.read(one -> one.software)).isProxy(), server.read(one -> one.needs));
        Integer java = body.has("java") ? checkJava(body.get("java").getAsInt()) : null;
        Boolean internal = body.has("internal") ? body.get("internal").getAsBoolean() : null;
        boolean inside = internal == null ? server.read(one -> one.internal) : internal;
        Integer port = body.has("port") || internal != null ? checkPort(body.has("port") ? body.get("port").getAsInt() : server.read(one -> one.port), inside, server) : null;
        int main = port == null ? server.read(one -> one.port) : port;
        List<Definition.Extra> extra = body.has("extra") ? checkExtra(body.getAsJsonArray("extra"), main, server) : null;
        if (extra == null && server.read(one -> one.extra.stream().anyMatch(each -> each.port() == main))) throw new IllegalArgumentException("A porta " + main + " já é uma das extras deste servidor.");
        Boolean again = body.has("again") ? body.get("again").getAsBoolean() : null;
        String flags = body.has("flags") ? checkFlags(body.get("flags").getAsString()) : null;
        Map<String, String> environment = body.has("environment") ? checkEnvironment(body.getAsJsonObject("environment")) : null;
        server.change(one -> {
            if (name != null) one.name = name;
            if (megabytes != null) one.memory = megabytes;
            if (java != null) one.java = java;
            if (internal != null) one.internal = internal;
            if (port != null) one.port = port;
            if (extra != null) one.extra = extra;
            if (flags != null) one.flags = flags;
            if (again != null) one.again = again;
            if (environment != null) one.environment = environment;
        });
    }

    /** @param main the one of the game. One without a number is the next that is free */
    private List<Definition.Extra> checkExtra(JsonArray given, int main, Server own) {
        if (given.size() > MOST_EXTRA) throw new IllegalArgumentException("São " + MOST_EXTRA + " portas extras no máximo.");
        List<Integer> wanted = given.asList().stream().map(each -> each.getAsJsonObject().get("port").getAsInt()).toList(), taken = taken(own);
        List<Definition.Extra> extra = new ArrayList<>();
        Set<Integer> used = new HashSet<>(Set.of(main));
        for (int i = 0; i < wanted.size(); i++) {
            String use = given.get(i).getAsJsonObject().get("use").getAsString().replaceAll("\\p{Cntrl}", " ").strip();
            if (use.length() > LONGEST_NAME) throw new IllegalArgumentException("O nome de uma porta passa de " + LONGEST_NAME + " letras.");
            int port = wanted.get(i) != 0 ? checkPort(wanted.get(i), false, own) : ports.all().stream().filter(one -> !taken.contains(one) && !used.contains(one) && !wanted.contains(one)).findFirst().orElseThrow(() -> new IllegalArgumentException("Não sobra nenhuma porta: são " + ports.all().size() + ". Aumente PORTS."));
            if (!used.add(port)) throw new IllegalArgumentException("A porta " + port + " está duas vezes neste servidor.");
            extra.add(new Definition.Extra(port, use));
        }
        return extra;
    }

    static String checkFlags(String given) {
        String flags = given.strip().replaceAll("\\s+", " ");
        if (flags.isEmpty()) return "";
        if (flags.length() > 2000) throw new IllegalArgumentException("São opções demais.");
        for (String flag : flags.split(" ")) {
            if (!flag.startsWith("-") || flag.equals("-jar") || flag.equals("-cp") || flag.startsWith("-classpath")) throw new IllegalArgumentException("Isto não é uma opção do Java: " + flag);
            if (flag.startsWith("-Xmx") || flag.startsWith("-Xms")) throw new IllegalArgumentException("A memória RAM se escolhe no campo dela, e não com " + flag.substring(0, 4) + ".");
        }
        return flags;
    }

    static Map<String, String> checkEnvironment(JsonObject given) {
        Map<String, String> environment = new LinkedHashMap<>();
        if (given.size() > MOST_VARIABLES) throw new IllegalArgumentException("São variáveis demais.");
        given.asMap().forEach((name, value) -> {
            if (!name.matches(VARIABLE)) throw new IllegalArgumentException("Esse nome não vale para uma variável: " + name);
            String text = value.getAsString();
            if (text.length() > LONGEST_VARIABLE || text.indexOf('\0') >= 0) throw new IllegalArgumentException("O valor de " + name + " é grande demais.");
            environment.put(name, text);
        });
        return environment;
    }

    /** With its files and its backups. */
    synchronized void delete(Server server) throws IOException, InterruptedException {
        if (server.busy() != null) throw new IllegalArgumentException(server.busy() + ". Espere acabar.");
        server.change(one -> one.wanted = false);
        server.vanish();
        all.remove(server.id);
        Folder.erase(server.folder.root);
        Folder.erase(backups(server));
        Files.deleteIfExists(data.resolve("logs").resolve(server.id + ".log"));
        Files.deleteIfExists(placed(server.id));
        exports.drop(server);
        Files.deleteIfExists(data.resolve("servers").resolve(server.id + ".json")); //last, so that it can be tried again if something fails before
        usage.forgetAll(server.id);
        try {
            packs.sweep();
            Definition.Brought brought = server.read(one -> one.brought);
            if (brought != null) imports.drop(brought.id());
        } catch (IOException e) { //the server is already gone, and they are looked at again when another one is sent
            System.err.println("Sobrou um arquivo sem servidor: " + e.getMessage());
        }
    }
}
