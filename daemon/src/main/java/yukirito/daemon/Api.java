package yukirito.daemon;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParseException;
import com.google.gson.JsonParser;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;

import java.io.IOException;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.URLDecoder;
import java.nio.ByteBuffer;
import java.nio.channels.Channels;
import java.nio.channels.SeekableByteChannel;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.NoSuchFileException;
import java.nio.file.NotDirectoryException;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.Base64;
import java.util.HashMap;
import java.util.HexFormat;
import java.util.List;
import java.util.Set;
import java.util.HashSet;
import java.util.Map;
import java.util.concurrent.Executors;

/** What the panel asks. Whoever has the token does everything, so it is only for the network between the two. */
final class Api {

    private interface Handler {
        JsonObject handle(JsonObject body) throws Exception;
    }

    /** One about a server that exists. */
    private interface Own {
        JsonObject handle(Server server, JsonObject body) throws Exception;
    }

    private interface Raw {
        void handle(HttpExchange exchange, Map<String, String> asked) throws Exception;
    }

    /** Where somebody changes the files of a server. */
    private static final Set<String> HANDS = Set.of("/save", "/move", "/erase", "/unzip", "/setoptions", "/settextures", "/seticon", "/player", "/command", "/install", "/uninstall", "/turnaddon");
    private static final int LARGEST_REQUEST = 8 << 20, LARGEST_TEXT = 2 << 20, LONGEST_COMMAND = 1000, WAIT = 20_000;
    private static final long LARGEST_PACK = 2L << 30;

    private final Servers servers;
    private final Backups backups;
    private final Agenda agenda;
    private final Transfers transfers;
    private final Addons addons;
    private final Modpacks modpacks;
    private final Projects projects;
    private final PlayerPack players;
    private final Address address;
    private final byte[] token;
    private final HttpServer server;
    /** Changes when this program starts again, and the lines of the consoles count from 0. */
    private final String start = Long.toString(System.currentTimeMillis(), 36);

