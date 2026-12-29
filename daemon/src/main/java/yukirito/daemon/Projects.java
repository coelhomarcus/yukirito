package yukirito.daemon;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParseException;

import java.io.IOException;
import java.io.InputStream;
import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.StandardCharsets;
import java.nio.file.DirectoryStream;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.TreeSet;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Consumer;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** The repositories whose servers are here. Each one has a yukirito.json, which says what its servers are, and brings them to a newer version when somebody asks. */
final class Projects {

    /** What is kept of one, in data/projects. */
    private static final class Project {
        String id, repository, name;
        /** Empty to follow the releases. */
        String branch = "";
        /** With the ones that were made up. Those of a single server have its key before: lobby/NAME. */
        Map<String, String> variables = new LinkedHashMap<>();
        long created;
    }

    /** One, and what is only known while the daemon is on. Whoever reads or changes it holds its lock. */
    private static final class Live {
        final Project project;
        /** Newest first, as of the last time somebody looked. */
        List<GitHub.Version> versions = List.of();
        long looked;
        /** Why it couldn't look, and why the last update didn't end well. */
        String silent = "", error = "";
        /** What is being done now, null if nothing. */
        String doing;
        /** If the plan is being made, and if whoever asked for it gave up in the meantime. */
        boolean preparing, unwanted;
        Plan plan;

        Live(Project project) {
            this.project = project;
        }
    }

    /**
     * What an update would do, with everything already here.
     *
     * @param place the folder of the daemon with the files, erased with it
     * @param variables those of the project, with the new ones
     * @param asked the new ones that somebody has to fill in first: with any, there is nothing else here
     * @param left the servers that the new version no longer has
     */
    private record Plan(GitHub.Version version, Path place, Map<String, String> variables, Map<String, String> asked, List<Change> changes, List<String> left) {
    }

    /** @param tree its files in the new version, ready @param sums of them @param merge what would happen to the files */
    private record Change(Server server, Manifest.One one, Definition.Wish wish, Path tree, Map<String, String> sums, Merge merge) {

        boolean isProgram() {
            return !server.read(now -> now.version).equals(one.version());
        }

        boolean isWish() {
            return server.read(now -> !wish.equals(now.origin.wish()));
        }
    }

    /** A version of a repository while somebody uses it, so that several servers bring it only once. */
    private final class Source implements AutoCloseable {
        private final String repository;
        private final GitHub.Version version;
        private int users;
        private Manifest manifest;
        private Path archive, root;

        private Source(String repository, GitHub.Version version) {
            this.repository = repository;
            this.version = version;
        }

        synchronized Manifest manifest() throws IOException {
            if (manifest == null) manifest = github.manifest(repository, version);
            return manifest;
        }

        /** The folder with all that is in the repository. */
        synchronized Path root(Software.Workshop workshop) throws IOException {
            if (root != null) return root;
            workshop.say("Baixando o repositório " + repository + ", " + version.label() + "...");
            Path file = temporary(), opened = temporary();
            try {
                github.archive(repository, version, file, workshop::downloading);
                Files.createDirectory(opened);
                try (InputStream input = Files.newInputStream(file)) {
                    Zips.extract(input, opened, Zips.Limits.of(opened));
                }
                try (DirectoryStream<Path> all = Files.newDirectoryStream(opened)) {
                    for (Path each : all) if (Files.isDirectory(each, LinkOption.NOFOLLOW_LINKS)) {
                        archive = opened;
                        return root = each;
                    }
                }
                throw new IOException("o repositório veio vazio");
            } finally {
                Files.deleteIfExists(file);
                if (root == null) Folder.erase(opened);
            }
        }

        @Override
        public void close() throws IOException {
            synchronized (sources) {
                if (--users > 0) return;
                sources.remove(repository + " " + version.id());
            }
            if (archive != null) Folder.erase(archive);
        }
    }

    private static final Gson GSON = new GsonBuilder().setPrettyPrinting().disableHtmlEscaping().create();
    private static final String ID = "[a-z][a-z0-9]{7}", LETTERS = "abcdefghijklmnopqrstuvwxyz0123456789";
    private static final Pattern PLACE = Pattern.compile("\\$?\\$\\{([A-Za-z0-9_.-]{1,100})}");
    /** Of the repository itself, and of no use in the folder of a server. */
    private static final Set<String> NOT_OURS = Set.of(Manifest.FILE, ".git", ".github", ".gitignore", ".gitattributes");
    private static final String POINTER = "version https://git-lfs.github.com/";
    private static final int LARGEST_FILLED = 2 << 20, MOST_TOLD = 30;
    private static final long LOOK_EVERY = 15 * 60_000, PATIENCE = 2 * 60_000;

    private final Servers servers;
    private final Backups backups;
    private final Upgrades upgrades;
    private final GitHub github;
    private final Map<String, Live> all = new ConcurrentHashMap<>();
    private final Map<String, Source> sources = new HashMap<>();
    /** Of the versions that were already read, which never change. */
    private final Map<String, Manifest> manifests = new ConcurrentHashMap<>();

    Projects(Servers servers, Backups backups, Upgrades upgrades, GitHub github) throws IOException {
        this.servers = servers;
        this.backups = backups;
        this.upgrades = upgrades;
        this.github = github;
        servers.projects(this);
        try (DirectoryStream<Path> files = Files.newDirectoryStream(servers.data().resolve("projects"), "*.json")) {
            for (Path file : files) {
                try {
                    Project project = GSON.fromJson(Files.readString(file), Project.class);
                    if (project == null || project.id == null || !file.getFileName().toString().equals(project.id + ".json")) throw new JsonParseException("não é de um repositório");
                    all.put(project.id, new Live(project));
                } catch (JsonParseException e) {
                    System.err.println("O arquivo " + file.getFileName() + " foi deixado de lado: " + e.getMessage());
                }
            }
        }
    }