    Api(Servers servers, Backups backups, Agenda agenda, Addons addons, Modpacks modpacks, Upgrades upgrades, PlayerPack players, Projects projects, GitHub github, Address address, String host, int port, String token) throws IOException {
        this.servers = servers;
        this.backups = backups;
        this.agenda = agenda;
        this.addons = addons;
        this.modpacks = modpacks;
        this.projects = projects;
        this.players = players;
        this.address = address;
        this.token = token.getBytes(StandardCharsets.UTF_8);
        transfers = new Transfers(servers.temporary());
        server = HttpServer.create(new InetSocketAddress(host, port), 0);
        server.setExecutor(Executors.newVirtualThreadPerTaskExecutor());
        json("/state", body -> state());
        json("/usage", body -> servers.usage().tell(body.has("server") ? servers.get(body.get("server").getAsString()).id : Usage.ALL, body.has("week") ? Usage.Span.WEEK : Usage.Span.HOUR));
        json("/software", body -> software());
        json("/uploaded", body -> {
            String id = body.get("id").getAsString();
            JsonObject answer = transfers.arrived(id), brought = servers.imports().find(id);
            if (brought != null) { //also after the daemon started again
                JsonObject done = answer("id", id);
                done.addProperty("whole", true);
                done.add("brought", brought);
                answer.add("done", done);
            } else if (answer.has("done") && answer.getAsJsonObject("done").has("brought")) { //it became a server, or was dropped
                answer.remove("done");
            }
            return answer;
        });
        json("/dropupload", body -> {
            String id = body.get("id").getAsString();
            transfers.drop(id);
            servers.imports().drop(id);
            return new JsonObject();
        });
        json("/versions", this::versions);
        json("/create", body -> {
            Modpacks.Choice pack = chosen(body, "pack");
            JsonObject brought = body.has("brought") ? body.getAsJsonObject("brought") : null;
            JsonObject made = answer("id", servers.create(body, brought == null ? pack : servers.imports().pack(brought.get("id").getAsString(), modpacks)).id);
            if (pack != null) made.addProperty("pack", pack.pack().title() + " " + pack.pack().version());
            return made;
        });
        json("/modpacks", body -> catalogue(() -> modpacks.search(body.get("program").getAsString(), body.get("minecraft").getAsString(), asked(body))));
        json("/modpack", body -> catalogue(() -> modpacks.releases(body.get("project").getAsString())));
        json("/project", body -> catalogue(() -> addons.project(body.get("project").getAsString())));
        json("/news", body -> catalogue(() -> addons.news(body.get("release").getAsString())));
        json("/github", body -> github.status());
        json("/connectgithub", body -> github.connect(body.get("origin").getAsString(), body.get("organization").getAsString().strip()));
        json("/connectedgithub", body -> repositories(() -> github.connected(body.get("code").getAsString(), body.get("state").getAsString())));
        json("/dropgithub", body -> {
            github.forget();
            return github.status();
        });
        json("/notices", body -> servers.notices().status());
        json("/setnotices", body -> servers.notices().choose(body.getAsJsonArray("kinds")));
        json("/connectdiscord", body -> discord(() -> servers.notices().connect(body.get("webhook").getAsString())));
        json("/testdiscord", body -> discord(servers.notices()::test));
        json("/dropdiscord", body -> servers.notices().forget());
        json("/repositories", body -> repositories(projects::repositories));
        json("/preview", body -> repositories(() -> projects.preview(body.get("repository").getAsString(), body.has("branch") ? body.get("branch").getAsString() : null, body.get("version").getAsString())));
        json("/createproject", body -> repositories(() -> projects.create(body)));
        json("/projects", body -> projects.list());
        json("/lookproject", body -> {
            projects.refresh(body.get("project").getAsString());
            return projects.list();
        });
        json("/absentproject", body -> repositories(() -> projects.absent(body.get("project").getAsString())));
        json("/moreproject", body -> repositories(() -> {
            projects.more(body.get("project").getAsString(), body);
            return projects.list();
        }));
        json("/planproject", body -> {
            Map<String, String> given = new HashMap<>();
            body.getAsJsonObject("variables").asMap().forEach((name, value) -> given.put(name, value.getAsString()));
            projects.prepare(body.get("project").getAsString(), body.get("version").getAsString(), given);
            return projects.list();
        });
        json("/dismissproject", body -> {
            projects.dismiss(body.get("project").getAsString());
            return projects.list();
        });
        json("/updateproject", body -> {
            Map<String, Set<String>> chosen = new HashMap<>();
            body.getAsJsonObject("chosen").asMap().forEach((id, paths) -> {
                Set<String> own = new HashSet<>();
                paths.getAsJsonArray().forEach(path -> own.add(path.getAsString()));
                chosen.put(id, own);
            });
            String id = body.get("project").getAsString();
            JsonObject answer = answer("version", projects.update(id, body.get("version").getAsString(), chosen));
            answer.addProperty("name", projects.nameOf(id));
            return answer;
        });
        json("/dropproject", body -> {
            String id = body.get("project").getAsString(), name = projects.nameOf(id);
            projects.drop(id);
            return answer("name", name);
        });
        own("/console", this::console);
        own("/command", this::command);
        own("/commands", (one, body) -> {
            JsonObject answer = new JsonObject();
            answer.add("commands", addons.commands(one));
            return answer;
        });
        own("/power", (one, body) -> {
            String action = body.get("action").getAsString();
            if (action.equals("cancel")) one.cancel();
            else if (body.has("after")) one.warn(action, body.get("after").getAsInt());
            else one.turn(action);
            return new JsonObject();
        });
        own("/details", (one, body) -> details(one));
        own("/change", (one, body) -> {
            servers.change(one, body);
            return details(one);
        });
        own("/eula", (one, body) -> {
            one.acceptEula(body.has("user") ? body.get("user").getAsString() : "");
            return new JsonObject();
        });
        own("/reinstall", (one, body) -> {
            boolean start = body.has("start") && body.get("start").getAsBoolean();
            if (start && one.unit.state() == Unit.State.OFF) one.turn("stop"); //it may be waiting to try again
            one.install(start);
            return new JsonObject();
        });
        own("/delete", (one, body) -> {
            if (backups.isMaking(one)) throw new IllegalArgumentException("Espere o backup ou a cópia que está sendo feita dele.");
            servers.delete(one);
            return new JsonObject();
        });
        own("/duplicate", (one, body) -> answer("id", servers.duplicate(one, body.get("name").getAsString(), body.has("backup") ? body.get("backup").getAsString() : "").id));
        own("/files", this::files);
        own("/file", (one, body) -> file(one, body.get("path").getAsString()));
        own("/save", this::save);
        own("/folder", (one, body) -> {
            one.folder.newFolder(body.get("path").getAsString());
            return new JsonObject();
        });
        own("/move", (one, body) -> {
            String to = body.get("to").getAsString();
            for (String path : paths(body)) one.folder.move(path, body.has("rename") ? to : to + "/" + Folder.parts(path).getLast());
            return new JsonObject();
        });
        own("/copy", (one, body) -> answer("path", one.folder.copy(body.get("path").getAsString())));
        own("/erase", (one, body) -> {
            for (String path : paths(body)) one.folder.delete(path);
            servers.usage().recount(one);
            return new JsonObject();
        });
        own("/zip", this::zip);
        own("/unzip", this::unzip);
        own("/options", (one, body) -> options(one));
        own("/setoptions", (one, body) -> {
            Map<String, String> values = new HashMap<>();
            body.getAsJsonObject("values").asMap().forEach((key, value) -> values.put(key, value.getAsString()));
            checkGame(one);
            one.setOptions(values);
            return options(one);
        });
        own("/textures", (one, body) -> {
            checkGame(one);
            return Textures.tell(one);
        });
        own("/settextures", (one, body) -> {
            checkGame(one);
            Textures.set(one, servers.downloads(), body.get("link").getAsString(), body.has("needed") && body.get("needed").getAsBoolean(), body.has("prompt") ? body.get("prompt").getAsString() : "");
            return Textures.tell(one);
        });
        own("/icon", (one, body) -> icon(one));
        own("/seticon", (one, body) -> {
            checkGame(one);
            String icon = body.get("icon").getAsString();
            if (icon.isEmpty()) Icon.remove(one.folder);
            else Icon.write(one.folder, decode(icon));
            one.touch();
            servers.usage().recount(one);
            return icon(one);
        });
        own("/players", (one, body) -> {
            checkGame(one);
            return Players.list(one);
        });
        own("/player", (one, body) -> {
            checkGame(one);
            Players.act(one, body.get("action").getAsString(), body.get("name").getAsString(), body.has("reason") ? body.get("reason").getAsString() : "");
            return Players.list(one);
        });
        own("/targets", (one, body) -> upgrades.versions(one));
        own("/fates", (one, body) -> catalogue(() -> upgrades.fates(one, body.get("version").getAsString())));
        own("/switch", (one, body) -> {
            Set<String> off = new HashSet<>();
            body.getAsJsonArray("off").forEach(each -> off.add(each.getAsString()));
            return answer("name", upgrades.move(one, body.get("version").getAsString(), off));
        });
        own("/upgrades", (one, body) -> catalogue(() -> upgrades.list(one)));
        own("/upgrade", (one, body) -> answer("name", upgrades.begin(one, chosen(body, "release"))));
        own("/addons", (one, body) -> of(body).list(one));
        own("/search", (one, body) -> catalogue(() -> of(body).search(one, asked(body))));
        own("/releases", (one, body) -> catalogue(() -> of(body).releases(one, body.get("project").getAsString())));
        own("/install", (one, body) -> of(body).install(one, body.get("release").getAsString()));
        own("/uninstall", (one, body) -> {
            of(body).remove(one, body.get("file").getAsString());
            return new JsonObject();
        });
        own("/turnaddon", (one, body) -> {
            of(body).turn(one, body.get("file").getAsString(), body.get("on").getAsBoolean());
            return new JsonObject();
        });
        own("/changes", (one, body) -> catalogue(() -> body.has("file") ? of(body).changes(one, body.get("file").getAsString(), body.get("release").getAsString()) : upgrades.changes(one, body.get("release").getAsString())));
        own("/playerpack", (one, body) -> catalogue(() -> players.make(one, body.has("files") ? Set.copyOf(Modrinth.words(body, "files")) : null)));
        own("/backups", (one, body) -> backups.list(one));
        own("/makebackup", (one, body) -> {
            backups.begin(one, body.get("title").getAsString(), body.get("locked").getAsBoolean(), body.has("world") && body.get("world").getAsBoolean());
            return backups.list(one);
        });
        own("/labelbackup", (one, body) -> {
            backups.relabel(one, body.get("name").getAsString(), body.get("title").getAsString(), body.get("locked").getAsBoolean());
            return backups.list(one);
        });
        own("/dropbackup", (one, body) -> {
            backups.delete(one, body.get("name").getAsString());
            return backups.list(one);
        });
        own("/restore", (one, body) -> {
            backups.restore(one, body.get("name").getAsString());
            return backups.list(one);
        });
        own("/exported", (one, body) -> servers.exports().status(one));
        own("/export", (one, body) -> {
            servers.exports().begin(one, body.get("variables").getAsBoolean());
            return servers.exports().status(one);
        });
        own("/dropexport", (one, body) -> {
            servers.exports().drop(one);
            return servers.exports().status(one);
        });
        own("/agenda", (one, body) -> agenda.list(one));
        own("/setagenda", agenda::save);
        own("/dropagenda", (one, body) -> agenda.remove(one, body.get("id").getAsLong()));
        own("/runagenda", (one, body) -> agenda.runNow(one, body.get("id").getAsLong()));
        raw("/upload", this::upload);
        raw("/download", this::download);
        server.start();
    }