    /** Looks for new versions from time to time. Nothing changes by itself. */
    void start() {
        Thread.ofPlatform().daemon().name("repositorios").start(() -> {
            try {
                while (true) {
                    for (Live live : all.values()) look(live);
                    Thread.sleep(LOOK_EVERY);
                }
            } catch (InterruptedException ignored) {
            }
        });
    }

    private Live get(String id) {
        Live live = id.matches(ID) ? all.get(id) : null;
        if (live == null) throw new IllegalArgumentException("Este repositório não está mais aqui.");
        return live;
    }

    private List<Live> sorted() {
        return all.values().stream().sorted(Comparator.comparingLong(live -> live.project.created)).toList();
    }

    private Path file(Project project) {
        return servers.data().resolve("projects").resolve(project.id + ".json");
    }

    /** It has passwords, so nobody else reads it. */
    private void save(Project project) throws IOException {
        Path file = file(project), fresh = file.resolveSibling(project.id + ".novo");
        Files.writeString(fresh, GSON.toJson(project));
        Identity.permit(fresh, "rw-------");
        Files.move(fresh, file, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
    }

    private Path temporary() {
        return servers.temporary().resolve(UUID.randomUUID().toString());
    }

    private static String random(int length) {
        return new SecureRandom().ints(length, 0, LETTERS.length()).collect(StringBuilder::new, (text, at) -> text.append(LETTERS.charAt(at)), StringBuilder::append).toString();
    }

    private Source source(String repository, GitHub.Version version) {
        synchronized (sources) {
            Source source = sources.computeIfAbsent(repository + " " + version.id(), key -> new Source(repository, version));
            source.users++;
            return source;
        }
    }

    private Manifest manifest(String repository, GitHub.Version version) throws IOException {
        String key = repository + " " + version.id();
        Manifest known = manifests.get(key);
        if (known != null) return known;
        Manifest fresh = github.manifest(repository, version);
        if (manifests.size() > 200) manifests.clear();
        manifests.put(key, fresh);
        return fresh;
    }

    // ---- which servers are of it

    /** In the order they were made. */
    private List<Server> own(Project project) {
        return servers.sorted().stream().filter(server -> server.read(one -> one.origin != null && one.origin.project().equals(project.id))).toList();
    }

    private Map<String, Server> byKey(Project project) {
        Map<String, Server> found = new LinkedHashMap<>();
        for (Server server : own(project)) found.putIfAbsent(server.read(one -> one.origin.key()), server);
        return found;
    }

    /** The newest version that one of its servers has, or null if it isn't among the known ones. */
    private GitHub.Version current(Live live) {
        Set<String> had = new HashSet<>();
        for (Server server : own(live.project)) had.add(server.read(one -> one.origin.version()));
        return live.versions.stream().filter(one -> had.contains(one.id())).findFirst().orElse(null);
    }

    /** The one to go to: the newest that its author says is finished, or any for who already has one that isn't. */
    private static GitHub.Version newest(List<GitHub.Version> versions, GitHub.Version now) {
        return versions.stream().filter(one -> !one.early() || now != null && now.early()).findFirst().orElse(versions.isEmpty() ? null : versions.getFirst());
    }

    /** Null if there is nothing newer. */
    private GitHub.Version next(Live live) {
        GitHub.Version now = current(live), newest = newest(live.versions, now);
        Manifest manifest = newest == null ? null : manifests.get(live.project.repository + " " + newest.id());
        List<Server> own = own(live.project).stream().filter(server -> manifest == null || manifest.servers().stream().anyMatch(one -> one.key().equals(server.read(definition -> definition.origin.key())))).toList(); //one that left the file has nowhere to go
        if (own.isEmpty() || newest == null || now != null && newest.at() < now.at()) return null;
        return own.stream().allMatch(server -> server.read(one -> one.origin.version().equals(newest.id()))) ? null : newest;
    }

    private void look(Live live) {
        try {
            List<GitHub.Version> versions = github.versions(live.project.repository, live.project.branch);
            synchronized (live) {
                live.versions = versions;
            }
            GitHub.Version now = current(live), newest = newest(versions, now);
            for (GitHub.Version one : new GitHub.Version[]{now, newest}) {
                try {
                    if (one != null) manifest(live.project.repository, one);
                } catch (IllegalArgumentException ignored) { //told to who tries to go to it
                }
            }
            synchronized (live) {
                live.silent = "";
            }
        } catch (IOException | RuntimeException e) {
            synchronized (live) {
                live.silent = "Não deu para ver se há versão nova: " + sentence(e.getMessage());
            }
        }
        synchronized (live) {
            live.looked = System.currentTimeMillis();
        }
    }

    private static String sentence(String text) {
        return text == null ? "algo deu errado." : text.endsWith(".") ? text : text + ".";
    }

    // ---- what the page shows

    /** Only what the page needs all the time: which ones have a newer version. */
    JsonArray summary() {
        JsonArray list = new JsonArray();
        for (Live live : sorted()) {
            JsonObject json = new JsonObject();
            json.addProperty("id", live.project.id);
            json.addProperty("name", live.project.name);
            synchronized (live) {
                GitHub.Version next = next(live);
                if (next != null) json.addProperty("next", next.label());
                if (live.doing != null) json.addProperty("doing", live.doing);
                else if (!live.error.isEmpty()) json.addProperty("error", live.error);
            }
            list.add(json);
        }
        return list;
    }

    JsonObject list() {
        JsonArray list = new JsonArray();
        for (Live live : sorted()) list.add(describe(live));
        JsonObject answer = new JsonObject();
        answer.add("projects", list);
        return answer;
    }

    private JsonObject describe(Live live) {
        Project project = live.project;
        JsonObject json = new JsonObject();
        json.addProperty("id", project.id);
        json.addProperty("name", project.name);
        json.addProperty("repository", project.repository);
        json.addProperty("branch", project.branch);
        GitHub.Version now;
        synchronized (live) {
            now = current(live);
            GitHub.Version next = next(live);
            if (now != null) json.add("now", tell(now));
            if (next != null) json.add("next", tell(next));
            json.addProperty("looked", live.looked);
            if (!live.silent.isEmpty()) json.addProperty("silent", live.silent);
            if (!live.error.isEmpty()) json.addProperty("error", live.error);
            if (live.doing != null) json.addProperty("doing", live.doing);
            if (live.plan != null) json.add("plan", tell(live.plan));
        }
        JsonArray own = new JsonArray();
        for (Server server : own(project)) {
            JsonObject one = new JsonObject();
            one.addProperty("id", server.id);
            server.read(definition -> {
                one.addProperty("version", definition.origin.version());
                one.addProperty("label", definition.origin.label());
                return null;
            });
            own.add(one);
        }
        json.add("servers", own);
        Manifest known = now == null ? null : manifests.get(project.repository + " " + now.id());
        JsonArray missing = new JsonArray();
        if (known != null) {
            Set<String> keys = byKey(project).keySet();
            for (Manifest.One one : known.servers()) if (!keys.contains(one.key())) missing.add(one.key());
        }
        json.add("missing", missing);
        return json;
    }

    private static JsonObject tell(GitHub.Version version) {
        JsonObject json = new JsonObject();
        json.addProperty("id", version.id());
        json.addProperty("label", version.label());
        json.addProperty("notes", version.notes());
        json.addProperty("at", version.at());
        if (version.early()) json.addProperty("early", true);
        return json;
    }

    private static JsonArray tell(List<String> texts) {
        JsonArray list = new JsonArray();
        texts.forEach(list::add);
        return list;
    }

    private static JsonObject tell(Plan plan) {
        JsonObject json = new JsonObject(), asked = new JsonObject();
        json.add("version", tell(plan.version));
        plan.asked.forEach(asked::addProperty);
        json.add("asked", asked);
        JsonArray changes = new JsonArray();
        for (Change change : plan.changes) {
            JsonObject one = new JsonObject();
            one.addProperty("server", change.server.id);
            one.add("put", tell(change.merge.put()));
            one.add("both", tell(change.merge.both()));
            one.add("gone", tell(change.merge.gone()));
            if (change.isProgram()) one.addProperty("program", change.one.version());
            if (change.isWish()) one.addProperty("start", true);
            changes.add(one);
        }
        json.add("changes", changes);
        json.add("left", tell(plan.left));
        return json;
    }

    // ---- looking at one before having it

    /** @param branch null to choose by itself: the releases if there is any, or else the main branch @param version empty for the newest */
    JsonObject preview(String given, String branch, String version) throws IOException {
        GitHub.Repository repository = github.find(GitHub.nameOf(given));
        String follow = branch;
        List<GitHub.Version> versions = github.versions(repository.name(), follow == null ? "" : follow);
        if (follow == null) {
            follow = "";
            if (versions.isEmpty()) versions = github.versions(repository.name(), follow = repository.branch());
        }
        JsonObject answer = new JsonObject();
        answer.addProperty("repository", repository.name());
        answer.addProperty("description", repository.description());
        answer.addProperty("private", repository.isPrivate());
        answer.addProperty("main", repository.branch());
        answer.addProperty("branch", follow);
        JsonArray list = new JsonArray();
        versions.forEach(one -> list.add(tell(one)));
        answer.add("versions", list);
        GitHub.Version chosen = version.isEmpty() ? newest(versions, null) : versions.stream().filter(one -> one.id().equals(version)).findFirst().orElse(null);
        if (chosen == null) {
            answer.addProperty("problem", follow.isEmpty() ? "Este repositório ainda não publicou nenhuma versão, em Releases." : "Esta branch está vazia.");
            return answer;
        }
        answer.addProperty("version", chosen.id());
        try {
            Manifest manifest = manifest(repository.name(), chosen);
            check(manifest, chosen, follow);
            answer.addProperty("name", manifest.name().isEmpty() ? repository.name().split("/")[1] : manifest.name());
            answer.add("servers", tell(manifest, manifest.servers()));
            answer.add("asked", asked(manifest, manifest.servers()));
        } catch (IllegalArgumentException e) {
            answer.addProperty("problem", e.getMessage());
        }
        return answer;
    }

    /** What can already be known to be wrong, before anything is downloaded. */
    private void check(Manifest manifest, GitHub.Version version, String branch) throws IOException {
        for (Manifest.One one : manifest.servers()) {
            Software software = servers.software().get(one.software());
            if (software == null) throw new IllegalArgumentException("O " + Manifest.FILE + " pede um programa que não existe aqui, " + one.software() + ", em servers." + one.key() + ". Os que existem: " + String.join(", ", servers.software().keySet()) + ".");
            if (!one.version().isEmpty() && !software.catalog().versions().contains(one.version())) throw Software.missing(software.name(), one.version());
            for (String from : one.files()) {
                if (!from.startsWith(Manifest.RELEASE)) continue;
                String name = from.substring(Manifest.RELEASE.length());
                if (!branch.isEmpty()) throw new IllegalArgumentException("O servidor " + one.key() + " usa o arquivo " + name + ", que só existe nas versões publicadas em Releases. Siga elas em vez da branch.");
                if (version.assets().stream().noneMatch(asset -> asset.name().equals(name))) throw new IllegalArgumentException("A versão " + version.label() + " não tem o arquivo " + name + ", que o servidor " + one.key() + " usa.");
            }
            Set<String> names = new HashSet<>(manifest.variables().keySet());
            names.addAll(one.variables().keySet());
            if (names.size() > Servers.MOST_VARIABLES) throw new IllegalArgumentException("O servidor " + one.key() + " tem variáveis demais.");
        }
    }

    private JsonArray tell(Manifest manifest, List<Manifest.One> chosen) {
        JsonArray list = new JsonArray();
        Set<Integer> ports = new HashSet<>();
        for (Manifest.One one : chosen) {
            Software software = servers.software(one.software());
            JsonObject json = new JsonObject();
            json.addProperty("key", one.key());
            json.addProperty("name", servers.freeName(one.name()));
            json.addProperty("software", one.software());
            json.addProperty("program", software.name());
            if (software.isProxy()) json.addProperty("proxy", true);
            json.addProperty("version", one.version());
            json.addProperty("memory", one.memory());
            json.addProperty("internal", one.internal());
            Set<Integer> others = new HashSet<>(ports);
            manifest.servers().forEach(other -> { if (other != one) others.add(other.port()); });
            int port = servers.freePort(one.port(), one.internal(), others);
            ports.add(port);
            json.addProperty("port", port);
            if (one.port() > 0 && port != one.port()) json.addProperty("wanted", one.port()); //taken, or not open
            list.add(json);
        }
        return list;
    }

    /** What has to be filled in, by the name that is kept in the project. */
    private static JsonArray asked(Manifest manifest, List<Manifest.One> chosen) {
        JsonArray list = new JsonArray();
        each(manifest, chosen, (name, variable) -> {
            if (variable.question() == null) return;
            JsonObject json = new JsonObject();
            json.addProperty("name", name);
            json.addProperty("question", variable.question());
            list.add(json);
        });
        return list;
    }

    private interface Told {
        void at(String name, Manifest.Variable variable);
    }

    private static void each(Manifest manifest, List<Manifest.One> chosen, Told told) {
        manifest.variables().forEach(told::at);
        for (Manifest.One one : chosen) one.variables().forEach((name, variable) -> told.at(one.key() + "/" + name, variable));
    }

    /** The ones still without a value get one: made up, or from what was filled in. @return the questions still to be answered */
    private static Map<String, String> settle(Manifest manifest, List<Manifest.One> chosen, Map<String, String> values, Map<String, String> given) {
        Map<String, String> left = new LinkedHashMap<>();
        each(manifest, chosen, (name, variable) -> {
            if (variable.value() != null || values.containsKey(name)) return;
            if (variable.length() > 0) values.put(name, random(variable.length()));
            else if (!given.getOrDefault(name, "").isBlank()) values.put(name, checkValue(given.get(name).strip()));
            else left.put(name, variable.question());
        });
        return left;
    }

    private static String checkValue(String value) {
        if (value.length() > Servers.LONGEST_VARIABLE || value.indexOf('\0') >= 0) throw new IllegalArgumentException("Uma das respostas é grande demais.");
        return value;
    }

    private static Definition.Wish wish(Manifest manifest, Manifest.One one, Map<String, String> values) {
        Map<String, String> variables = new LinkedHashMap<>();
        manifest.variables().forEach((name, variable) -> variables.put(name, variable.value() != null ? variable.value() : values.get(name)));
        one.variables().forEach((name, variable) -> variables.put(name, variable.value() != null ? variable.value() : values.get(one.key() + "/" + name)));
        return new Definition.Wish(one.java(), one.flags(), one.again(), variables);
    }

    private static Map<String, String> texts(JsonObject body, String field) {
        Map<String, String> all = new HashMap<>();
        if (body.has(field)) body.getAsJsonObject(field).asMap().forEach((name, value) -> all.put(name, value.getAsString()));
        return all;
    }

    // ---- making its servers

    /** @param body what was chosen of each server, by its key: name, memory and port. One that isn't there isn't made */
    synchronized JsonObject create(JsonObject body) throws IOException {
        String repository = github.find(GitHub.nameOf(body.get("repository").getAsString())).name(), branch = body.get("branch").getAsString(), wanted = body.get("version").getAsString();
        List<GitHub.Version> versions = github.versions(repository, branch);
        GitHub.Version version = versions.stream().filter(one -> one.id().equals(wanted)).findFirst().orElseThrow(() -> new IllegalArgumentException("Esta versão não está mais no GitHub. Escolha outra."));
        Manifest manifest = manifest(repository, version);
        check(manifest, version, branch);
        Project project = new Project();
        do project.id = "p" + random(7);
        while (all.containsKey(project.id));
        project.repository = repository;
        project.branch = branch;
        project.name = manifest.name().isEmpty() ? repository.split("/")[1] : manifest.name();
        project.created = System.currentTimeMillis();
        Live live = new Live(project);
        live.versions = versions;
        live.looked = System.currentTimeMillis();
        make(live, manifest, version, body);
        JsonObject answer = new JsonObject();
        answer.addProperty("id", project.id);
        answer.addProperty("name", project.name);
        answer.addProperty("version", version.label());
        return answer;
    }

    /** Those that its version has and nobody made here. */
    JsonObject absent(String id) throws IOException {
        Live live = get(id);
        GitHub.Version now = now(live);
        Manifest manifest = manifest(live.project.repository, now);
        List<Manifest.One> missing = missing(live, manifest);
        JsonObject answer = new JsonObject();
        answer.add("servers", tell(manifest, missing));
        JsonArray asked = new JsonArray();
        for (JsonElement each : asked(manifest, missing)) if (!live.project.variables.containsKey(each.getAsJsonObject().get("name").getAsString())) asked.add(each);
        answer.add("asked", asked);
        answer.addProperty("version", now.label());
        return answer;
    }

    synchronized void more(String id, JsonObject body) throws IOException {
        Live live = get(id);
        synchronized (live) {
            if (live.doing != null) throw new IllegalArgumentException(live.doing + ". Espere acabar.");
        }
        GitHub.Version now = now(live);
        Manifest manifest = manifest(live.project.repository, now);
        check(manifest, now, live.project.branch);
        make(live, manifest, now, body);
    }

    private GitHub.Version now(Live live) {
        synchronized (live) {
            GitHub.Version now = current(live), any = now != null ? now : newest(live.versions, null);
            if (any == null) throw new IllegalArgumentException("Ainda não deu para ver as versões deste repositório.");
            return any;
        }
    }

    private List<Manifest.One> missing(Live live, Manifest manifest) {
        Set<String> keys = byKey(live.project).keySet();
        return manifest.servers().stream().filter(one -> !keys.contains(one.key())).toList();
    }

    private void make(Live live, Manifest manifest, GitHub.Version version, JsonObject body) throws IOException {
        Project project = live.project;
        JsonObject given = body.getAsJsonObject("servers");
        List<Manifest.One> chosen = missing(live, manifest).stream().filter(one -> given.has(one.key())).toList();
        if (chosen.isEmpty()) throw new IllegalArgumentException("Escolha pelo menos um servidor.");
        Map<String, String> before = new LinkedHashMap<>(project.variables), values = new LinkedHashMap<>(before);
        Map<String, String> left = settle(manifest, chosen, values, texts(body, "variables"));
        if (!left.isEmpty()) throw new IllegalArgumentException("Falta responder: " + String.join(", ", left.values()) + ".");
        Map<Definition.Origin, JsonObject> bodies = new LinkedHashMap<>();
        for (Manifest.One one : chosen) {
            JsonObject own = given.getAsJsonObject(one.key()), full = new JsonObject();
            for (String field : List.of("name", "memory", "port")) full.add(field, own.get(field));
            for (String field : List.of("eula", "user", "start")) if (body.has(field)) full.add(field, body.get(field));
            full.addProperty("software", one.software());
            full.addProperty("version", one.version());
            full.addProperty("internal", one.internal());
            full.addProperty("java", one.java());
            bodies.put(new Definition.Origin(project.id, one.key(), version.id(), version.label(), wish(manifest, one, values), false), full);
        }
        Source source = source(project.repository, version); //kept until all of them have it
        boolean made = false, fresh = !all.containsKey(project.id);
        try {
            project.variables = values;
            save(project);
            all.put(project.id, live);
            List<Server> installing = servers.create(bodies);
            made = true;
            Thread.startVirtualThread(() -> {
                try (source) {
                    while (!servers.isClosing() && installing.stream().anyMatch(server -> server.read(one -> one.install) == Definition.Install.INSTALLING)) Thread.sleep(500);
                } catch (IOException e) {
                    System.err.println("Sobrou uma pasta temporária: " + e.getMessage());
                } catch (InterruptedException ignored) {
                }
            });
        } finally {
            if (!made) {
                source.close();
                project.variables = before;
                if (fresh) {
                    all.remove(project.id);
                    Files.deleteIfExists(file(project));
                } else {
                    save(project);
                }
            }
        }
    }

    /** Puts the files in the folder of one that was just made. Nothing goes there before all of it came. */
    void install(Server server, Software.Workshop workshop) throws IOException {
        Definition.Origin origin = server.read(one -> one.origin);
        Project project = get(origin.project()).project;
        GitHub.Version version = version(project, origin);
        Path tree = Files.createDirectory(temporary());
        try (Source source = source(project.repository, version)) {
            workshop.say("Instalando " + project.repository + " " + version.label() + ".");
            Manifest.One one = source.manifest().servers().stream().filter(each -> each.key().equals(origin.key())).findFirst().orElseThrow(() -> new IllegalArgumentException("O " + Manifest.FILE + " não tem mais o servidor " + origin.key() + "."));
            bring(source, project, one, server, server.read(now -> Map.copyOf(now.environment)), tree, workshop);
            Map<String, String> sums = sums(tree);
            workshop.folder().merge(tree, "");
            server.placed(new Placed(sums, Map.of(), false));
            server.change(now -> now.origin = new Definition.Origin(origin.project(), origin.key(), origin.version(), origin.label(), origin.wish(), true));
        } finally {
            Folder.erase(tree);
        }
    }

    /** A commit is always there, and a release may have been erased. */
    private GitHub.Version version(Project project, Definition.Origin origin) throws IOException {
        if (!project.branch.isEmpty()) return new GitHub.Version(origin.version(), origin.version(), origin.label(), "", 0, false, List.of());
        return github.versions(project.repository, "").stream().filter(one -> one.id().equals(origin.version())).findFirst()
                .orElseThrow(() -> new IllegalArgumentException("A versão " + origin.label() + " não está mais no GitHub."));
    }

    private static Map<String, String> sums(Path tree) throws IOException {
        Map<String, String> sums = new LinkedHashMap<>();
        for (String path : Merge.files(tree)) sums.put(path, Merge.sum(Merge.at(tree, path)));
        return sums;
    }

    // ---- the files of one server

    /** All its files, as they go to its folder. @param environment the variables it has @param tree an empty folder of the daemon */
    private void bring(Source source, Project project, Manifest.One one, Server server, Map<String, String> environment, Path tree, Software.Workshop workshop) throws IOException {
        for (String from : one.files()) {
            if (from.startsWith(Manifest.RELEASE)) unpack(source, from.substring(Manifest.RELEASE.length()), tree, workshop);
            else copy(source.root(workshop), from, tree);
        }
        for (String path : Merge.files(tree)) {
            Path file = Merge.at(tree, path);
            if (path.endsWith(".jar") && Files.size(file) < 1000 && new String(Files.readAllBytes(file), StandardCharsets.ISO_8859_1).startsWith(POINTER)) {
                throw new IllegalArgumentException("O arquivo " + path + " está no Git LFS, que não funciona aqui. Ponha ele num .zip da versão, em Releases.");
            }
        }
        fill(source, project, one, server, environment, tree);
        //the lines that the panel keeps in them are already as it will write, or they would look like changed by somebody
        boolean game = Files.exists(tree.resolve("server.properties")), velocity = Files.exists(tree.resolve("velocity.toml"));
        if (game || velocity) Properties.listen(new Folder(tree, servers.temporary(), 0), !game, server.read(now -> now.port), server.read(now -> now.internal));
    }

    private void unpack(Source source, String name, Path tree, Software.Workshop workshop) throws IOException {
        GitHub.Asset asset = source.version.assets().stream().filter(one -> one.name().equals(name)).findFirst()
                .orElseThrow(() -> new IllegalArgumentException("A versão " + source.version.label() + " não tem o arquivo " + name + "."));
        Path file = temporary();
        try {
            workshop.say("Baixando " + name + ", " + Math.max(1, asset.size() >> 20) + " MB...");
            github.asset(source.repository, asset, file, workshop::downloading);
            workshop.say(asset.sum() == null ? "Baixado." : "Baixado, com a soma SHA-256 conferida.");
            try (InputStream input = Files.newInputStream(file)) {
                Zips.extract(input, tree, Zips.Limits.of(tree));
            }
        } finally {
            Files.deleteIfExists(file);
        }
    }

    /** @param from a folder of the repository, or empty for all of it */
    private static void copy(Path root, String from, Path tree) throws IOException {
        Path folder = Merge.at(root, from);
        if (!Files.isDirectory(folder, LinkOption.NOFOLLOW_LINKS)) throw new IllegalArgumentException("O repositório não tem a pasta " + from + ".");
        for (String path : Merge.files(folder)) {
            if (from.isEmpty() && NOT_OURS.contains(Folder.parts(path).getFirst())) continue;
            Path target = Merge.at(tree, path);
            Files.createDirectories(target.getParent());
            Files.copy(Merge.at(folder, path), target, StandardCopyOption.REPLACE_EXISTING);
        }
    }

    /** Each ${NAME} of the files that say they have them becomes its value, and ${port.lobby} the port of that server. With two $ it stays as it is, with one of them. */
    private void fill(Source source, Project project, Manifest.One one, Server server, Map<String, String> environment, Path tree) throws IOException {
        if (one.fill().isEmpty()) return;
        Map<String, String> values = new HashMap<>(environment);
        Map<String, Server> made = byKey(project);
        for (Manifest.One other : source.manifest().servers()) {
            Server there = other.key().equals(one.key()) ? server : made.get(other.key());
            int port = there == null ? other.port() : there.read(now -> now.port);
            if (port > 0) values.put("port." + other.key(), String.valueOf(port));
        }
        for (String path : one.fill()) {
            Path file = Merge.at(tree, path);
            if (!Files.isRegularFile(file, LinkOption.NOFOLLOW_LINKS)) throw new IllegalArgumentException("O servidor " + one.key() + " não tem o arquivo " + path + ", que está em \"fill\".");
            if (Files.size(file) > LARGEST_FILLED) throw new IllegalArgumentException("O arquivo " + path + " é grande demais para estar em \"fill\".");
            String text;
            try {
                text = StandardCharsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(Files.readAllBytes(file))).toString();
            } catch (CharacterCodingException e) {
                throw new IllegalArgumentException("O arquivo " + path + ", que está em \"fill\", não é um texto.");
            }
            Files.writeString(file, PLACE.matcher(text).replaceAll(found -> {
                if (found.group().startsWith("$$")) return Matcher.quoteReplacement(found.group().substring(1));
                String value = values.get(found.group(1));
                if (value == null) throw new IllegalArgumentException("O arquivo " + path + " do servidor " + one.key() + " usa " + found.group() + ", que não é uma variável nem a porta de um servidor do " + Manifest.FILE + ".");
                return Matcher.quoteReplacement(value);
            }));
        }
    }

    // ---- a newer version

    /** Asks GitHub again, now. */
    void refresh(String id) {
        look(get(id));
    }

    /** Begins to see what the version would change, and answers at once. Nothing of the servers changes. @param given the answers for its new variables */
    void prepare(String id, String version, Map<String, String> given) {
        Live live = get(id);
        GitHub.Version chosen;
        synchronized (live) {
            chosen = live.versions.stream().filter(one -> one.id().equals(version)).findFirst().orElseThrow(() -> new IllegalArgumentException("Esta versão não está mais no GitHub. Procure de novo."));
            hold(live, "Baixando a " + chosen.label());
            live.error = "";
            live.unwanted = false;
            live.preparing = true;
        }
        Thread.ofVirtual().name("repositorio-" + id).start(() -> {
            Plan plan = null;
            String error = "";
            Path place = temporary();
            try {
                forget(live);
                Files.createDirectory(place);
                plan = plan(live, chosen, given, place);
            } catch (IOException | RuntimeException e) {
                if (!(e instanceof IOException) && !(e instanceof IllegalArgumentException)) e.printStackTrace();
                error = "Nada mudou, porque a " + chosen.label() + " não serve: " + sentence(e.getMessage());
                if (e instanceof IOException) error = "Nada mudou, porque a " + chosen.label() + " não veio inteira: " + sentence(e.getMessage());
                erase(place);
            }
            boolean unwanted;
            synchronized (live) {
                unwanted = live.unwanted;
                live.plan = unwanted ? null : plan;
                live.error = unwanted ? "" : error;
                live.preparing = false;
                live.doing = null;
            }
            if (unwanted) erase(place);
        });
    }