    void stop() {
        server.stop(0);
    }

    private static Modrinth.Search asked(JsonObject body) {
        return new Modrinth.Search(body.get("text").getAsString().strip(), body.get("from").getAsInt(), body.get("count").getAsInt(), body.get("order").getAsString(),
                Modrinth.words(body, "with"), Modrinth.words(body, "without"), Modrinth.words(body, "hidden"), body.get("alone").getAsBoolean(), body.get("open").getAsBoolean());
    }

    /** The modpack that was sent, in "own", or a release of the catalogue. Null for none. */
    private Modpacks.Choice chosen(JsonObject body, String key) {
        if (!body.has("own") && !body.has(key)) return null;
        try {
            return body.has("own") ? servers.packs().choose(body.get("own").getAsString()) : modpacks.choose(body.get(key).getAsString());
        } catch (IOException e) {
            throw new IllegalArgumentException("Não deu para ver o modpack: " + e.getMessage() + ".");
        }
    }

    // ---- the servers

    private JsonObject state() {
        JsonArray list = new JsonArray();
        int total = 0;
        for (Server one : servers.sorted()) {
            JsonObject json = describe(one);
            total += json.get("memory").getAsInt();
            JsonArray behind = json.has("proxy") ? behind(one) : new JsonArray();
            if (!behind.isEmpty()) json.add("behind", behind);
            list.add(json);
        }
        JsonObject answer = new JsonObject(), machine = servers.usage().machine(servers.data());
        int room = servers.room(null);
        if (room >= 0) machine.addProperty("room", room);
        answer.add("servers", list);
        answer.addProperty("memory", total);
        answer.add("machine", machine);
        JsonArray repositories = projects.summary();
        if (!repositories.isEmpty()) answer.add("projects", repositories);
        if (address.get() != null) answer.addProperty("address", address.get());
        return answer;
    }