    private static void hold(Live live, String doing) {
        if (live.doing != null) throw new IllegalArgumentException(live.doing + ". Espere acabar.");
        live.doing = doing;
    }

    private static void erase(Path place) {
        try {
            Folder.erase(place);
        } catch (IOException e) {
            System.err.println("Sobrou uma pasta temporária: " + e.getMessage());
        }
    }

    private void forget(Live live) {
        Plan plan;
        synchronized (live) {
            plan = live.plan;
            live.plan = null;
        }
        if (plan != null) erase(plan.place);
    }

    /** Whoever was looking gave up. */
    void dismiss(String id) {
        Live live = get(id);
        synchronized (live) {
            if (live.preparing) { //it is thrown away when it is ready
                live.unwanted = true;
                return;
            }
            if (live.doing != null) throw new IllegalArgumentException(live.doing + ". Espere acabar.");
            live.error = "";
        }
        forget(live);
    }

    private Plan plan(Live live, GitHub.Version version, Map<String, String> given, Path place) throws IOException {
        Project project = live.project;
        Map<String, Server> own = byKey(project);
        try (Source source = source(project.repository, version)) {
            Manifest manifest = manifest(project.repository, version);
            check(manifest, version, project.branch);
            List<Manifest.One> here = manifest.servers().stream().filter(one -> own.containsKey(one.key())).toList();
            Map<String, String> values = new LinkedHashMap<>(project.variables), asked = settle(manifest, here, values, given);
            List<String> left = own.entrySet().stream().filter(each -> here.stream().noneMatch(one -> one.key().equals(each.getKey()))).map(each -> each.getValue().id).toList();
            if (!asked.isEmpty()) return new Plan(version, place, values, asked, List.of(), left);
            List<Change> changes = new ArrayList<>();
            for (Manifest.One one : here) {
                Server server = own.get(one.key());
                fits(server, one);
                Definition.Wish wish = wish(manifest, one, values);
                Path tree = Files.createDirectory(place.resolve(one.key()));
                bring(source, project, one, server, server.read(now -> now.followed(wish)), tree, quiet(server));
                changes.add(new Change(server, one, wish, tree, sums(tree), Merge.of(server.folder, tree, server.placed(), path -> false)));
            }
            return new Plan(version, place, values, Map.of(), changes, left);
        }
    }