    /** The servers here that a proxy leads to. */
    private JsonArray behind(Server proxy) {
        Set<Integer> ports = Properties.behind(proxy.folder);
        JsonArray list = new JsonArray();
        if (!ports.isEmpty()) for (Server one : servers.sorted()) if (one != proxy && ports.contains(one.read(definition -> definition.port))) list.add(one.id);
        return list;
    }

    private JsonObject describe(Server one) {
        Unit unit = one.unit;
        JsonObject json = new JsonObject();
        json.addProperty("id", one.id);
        json.addProperty("state", unit.state().name());
        json.addProperty("wanted", unit.isWanted());
        json.addProperty("seconds", (System.currentTimeMillis() - unit.since()) / 1000);
        if (one.isOutdated()) json.addProperty("outdated", true);
        if (one.busy() != null) json.addProperty("busy", one.busy());
        if (one.missing() > 0 && unit.state() != Unit.State.ON) json.addProperty("missing", one.missing());
        if (unit.why() != null) json.addProperty("problem", unit.why());
        JsonObject fix = one.read(definition -> definition.install) == Definition.Install.READY ? servers.fix(one, unit.cause()) : null;
        if (fix != null) json.add("fix", fix);
        List<Long> crashes = unit.crashes();
        if (!crashes.isEmpty()) {
            json.addProperty("crashes", crashes.size());
            json.addProperty("crashed", crashes.getLast());
            if (unit.crashedBy() != null) json.addProperty("crashedBy", unit.crashedBy());
        }
        Query.Answer playing = unit.state() == Unit.State.ON ? servers.usage().players(one.id) : null;
        if (playing != null) {
            json.addProperty("players", playing.count());
            json.addProperty("most", playing.most());
        }
        double tick = unit.tick();
        if (tick > 0) {
            json.addProperty("tps", Math.round(Ticks.perSecond(tick) * 10) / 10.0);
            json.addProperty("tick", Math.round(tick * 10) / 10.0);
        }
        Countdown leaving = one.leaving();
        if (leaving != null) {
            JsonObject soon = new JsonObject();
            soon.addProperty("action", leaving.action);
            soon.addProperty("seconds", leaving.left());
            json.add("leaving", soon);
        }
        if (one.updates() > 0) json.addProperty("updates", one.updates());
        int used = servers.meter.of(unit.pid());
        json.addProperty("memory", used);
        Double processor = servers.usage().processor(one.id);
        if (processor != null && used > 0) json.addProperty("processor", processor);
        Integer disk = servers.usage().disk(one.id);
        if (disk != null) json.addProperty("disk", disk);
        json.addProperty("limit", one.reserve());
        Server.Progress progress = one.progress();
        if (progress != null) {
            JsonObject installing = new JsonObject();
            installing.addProperty("done", progress.done());
            installing.addProperty("total", progress.total());
            installing.addProperty("setup", progress.setup());
            json.add("progress", installing);
        }
        one.read(definition -> {
            json.addProperty("name", definition.name);
            json.addProperty("software", definition.software);
            json.addProperty("program", servers.software(definition.software).name());
            if (servers.software(definition.software).isProxy()) json.addProperty("proxy", true);
            json.addProperty("version", definition.version);
            if (Ticks.isTold(servers.software(definition.software), definition.version)) json.addProperty("ticks", true);
            json.addProperty("install", definition.install.name());
            if (definition.copy != null) json.addProperty("copying", true);
            if (definition.brought != null) json.addProperty("bringing", true);
            if (!definition.pinned.isEmpty()) json.addProperty("pinned", definition.pinned);
            if (!definition.error.isEmpty()) json.addProperty("error", definition.error);
            if (definition.pack != null) {
                JsonObject pack = new JsonObject();
                pack.addProperty("title", definition.pack.title());
                pack.addProperty("version", definition.pack.version());
                pack.addProperty("slug", definition.pack.slug());
                if (OwnPacks.isOwn(definition.pack)) pack.addProperty("own", true);
                if (definition.pack.needed()) pack.addProperty("needed", true);
                json.add("pack", pack);
            }
            if (definition.origin != null) {
                JsonObject origin = projects.tell(definition.origin);
                if (origin != null) json.add("origin", origin);
            }
            json.addProperty("port", definition.port);
            if (!definition.extra.isEmpty()) json.add("extra", extra(definition));
            if (definition.internal) json.addProperty("internal", true);
            return null;
        });
        return json;
    }