    private void fits(Server server, Manifest.One one) throws IOException {
        String name = server.name(), now = server.read(definition -> definition.version);
        if (server.read(definition -> definition.install) != Definition.Install.READY) throw new IllegalArgumentException("o servidor " + name + " não está instalado");
        if (!server.read(definition -> definition.software).equals(one.software())) throw new IllegalArgumentException("ela troca o programa do servidor " + name + ". Tire ele do repositório ou apague, e crie de novo");
        if (!now.equals(one.version()) && !servers.software(one.software()).isProxy() && Upgrades.hasWorld(server) && Versions.ORDER.compare(one.version(), now) < 0) {
            throw new IllegalArgumentException("ela leva o servidor " + name + " do Minecraft " + now + " para o " + one.version() + ", e um mundo não volta para um Minecraft mais velho");
        }
    }

    /** Seeing what would change says nothing on the console of a server that may be on. */
    private static Software.Workshop quiet(Server server) {
        Software.Workshop workshop = server.workshop();
        return new Software.Workshop() {
            @Override
            public Folder folder() {
                return workshop.folder();
            }

            @Override
            public Downloads downloads() {
                return workshop.downloads();
            }

            @Override
            public void say(String text) {
            }

            @Override
            public void downloading(long done, long total) {
            }

            @Override
            public void run(int java, String jar, String... arguments) {
                throw new IllegalStateException();
            }
        };
    }

    /** Begins and answers at once. @param chosen by the id of the server, the files that changed here too and become those of the repository @return the name of the version */
    String update(String id, String version, Map<String, Set<String>> chosen) {
        Live live = get(id);
        Plan plan;
        synchronized (live) {
            plan = live.plan;
            if (plan == null || !plan.version.id().equals(version) || !plan.asked.isEmpty()) throw new IllegalArgumentException("Veja de novo o que muda antes de atualizar.");
            for (Change change : plan.changes) {
                if (change.server.busy() != null) throw new IllegalArgumentException(change.server.name() + ": " + change.server.busy() + ". Espere acabar.");
                if (backups.isMaking(change.server)) throw new IllegalArgumentException("Espere o backup que está sendo feito em " + change.server.name() + ".");
            }
            hold(live, "Atualizando para a " + plan.version.label());
            live.error = "";
        }
        Thread.ofVirtual().name("repositorio-" + id).start(() -> {
            String error;
            try {
                error = update(live, plan, chosen);
            } catch (InterruptedException e) {
                return;
            } catch (IOException | RuntimeException e) {
                if (!(e instanceof IllegalArgumentException)) e.printStackTrace();
                error = "A atualização parou: " + sentence(e.getMessage());
            }
            if (servers.isClosing()) return;
            forget(live);
            synchronized (live) {
                live.error = error;
                live.doing = null;
            }
        });
        return plan.version.label();
    }