    /** With `data`, what is asked is about the datapacks. */
    private Addons of(JsonObject body) {
        return body.has("data") ? addons.datapacks() : addons;
    }

    private static JsonArray extra(Definition definition) {
        JsonArray list = new JsonArray();
        definition.extra.forEach(one -> {
            JsonObject json = new JsonObject();
            json.addProperty("port", one.port());
            json.addProperty("use", one.use());
            list.add(json);
        });
        return list;
    }

    /** What Configurações shows. */
    private JsonObject details(Server one) {
        JsonObject json = new JsonObject();
        one.read(definition -> {
            json.addProperty("memory", definition.memory);
            json.addProperty("least", servers.software(definition.software).isProxy() ? Servers.LEAST_PROXY_MEMORY : Servers.LEAST_MEMORY);
            json.addProperty("java", definition.java);
            json.addProperty("needs", definition.needs);
            json.addProperty("build", definition.build);
            json.addProperty("port", definition.port);
            json.add("extra", extra(definition));
            json.addProperty("internal", definition.internal);
            json.addProperty("flags", definition.flags);
            json.addProperty("again", definition.again);
            JsonObject environment = new JsonObject();
            definition.environment.forEach(environment::addProperty);
            json.add("environment", environment);
            json.addProperty("created", definition.created);
            if (definition.eulaAt > 0) {
                json.addProperty("eulaAt", definition.eulaAt);
                json.addProperty("eulaBy", definition.eulaBy);
            }
            json.addProperty("command", ("java -Xmx" + definition.memory + "M " + definition.flags + " " + String.join(" ", definition.launch)).replaceAll(" +", " "));
            return null;
        });
        int room = servers.room(one);
        if (room >= 0) json.addProperty("room", room);
        json.addProperty("ports", servers.ports().toString());
        JsonArray javas = new JsonArray();
        servers.javas().all().forEach(javas::add);
        json.add("javas", javas);
        return json;
    }

    private JsonObject software() {
        JsonArray list = new JsonArray();
        servers.software().forEach((id, one) -> {
            JsonObject json = new JsonObject();
            json.addProperty("id", id);
            json.addProperty("name", one.name());
            json.addProperty("about", one.about());
            if (one.isProxy()) json.addProperty("proxy", true);
            list.add(json);
        });
        JsonObject answer = new JsonObject();
        answer.add("software", list);
        JsonArray javas = new JsonArray();
        servers.javas().all().forEach(javas::add);
        answer.add("javas", javas);
        answer.addProperty("ports", servers.ports().toString());
        return answer;
    }

    private JsonObject versions(JsonObject body) {
        Software one = servers.software(body.get("software").getAsString());
        Software.Catalog catalog;
        try {
            catalog = one.catalog();
        } catch (IOException e) {
            throw new IllegalArgumentException("Não deu para ver as versões do " + one.name() + ": " + e.getMessage() + ".");
        }
        JsonArray versions = new JsonArray();
        catalog.versions().forEach(versions::add);
        JsonObject answer = new JsonObject();
        answer.add("versions", versions);
        if (catalog.recommended() != null) answer.addProperty("recommended", catalog.recommended());
        return answer;
    }

    private JsonObject console(Server one, JsonObject body) throws InterruptedException {
        boolean same = body.has("start") && body.get("start").getAsString().equals(start);
        Console.Page page = one.console.after(same ? body.get("after").getAsLong() : 0, same ? WAIT : 0);
        JsonObject answer = new JsonObject();
        answer.addProperty("start", start);
        answer.addProperty("next", page.next());
        JsonArray lines = new JsonArray();
        page.lines().forEach(lines::add);
        answer.add("lines", lines);
        return answer;
    }

    private JsonObject command(Server one, JsonObject body) {
        String text = body.get("text").getAsString().strip();
        if (text.isEmpty() || text.length() > LONGEST_COMMAND || text.chars().anyMatch(Character::isISOControl)) throw new IllegalArgumentException("Comando inválido.");
        if (!one.unit.command(text)) throw new IllegalArgumentException("O servidor está desligado.");
        return new JsonObject();
    }

    private interface Asked {
        JsonObject answer() throws IOException;
    }

    private static JsonObject repositories(Asked asked) {
        try {
            return asked.answer();
        } catch (IOException e) {
            throw new IllegalArgumentException("Não deu para ver o GitHub: " + e.getMessage() + ".");
        }
    }

    private static JsonObject discord(Asked asked) {
        try {
            return asked.answer();
        } catch (IOException e) {
            throw new IllegalArgumentException("Não deu certo: " + e.getMessage() + ".");
        }
    }

    private static JsonObject catalogue(Asked asked) {
        try {
            return asked.answer();
        } catch (IOException e) {
            throw new IllegalArgumentException("Não deu para ver o Modrinth: " + e.getMessage() + ".");
        }
    }

    /** A proxy has no world, and none of this. */
    private void checkGame(Server one) {
        if (servers.software(one.read(definition -> definition.software)).isProxy()) throw new IllegalArgumentException("Um proxy não tem isso: veja no servidor que está atrás dele.");
    }

    private static byte[] decode(String text) {
        try {
            return Base64.getDecoder().decode(text);
        } catch (IllegalArgumentException e) {
            throw new IllegalArgumentException("Pedido inválido.");
        }
    }

    private static JsonObject icon(Server one) throws IOException {
        byte[] bytes = Icon.read(one.folder);
        JsonObject answer = new JsonObject();
        if (bytes == null) return answer;
        if (Icon.isRight(bytes)) answer.addProperty("icon", Base64.getEncoder().encodeToString(bytes));
        else answer.addProperty("wrong", true);
        return answer;
    }

    private JsonObject options(Server one) throws IOException {
        checkGame(one);
        JsonObject values = new JsonObject(), answer = new JsonObject();
        one.options().forEach(values::addProperty);
        answer.add("values", values);
        return answer;
    }

    // ---- files

    private JsonObject files(Server one, JsonObject body) throws IOException {
        JsonArray list = new JsonArray();
        for (Folder.Entry entry : one.folder.list(body.get("path").getAsString())) {
            JsonObject json = new JsonObject();
            json.addProperty("name", entry.name());
            if (entry.folder()) json.addProperty("folder", true);
            if (entry.link()) json.addProperty("link", true);
            json.addProperty("size", entry.size());
            json.addProperty("modified", entry.modified());
            list.add(json);
        }
        JsonObject answer = new JsonObject();
        answer.add("files", list);
        return answer;
    }

    private static List<String> paths(JsonObject body) {
        List<String> paths = new ArrayList<>();
        for (JsonElement path : body.getAsJsonArray("paths")) paths.add(path.getAsString());
        if (paths.isEmpty()) throw new IllegalArgumentException("Escolha um arquivo.");
        return paths;
    }

    /** One that can be edited: text, and not too large. Otherwise the answer only says why not. */
    private JsonObject file(Server one, String path) throws IOException {
        Folder.Entry entry = one.folder.find(path);
        if (entry == null) throw new IllegalArgumentException("Este arquivo não existe mais.");
        JsonObject answer = new JsonObject();
        answer.addProperty("size", entry.size());
        answer.addProperty("modified", entry.modified());
        String text = entry.folder() || entry.link() ? null : text(one, path);
        if (entry.folder()) answer.addProperty("folder", true);
        else if (text == null) answer.addProperty("why", entry.link() ? "link" : entry.size() > LARGEST_TEXT ? "large" : "binary");
        else {
            answer.addProperty("text", text);
            answer.addProperty("version", version(text));
        }
        return answer;
    }