    /** One at a time, in the order of the file. The first that fails stops the rest. */
    private String update(Live live, Plan plan, Map<String, Set<String>> chosen) throws IOException, InterruptedException {
        live.project.variables = new LinkedHashMap<>(plan.variables);
        save(live.project);
        for (int i = 0; i < plan.changes.size(); i++) {
            if (servers.isClosing()) return "";
            Change change = plan.changes.get(i);
            Server server = change.server;
            if (!servers.all().contains(server)) continue; //erased in the meantime
            Set<String> wanted = new HashSet<>(chosen.getOrDefault(server.id, Set.of()));
            wanted.retainAll(change.merge.both());
            boolean idle = change.merge.put().isEmpty() && change.merge.gone().isEmpty() && wanted.isEmpty() && !change.isProgram() && !change.isWish();
            if (idle) { //it doesn't even stop
                server.placed(server.placed().next(change.sums));
                server.change(one -> one.origin = origin(one, plan.version, change.wish));
                continue;
            }
            synchronized (live) {
                live.doing = "Atualizando para a " + plan.version.label() + ": " + server.name() + ", " + (i + 1) + " de " + plan.changes.size();
            }
            boolean on = server.isRunning();
            if (on) {
                server.say("Desligando para atualizar.");
                server.change(one -> one.paused = true);
                server.turn("stop");
                server.unit.awaitEnd();
            }
            String error;
            try {
                error = upgrades.now(server, new Upgrades.Words("Atualizando", "Atualizando para a " + plan.version.label() + " de " + live.project.repository + ".", "Antes da " + shorten(plan.version.label()),
                        "Atualizado. Se algo não ficou bom, volte ao backup em Backups.", "O servidor não foi atualizado"), work(plan.version, change, wanted));
            } catch (IllegalArgumentException e) { //somebody was faster
                error = sentence(e.getMessage());
            }
            if (servers.isClosing()) return "";
            if (on) turnOn(server);
            if (error != null) {
                int left = plan.changes.size() - i - 1;
                return server.name() + ": " + error + (left == 0 ? "" : left == 1 ? " O servidor seguinte não foi tocado." : " Os " + left + " servidores seguintes não foram tocados.");
            }
        }
        return "";
    }

    /** Waits for it, so that they don't all start at once. */
    private void turnOn(Server server) throws InterruptedException {
        try {
            server.change(one -> one.paused = false);
            server.turn("start");
            for (long end = System.currentTimeMillis() + PATIENCE; System.currentTimeMillis() < end && server.unit.state() != Unit.State.ON && server.unit.isWanted(); ) Thread.sleep(250);
        } catch (IOException | IllegalArgumentException e) {
            server.say("Não ligou de novo: " + e.getMessage());
        }
    }

    private static Definition.Origin origin(Definition one, GitHub.Version version, Definition.Wish wish) {
        return new Definition.Origin(one.origin.project(), one.origin.key(), version.id(), version.label(), wish, true);
    }

    private static String shorten(String label) {
        return label.length() > 40 ? label.substring(0, 40) : label;
    }

    private Upgrades.Work work(GitHub.Version version, Change change, Set<String> chosen) {
        Server server = change.server;
        return new Upgrades.Work() {
            @Override
            public void prepare(Path opened, Software.Workshop workshop) {
            }

            @Override
            public void place(Software.Workshop workshop) throws IOException {
                Placed before = server.placed();
                Merge merge = Merge.of(server.folder, change.tree, before, path -> false); //somebody may have changed something since it was seen
                List<String> kept = merge.both().stream().filter(path -> !chosen.contains(path)).toList();
                boolean program = change.isProgram();
                merge.apply(server.folder, change.tree, chosen);
                server.placed(before.next(change.sums));
                Consumer<Definition> more = one -> {
                    one.follow(change.wish);
                    one.origin = origin(one, version, change.wish);
                    one.undo = "";
                };
                if (program) upgrades.install(server, servers.software(change.one.software()), change.one.version(), null, workshop, more);
                else server.change(more);
                if (!kept.isEmpty()) workshop.say((kept.size() == 1 ? "Um arquivo mudou no repositório e ficou como estava aqui: " : kept.size() + " arquivos mudaram no repositório e ficaram como estavam aqui: ")
                        + String.join(", ", kept.subList(0, Math.min(MOST_TOLD, kept.size()))) + (kept.size() > MOST_TOLD ? " e mais " + (kept.size() - MOST_TOLD) : "") + ".");
            }
        };
    }

    // ---- letting go

    /** Its servers stay as they are, and no longer follow it. */
    synchronized void drop(String id) throws IOException {
        Live live = get(id);
        synchronized (live) {
            hold(live, "Tirando daqui");
        }
        try {
            for (Server server : own(live.project)) {
                if (server.read(one -> one.install) == Definition.Install.INSTALLING) throw new IllegalArgumentException("Espere a instalação de " + server.name() + " acabar.");
            }
            for (Server server : own(live.project)) {
                server.change(one -> one.origin = null);
                Files.deleteIfExists(servers.placed(server.id));
            }
            forget(live);
            Files.deleteIfExists(file(live.project));
            all.remove(id);
        } finally {
            synchronized (live) {
                live.doing = null;
            }
        }
    }

    /** The names of what it has, for the activity. */
    String nameOf(String id) {
        return get(id).project.name;
    }

    /** What the page shows on a server. */
    JsonObject tell(Definition.Origin origin) {
        Live live = all.get(origin.project());
        if (live == null) return null;
        JsonObject json = new JsonObject();
        json.addProperty("project", origin.project());
        json.addProperty("name", live.project.name);
        json.addProperty("version", origin.label());
        return json;
    }

    /** The branches or repositories somebody can choose from. */
    JsonObject repositories() throws IOException {
        JsonArray list = new JsonArray();
        Set<String> seen = new TreeSet<>(String.CASE_INSENSITIVE_ORDER);
        for (GitHub.Repository one : github.repositories()) {
            if (!seen.add(one.name())) continue;
            JsonObject json = new JsonObject();
            json.addProperty("name", one.name());
            json.addProperty("description", one.description());
            json.addProperty("private", one.isPrivate());
            list.add(json);
        }
        JsonObject answer = new JsonObject();
        answer.add("repositories", list);
        return answer;
    }
}