    /** Null if it is not text, or is too large. */
    private static String text(Server one, String path) throws IOException {
        byte[] bytes = one.folder.read(path, LARGEST_TEXT);
        if (bytes == null) return null;
        for (byte each : bytes) if (each == 0) return null;
        try {
            return StandardCharsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(bytes)).toString();
        } catch (CharacterCodingException e) {
            return null;
        }
    }

    /** Only over what the person had in front of them, or where there was nothing. */
    private JsonObject save(Server one, JsonObject body) throws IOException {
        String path = body.get("path").getAsString(), text = body.get("text").getAsString();
        if (text.length() > LARGEST_TEXT) throw new IllegalArgumentException("O arquivo ficou grande demais.");
        boolean exists = one.folder.has(path);
        if (body.has("version")) {
            String now = exists ? text(one, path) : null;
            if (now == null || !version(now).equals(body.get("version").getAsString())) {
                throw new IllegalArgumentException("O arquivo mudou enquanto você editava. Copie o seu texto, abra o arquivo de novo e refaça a mudança.");
            }
        } else if (exists) {
            throw new IllegalArgumentException("Já existe algo com esse nome.");
        }
        one.folder.write(path, text.getBytes(StandardCharsets.UTF_8));
        if (Folder.parts(path).equals(List.of(Options.FILE))) one.rewritten(text);
        return file(one, path);
    }

    static String version(String text) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(text.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    private JsonObject zip(Server one, JsonObject body) throws IOException {
        List<String> paths = paths(body), first = Folder.parts(paths.getFirst());
        String folder = String.join("/", first.subList(0, first.size() - 1)), prefix = folder.isEmpty() ? "" : folder + "/";
        String name = paths.size() == 1 ? first.getLast() : "arquivos", target = prefix + name + ".zip";
        for (int i = 2; one.folder.has(target); i++) target = prefix + name + " " + i + ".zip";
        Path file = one.folder.temporary();
        try {
            try (OutputStream output = Files.newOutputStream(file)) {
                long[] checked = {0};
                Zips.make(one.folder, paths, output, read -> {
                    if (read < checked[0] + (64 << 20)) return;
                    checked[0] = read;
                    if (file.getParent().toFile().getUsableSpace() < 1L << 30) throw new IllegalArgumentException("O disco está cheio.");
                });
            }
            one.folder.take(file, target);
        } finally {
            Files.deleteIfExists(file);
        }
        servers.usage().recount(one);
        return answer("path", target);
    }

    /** Into the folder where it is, over what has the same name. */
    private JsonObject unzip(Server one, JsonObject body) throws IOException {
        String path = body.get("path").getAsString();
        List<String> parts = Folder.parts(path);
        Path out = Files.createDirectory(one.folder.temporary());
        try (var input = Channels.newInputStream(one.folder.read(path))) {
            Zips.extract(input, out, Zips.Limits.of(servers.data()));
            one.folder.merge(out, String.join("/", parts.subList(0, parts.size() - 1)));
        } finally {
            Folder.erase(out);
        }
        servers.usage().recount(one);
        return new JsonObject();
    }

    /** To a server or, without one, what a server is created with: a whole one from another place, or a modpack. */
    private void upload(HttpExchange exchange, Map<String, String> asked) throws IOException {
        String id = asked.get("id");
        long from = Long.parseLong(asked.get("from")), total = Long.parseLong(asked.get("total"));
        JsonObject answer = new JsonObject();
        boolean whole;
        if (asked.containsKey("server")) {
            Server one = servers.get(asked.get("server"));
            one.settle();
            whole = transfers.receive(one.folder, asked.get("path"), id, from, total, exchange.getRequestBody());
            if (whole) servers.usage().recount(one);
        } else if (asked.containsKey("import")) {
            Path file = transfers.receive(id, from, total, exchange.getRequestBody());
            whole = file != null;
            if (whole) {
                try {
                    answer.add("brought", servers.imports().keep(id, file));
                } finally {
                    Files.deleteIfExists(file);
                }
            }
        } else {
            if (total > LARGEST_PACK) throw new IllegalArgumentException("O modpack passa de " + (LARGEST_PACK >> 30) + " GB.");
            Path file = transfers.receive(id, from, total, exchange.getRequestBody());
            whole = file != null;
            if (whole) {
                try {
                    answer.add("pack", servers.packs().keep(file));
                } finally {
                    Files.deleteIfExists(file);
                }
            }
        }
        answer.addProperty("whole", whole);
        if (whole) transfers.finish(id, answer);
        send(exchange, 200, answer);
    }

    /** A file of the server, one of its backups or what who plays has to install. */
    private void download(HttpExchange exchange, Map<String, String> asked) throws IOException {
        Server one = servers.get(asked.get("server"));
        try (SeekableByteChannel channel = asked.containsKey("backup") ? Files.newByteChannel(backups.file(one, asked.get("backup"))) : asked.containsKey("export") ? Files.newByteChannel(servers.exports().file(one)) : asked.containsKey("players") ? Files.newByteChannel(players.file(one, asked.get("players"))) : one.folder.read(asked.get("path"))) {
            long size = channel.size();
            exchange.getResponseHeaders().set("Content-Type", "application/octet-stream");
            exchange.sendResponseHeaders(200, size == 0 ? -1 : size);
            if (size == 0) return;
            OutputStream output = exchange.getResponseBody();
            byte[] buffer = new byte[1 << 16];
            var input = Channels.newInputStream(channel);
            for (long left = size; left > 0; ) { //it may grow in the meantime, and only what was promised is sent
                int count = input.read(buffer, 0, (int) Math.min(buffer.length, left));
                if (count < 0) throw new IOException("o arquivo diminuiu");
                output.write(buffer, 0, count);
                left -= count;
            }
        }
    }

    // ---- HTTP

    private static JsonObject answer(String name, String value) {
        JsonObject answer = new JsonObject();
        answer.addProperty(name, value);
        return answer;
    }

    private void own(String path, Own handler) {
        json(path, body -> {
            Server one = servers.get(body.get("server").getAsString());
            if (HANDS.contains(path)) one.settle();
            return handler.handle(one, body);
        });
    }

    private void json(String path, Handler handler) {
        raw(path, (exchange, asked) -> {
            byte[] bytes = exchange.getRequestBody().readNBytes(LARGEST_REQUEST + 1);
            if (bytes.length > LARGEST_REQUEST) throw new IllegalArgumentException("Pedido grande demais.");
            send(exchange, 200, handler.handle(bytes.length == 0 ? new JsonObject() : JsonParser.parseString(new String(bytes, StandardCharsets.UTF_8)).getAsJsonObject()));
        });
    }

    private void raw(String path, Raw handler) {
        server.createContext(path, exchange -> {
            try (exchange) {
                String given = exchange.getRequestHeaders().getFirst("Authorization");
                if (given == null || !MessageDigest.isEqual(token, given.replaceFirst("^Bearer ", "").getBytes(StandardCharsets.UTF_8))) {
                    exchange.sendResponseHeaders(403, -1);
                    return;
                }
                if (!exchange.getRequestURI().getPath().equals(path)) {
                    exchange.sendResponseHeaders(404, -1);
                    return;
                }
                try {
                    handler.handle(exchange, query(exchange.getRequestURI().getRawQuery()));
                } catch (Exception e) {
                    if (exchange.getResponseCode() == -1) send(exchange, status(e), answer("error", message(path, e)));
                    else if (!(e instanceof IOException)) throw e;
                }
            } catch (Exception e) {
                if (!(e instanceof IOException)) e.printStackTrace();
            }
        });
    }

    private static int status(Exception e) {
        return e instanceof IllegalArgumentException || e instanceof NoSuchFileException || e instanceof NotDirectoryException || e instanceof JsonParseException || e instanceof NullPointerException || e instanceof IllegalStateException ? 400 : 500;
    }

    private static String message(String path, Exception e) {
        if (e instanceof NumberFormatException || e instanceof JsonParseException || e instanceof NullPointerException || e instanceof IllegalStateException) return "Pedido inválido.";
        if (e instanceof IllegalArgumentException) return e.getMessage();
        if (e instanceof NoSuchFileException || e instanceof NotDirectoryException) return "Isso não existe mais.";
        System.err.println("Erro em " + path + ": " + e);
        return "O daemon falhou: " + e.getMessage();
    }

    private static Map<String, String> query(String text) {
        Map<String, String> values = new HashMap<>();
        if (text == null) return values;
        for (String part : text.split("&")) {
            String[] sides = part.split("=", 2);
            values.put(URLDecoder.decode(sides[0], StandardCharsets.UTF_8), sides.length > 1 ? URLDecoder.decode(sides[1], StandardCharsets.UTF_8) : "");
        }
        return values;
    }

    private static void send(HttpExchange exchange, int status, JsonObject answer) throws IOException {
        byte[] bytes = answer.toString().getBytes(StandardCharsets.UTF_8);
        exchange.getResponseHeaders().set("Content-Type", "application/json; charset=utf-8");
        exchange.sendResponseHeaders(status, bytes.length);
        exchange.getResponseBody().write(bytes);
    }
}
