package yukirito.panel;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParseException;
import com.google.gson.JsonParser;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;

import java.io.IOException;
import java.io.InputStream;
import java.net.InetSocketAddress;
import java.net.URI;
import java.net.URLDecoder;
import java.net.URLEncoder;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.Base64;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executors;
import java.util.stream.Collectors;
import java.util.stream.Stream;

/** The page and what it asks for. Traefik stands in front of it and does the HTTPS. */
final class Web {

    private record Request(HttpExchange exchange, JsonObject body, String ip, String token, Store.Account account) {

        String text(String key) {
            JsonElement value = body.get(key);
            if (value == null || !value.isJsonPrimitive()) throw new Refusal(400, "Pedido incompleto.");
            return value.getAsString();
        }
    }

    private interface Handler {
        JsonObject handle(Request request) throws SQLException, IOException;
    }

    private interface Words {
        String of(Request request);
    }

    /** @param open for whoever is not in yet @param raw if what comes is a file, which the handler reads by itself */
    private record Route(boolean open, boolean raw, Handler handler) {
    }

    private static final String COOKIE = "yukirito";
    private static final int LARGEST = 16 * 1024, LARGEST_FILE = 5 * 1024 * 1024, LOG_PAGE = 100;
    /** What the log can be filtered by. */
    private static final List<String> KINDS = List.of("servidor", "comando", "arquivo", "jogador", "backup", "acesso");
    private static final Map<String, String> ACTIONS = Map.of("start", "Ligou", "stop", "Desligou", "restart", "Reiniciou", "kill", "Encerrou à força");

    private static final Map<String, String> PLAYERS = Map.of("op", "Deu OP a", "deop", "Tirou o OP de", "allow", "Pôs na whitelist", "disallow", "Tirou da whitelist", "kick", "Expulsou", "ban", "Baniu", "pardon", "Desbaniu");
    /** Where the pictures of the plugins and mods and the skins are, the only things the page takes from outside. */
    private static final String PICTURES = "https://cdn.modrinth.com https://textures.minecraft.net";

    private final Accounts accounts;
    private final Store store;
    private final Daemon daemon;
    private final Skins skins = new Skins();
    private final Map<String, Route> routes = new HashMap<>();
    /** What each server is called, for the log. The daemon knows them by the id. */
    private final Map<String, String> names = new ConcurrentHashMap<>();
    private final SecureRandom random = new SecureRandom();
    private final Assets assets;
    private final HttpServer server;

    Web(Assets assets, Accounts accounts, Store store, Daemon daemon, String host, int port) throws IOException {
        this.assets = assets;
        this.accounts = accounts;
        this.store = store;
        this.daemon = daemon;
        routes.put("/api/session", new Route(true, false, this::session));
        routes.put("/api/setup", new Route(true, false, this::setup));
        routes.put("/api/confirm", new Route(true, false, this::confirm));
        routes.put("/api/login", new Route(true, false, this::login));
        put("logout", this::logout);
        put("password", this::password);
        put("state", this::state);
        put("log", this::log);
        for (String path : List.of("usage", "software", "console", "commands", "details", "files", "file", "options", "textures", "icon", "players", "backups", "agenda", "github", "notices", "projects", "planproject", "dismissproject")) put(path, request -> daemon.ask("/" + path, request.body));
        for (String path : List.of("versions", "addons", "search", "project", "news", "changes", "releases", "modpacks", "modpack", "upgrades", "targets", "fates", "repositories", "preview", "absentproject", "lookproject")) put(path, request -> daemon.ask("/" + path, request.body, 60)); //these ask others
        put("playerpack", request -> daemon.ask("/playerpack", request.body, 180)); //with a modpack, it is downloaded again
        put("skin", this::skin);
        put("create", this::create);
        put("duplicate", this::duplicate);
        put("upgrade", request -> version(request, "/upgrade", "Mandou atualizar o modpack"));
        put("switch", request -> version(request, "/switch", "Mandou trocar a versão"));
        put("connectgithub", this::connect);
        put("connectedgithub", request -> {
            JsonObject answer = daemon.ask("/connectedgithub", request.body, 60);
            write(request, "acesso", "Conectou o GitHub", "como " + answer.get("owner").getAsString());
            return answer;
        });
        put("connectdiscord", request -> notices(request, "/connectdiscord", "Conectou o Discord"));
        put("dropdiscord", request -> notices(request, "/dropdiscord", "Desconectou o Discord"));
        put("setnotices", request -> notices(request, "/setnotices", "Mudou o que é avisado no Discord"));
        put("testdiscord", request -> daemon.ask("/testdiscord", request.body, 60));
        put("dropgithub", request -> {
            JsonObject answer = daemon.ask("/dropgithub", request.body);
            write(request, "acesso", "Desconectou o GitHub", "");
            return answer;
        });
        put("createproject", request -> project(request, "/createproject"));
        put("moreproject", request -> project(request, "/moreproject"));
        put("updateproject", request -> {
            JsonObject answer = daemon.ask("/updateproject", request.body);
            write(request, "servidor", "Mandou atualizar do GitHub", answer.get("name").getAsString() + " para a " + answer.get("version").getAsString());
            return answer;
        });
        put("dropproject", request -> {
            JsonObject answer = daemon.ask("/dropproject", request.body);
            write(request, "servidor", "Deixou de seguir no GitHub", answer.get("name").getAsString());
            return answer;
        });
        put("command", this::command);
        put("power", this::power);
        put("delete", this::delete);
        act("change", "servidor", request -> request.body.has("name") ? "Mudou o nome" : "Mudou a configuração", this::changed);
        put("eula", request -> {
            request.body.addProperty("user", request.account.username());
            daemon.ask("/eula", request.body);
            log(request, "servidor", "Aceitou a EULA", "");
            return new JsonObject();
        });
        act("reinstall", "servidor", request -> "Mandou reinstalar", request -> "");
        act("save", "arquivo", request -> request.body.has("version") ? "Editou" : "Criou", request -> request.text("path"));
        act("folder", "arquivo", request -> "Criou a pasta", request -> request.text("path"));
        act("move", "arquivo", request -> request.body.has("rename") ? "Mudou o nome de" : "Moveu", request -> paths(request) + " para " + (request.text("to").isEmpty() ? "a pasta do servidor" : request.text("to")));
        act("copy", "arquivo", request -> "Copiou", request -> request.text("path"));
        act("erase", "arquivo", request -> "Apagou", Web::paths);
        act("zip", "arquivo", request -> "Compactou", Web::paths);
        act("unzip", "arquivo", request -> "Extraiu", request -> request.text("path"));
        act("setoptions", "servidor", request -> "Mudou as opções do Minecraft", Web::options);
        act("settextures", "servidor", request -> request.text("link").isBlank() ? "Tirou o pacote de texturas" : "Mudou o pacote de texturas", request -> "");
        act("seticon", "servidor", request -> request.text("icon").isEmpty() ? "Tirou o ícone" : "Mudou o ícone", request -> "");
        act("player", "jogador", request -> PLAYERS.getOrDefault(request.text("action"), "Mudou"), request -> request.text("name").strip() + (request.body.has("reason") && !request.text("reason").isBlank() ? ", " + request.text("reason").strip() : ""));
        act("install", "arquivo", request -> "Instalou", request -> request.text("name"));
        act("uninstall", "arquivo", request -> "Removeu", request -> request.text("file"));
        act("turnaddon", "arquivo", request -> request.body.get("on").getAsBoolean() ? "Ligou o arquivo" : "Desligou o arquivo", request -> request.text("file"));
        act("makebackup", "backup", request -> request.body.has("world") ? "Mandou fazer um backup só do mundo" : "Mandou fazer um backup", request -> request.text("title"));
        act("labelbackup", "backup", request -> "Mudou o backup", request -> request.text("name") + (request.text("title").isBlank() ? "" : ", " + request.text("title").strip()) + (request.body.get("locked").getAsBoolean() ? ", protegido de apagar" : ""));
        act("dropbackup", "backup", request -> "Apagou o backup", request -> request.text("name"));
        act("restore", "backup", request -> "Mandou restaurar o backup", request -> request.text("name"));
        act("setagenda", "servidor", request -> request.body.has("id") ? "Mudou a agenda" : "Agendou", request -> request.text("name"));
        act("dropagenda", "servidor", request -> "Tirou da agenda", request -> request.text("name"));
        act("runagenda", "servidor", request -> "Rodou agora", request -> request.text("name"));
        routes.put("/api/upload", new Route(false, true, this::upload));
        server = HttpServer.create(new InetSocketAddress(host, port), 0);
        server.setExecutor(Executors.newVirtualThreadPerTaskExecutor());
        server.createContext("/", this::handle);
        server.start();
    }

    void stop() {
        server.stop(0);
    }

    private void put(String path, Handler handler) {
        routes.put("/api/" + path, new Route(false, false, handler));
    }

    /** One that the daemon does. It is written down only if it worked: most of the time it does not because of a typo. */
    private void act(String path, String kind, Words action, Words detail) {
        put(path, request -> {
            JsonObject answer = daemon.ask("/" + path, request.body, 600);
            log(request, kind, action.of(request), detail.of(request));
            return answer;
        });
    }

    // ---- accounts

    private JsonObject session(Request request) throws SQLException {
        JsonObject answer = new JsonObject();
        answer.addProperty("stage", request.account != null ? "in" : accounts.needsSetup() ? "setup" : "login");
        if (request.account != null) answer.addProperty("user", request.account.username());
        return answer;
    }

    private JsonObject setup(Request request) throws SQLException {
        Accounts.Pending pending = accounts.setup(request.text("code"), request.text("user"), request.text("password"), request.ip);
        JsonObject answer = new JsonObject();
        answer.addProperty("secret", pending.secret());
        answer.addProperty("qr", QrCode.svg(Totp.link(pending.username(), pending.secret())));
        return answer;
    }

    private JsonObject confirm(Request request) throws SQLException {
        return enter(request, accounts.confirm(request.text("totp"), request.ip), "Criou a conta");
    }

    private JsonObject login(Request request) throws SQLException {
        String user = request.text("user");
        try {
            return enter(request, accounts.login(user, request.text("password"), request.text("totp"), request.ip), "Entrou");
        } catch (Refusal e) {
            store.log(new Store.Entry(0, 0, user.matches("[A-Za-z0-9_.-]{1,20}") ? user : "?", "acesso", "Não conseguiu entrar", "", "", "", request.ip));
            throw e;
        }
    }

    private JsonObject enter(Request request, Accounts.Session session, String action) throws SQLException {
        cookie(request, session.token(), 7 * 24 * 3600);
        store.log(new Store.Entry(0, 0, session.username(), "acesso", action, "", "", "", request.ip));
        JsonObject answer = new JsonObject();
        answer.addProperty("user", session.username());
        return answer;
    }

    private JsonObject logout(Request request) throws SQLException {
        accounts.logout(request.token);
        cookie(request, "", 0);
        return new JsonObject();
    }

    private static void cookie(Request request, String value, int seconds) {
        request.exchange.getResponseHeaders().add("Set-Cookie", COOKIE + "=" + value + "; Path=/; HttpOnly; SameSite=Strict; Max-Age=" + seconds
                + (isLocal(request.exchange) ? "" : "; Secure"));
    }

    private JsonObject password(Request request) throws SQLException {
        accounts.changePassword(request.account, request.token, request.text("current"), request.text("next"), request.ip);
        store.log(new Store.Entry(0, 0, request.account.username(), "acesso", "Trocou a senha", "", "", "", request.ip));
        return new JsonObject();
    }

    // ---- the servers

    private JsonObject state(Request request) {
        JsonObject answer = daemon.ask("/state", request.body);
        for (JsonElement element : answer.getAsJsonArray("servers")) {
            JsonObject one = element.getAsJsonObject();
            names.put(one.get("id").getAsString(), one.get("name").getAsString());
        }
        answer.addProperty("panel", assets.version());
        return answer;
    }

    private JsonObject skin(Request request) {
        Skins.Skin skin = skins.of(request.text("name"));
        JsonObject answer = new JsonObject();
        answer.addProperty("kind", skin.kind().name());
        if (skin.kind() == Skins.Kind.OWN) answer.addProperty("code", skin.code());
        if (skin.slim()) answer.addProperty("slim", true);
        return answer;
    }

    private String nameOf(Request request, String server) {
        if (!names.containsKey(server)) state(request);
        return names.getOrDefault(server, server);
    }

    private JsonObject create(Request request) throws SQLException {
        request.body.addProperty("user", request.account.username());
        JsonObject answer = daemon.ask("/create", request.body, 90);
        String id = answer.get("id").getAsString(), what = answer.has("pack") ? "modpack " + answer.remove("pack").getAsString() : request.text("software") + " " + (request.body.has("version") ? request.text("version") : "");
        names.put(id, request.text("name").strip());
        store.log(new Store.Entry(0, 0, request.account.username(), "servidor", "Criou o servidor", what.strip() + (request.body.has("eula") && request.body.get("eula").getAsBoolean() ? ", e aceitou a EULA" : ""), id, nameOf(request, id), request.ip));
        return answer;
    }

    private JsonObject duplicate(Request request) throws SQLException {
        String from = nameOf(request, request.text("server"));
        JsonObject answer = daemon.ask("/duplicate", request.body);
        String id = answer.get("id").getAsString();
        names.put(id, request.text("name").strip());
        log(request, id, "servidor", "Criou o servidor", "cópia de " + from + (request.body.has("backup") ? ", do backup " + request.text("backup") : ""));
        return answer;
    }

    // ---- the repositories

    /** GitHub comes back to the address the panel was opened by, which only the browser knows. */
    private JsonObject connect(Request request) {
        String origin = request.exchange.getRequestHeaders().getFirst("Origin");
        if (origin == null) throw new Refusal(400, "Conecte o GitHub pelo navegador.");
        request.body.addProperty("origin", origin);
        return daemon.ask("/connectgithub", request.body);
    }

    private JsonObject notices(Request request, String path, String action) throws SQLException {
        JsonObject answer = daemon.ask(path, request.body, 60);
        write(request, "acesso", action, "");
        return answer;
    }

    /** Creates several servers at once, and each one is written down as if it had been made alone. */
    private JsonObject project(Request request, String path) throws SQLException {
        Set<String> before = ids(state(request));
        request.body.addProperty("user", request.account.username());
        JsonObject answer = daemon.ask(path, request.body, 90);
        boolean eula = request.body.has("eula") && request.body.get("eula").getAsBoolean();
        String project = path.equals("/createproject") ? answer.get("id").getAsString() : request.text("project");
        for (JsonElement element : state(request).getAsJsonArray("servers")) {
            JsonObject one = element.getAsJsonObject(), origin = one.getAsJsonObject("origin");
            if (before.contains(one.get("id").getAsString()) || origin == null || !origin.get("project").getAsString().equals(project)) continue;
            String what = one.get("program").getAsString() + " " + one.get("version").getAsString();
            log(request, one.get("id").getAsString(), "servidor", "Criou o servidor", what.strip() + ", da " + origin.get("version").getAsString() + " de " + origin.get("name").getAsString() + (eula && !one.has("proxy") ? ", e aceitou a EULA" : ""));
        }
        return answer;
    }

    private static Set<String> ids(JsonObject state) {
        Set<String> ids = new HashSet<>();
        state.getAsJsonArray("servers").forEach(one -> ids.add(one.getAsJsonObject().get("id").getAsString()));
        return ids;
    }

    /** The daemon says which version it is, and not the page. */
    private JsonObject version(Request request, String path, String action) throws SQLException {
        JsonObject answer = daemon.ask(path, request.body, 90);
        log(request, "servidor", action, "para " + answer.remove("name").getAsString());
        return answer;
    }

    /** What is asked of a server that is running is written down before it happens. */
    private JsonObject command(Request request) throws SQLException {
        String text = request.text("text").strip();
        log(request, "comando", "Comando", text.length() > 1000 ? text.substring(0, 1000) : text);
        return daemon.ask("/command", request.body);
    }

    private JsonObject power(Request request) throws SQLException {
        String action = ACTIONS.get(request.text("action"));
        if (action == null) throw new Refusal(400, "Ação desconhecida.");
        log(request, "servidor", action, "");
        return daemon.ask("/power", request.body);
    }

    /** The page asks for the name to be typed, and it is checked here too. */
    private JsonObject delete(Request request) throws SQLException {
        String name = nameOf(request, request.text("server"));
        if (!request.text("name").strip().equals(name)) throw new Refusal(400, "O nome não é o do servidor.");
        JsonObject answer = daemon.ask("/delete", request.body, 120);
        log(request, "servidor", "Apagou o servidor", "");
        names.remove(request.text("server"));
        return answer;
    }

    /** Which things, without the values: a variable may be a password. */
    private String changed(Request request) {
        if (request.body.has("name")) return request.text("name").strip();
        Map<String, String> known = new LinkedHashMap<>();
        known.put("memory", "memória RAM");
        known.put("java", "Java");
        known.put("port", "porta");
        known.put("internal", "quem conecta");
        known.put("extra", "portas extras");
        known.put("flags", "opções do Java");
        known.put("environment", "variáveis");
        known.put("again", "o que faz quando desliga sozinho");
        return known.entrySet().stream().filter(entry -> request.body.has(entry.getKey())).map(Map.Entry::getValue).collect(Collectors.joining(", "));
    }

    private static String options(Request request) {
        Map<String, String> known = new HashMap<>(Map.of("motd", "mensagem", "max-players", "máximo de jogadores", "gamemode", "modo de jogo", "force-gamemode", "modo ao entrar", "difficulty", "dificuldade", "pvp", "PvP", "allow-flight", "voo", "white-list", "whitelist", "online-mode", "contas originais"));
        known.putAll(Map.of("view-distance", "distância que se vê", "simulation-distance", "distância que se mexe", "spawn-protection", "proteção do nascimento", "allow-nether", "Nether", "spawn-monsters", "monstros", "enable-command-block", "blocos de comando"));
        return request.body.getAsJsonObject("values").keySet().stream().map(key -> known.getOrDefault(key, key)).collect(Collectors.joining(", "));
    }

    private static String paths(Request request) {
        List<String> paths = new ArrayList<>();
        request.body.getAsJsonArray("paths").forEach(path -> paths.add(path.getAsString()));
        return paths.size() <= 3 ? String.join(", ", paths) : String.join(", ", paths.subList(0, 3)) + " e mais " + (paths.size() - 3);
    }

    // ---- large files, which only pass through here

    private JsonObject upload(Request request) throws SQLException, IOException {
        Map<String, String> asked = query(request.exchange);
        String size = request.exchange.getRequestHeaders().getFirst("Content-Length");
        if (size == null) throw new Refusal(411, "Falta o tamanho do arquivo.");
        boolean pack = !asked.containsKey("server"); //to create a server with, which is what is written down
        JsonObject answer = daemon.send(pack ? only(asked, "id", "from", "total") : only(asked, "server", "path", "id", "from", "total"), request.exchange.getRequestBody(), Long.parseLong(size));
        if (!pack && answer.get("whole").getAsBoolean()) log(request, asked.get("server"), "arquivo", "Enviou", asked.get("path"));
        return answer;
    }

    /** For a link on the page. Only looks, so it needs no more than the cookie, which other sites cannot send. */
    private void download(HttpExchange exchange) throws IOException {
        try {
            String token = cookie(exchange);
            Store.Account account = accounts.of(token);
            if (account == null) throw new Refusal(401, "Sua sessão acabou. Entre de novo no painel.");
            if (!exchange.getRequestMethod().equals("GET")) throw new Refusal(403, "Pedido recusado.");
            Map<String, String> asked = query(exchange);
            String kind = asked.containsKey("backup") ? "backup" : asked.containsKey("players") ? "players" : "path";
            boolean backup = kind.equals("backup"), players = kind.equals("players");
            Request request = new Request(exchange, new JsonObject(), ip(exchange), token, account);
            if (!asked.containsKey("server") || !asked.containsKey(kind)) throw new Refusal(400, "Pedido incompleto.");
            HttpResponse<InputStream> response = daemon.open(only(asked, "server", kind));
            try (InputStream body = response.body()) {
                String path = backup ? asked.get("backup") + ".zip" : players ? nameOf(request, asked.get("server")).replace('/', ' ') + ".mrpack" : asked.get("path"), name = path.substring(path.lastIndexOf('/') + 1);
                log(request, asked.get("server"), backup ? "backup" : "arquivo", backup ? "Baixou o backup" : players ? "Baixou o pacote para quem joga" : "Baixou", backup ? asked.get("backup") : path);
                exchange.getResponseHeaders().set("Content-Type", "application/octet-stream");
                exchange.getResponseHeaders().set("Content-Disposition", "attachment; filename*=UTF-8''" + encode(name));
                long size = response.headers().firstValueAsLong("Content-Length").orElse(0);
                exchange.sendResponseHeaders(200, size == 0 ? -1 : size);
                if (size > 0) body.transferTo(exchange.getResponseBody());
            }
        } catch (Refusal e) {
            send(exchange, e.status, "text/plain", e.getMessage().getBytes(StandardCharsets.UTF_8));
        } catch (SQLException e) {
            send(exchange, 503, "text/plain", "O banco de dados não respondeu. Tente de novo em instantes.".getBytes(StandardCharsets.UTF_8));
        }
    }

    private static String encode(String text) {
        return URLEncoder.encode(text, StandardCharsets.UTF_8).replace("+", "%20");
    }

    private static Map<String, String> query(HttpExchange exchange) {
        Map<String, String> values = new HashMap<>();
        String text = exchange.getRequestURI().getRawQuery();
        if (text != null) for (String part : text.split("&")) {
            String[] sides = part.split("=", 2);
            values.put(URLDecoder.decode(sides[0], StandardCharsets.UTF_8), sides.length > 1 ? URLDecoder.decode(sides[1], StandardCharsets.UTF_8) : "");
        }
        return values;
    }

    /** What goes on to the daemon, written again so that nothing else does. */
    private static String only(Map<String, String> asked, String... names) {
        return Stream.of(names).map(name -> {
            if (!asked.containsKey(name)) throw new Refusal(400, "Pedido incompleto.");
            return name + "=" + encode(asked.get(name));
        }).collect(Collectors.joining("&"));
    }

    // ---- the log

    private void log(Request request, String kind, String action, String detail) throws SQLException {
        log(request, request.text("server"), kind, action, detail);
    }

    /** What isn't of a single server. */
    private void write(Request request, String kind, String action, String detail) throws SQLException {
        store.log(new Store.Entry(0, 0, request.account.username(), kind, action, detail.replaceAll("\\p{Cntrl}", " ").strip(), "", "", request.ip));
    }

    private void log(Request request, String server, String kind, String action, String detail) throws SQLException {
        store.log(new Store.Entry(0, 0, request.account.username(), kind, action, detail.replaceAll("\\p{Cntrl}", " ").strip(), server, nameOf(request, server), request.ip));
    }

    private JsonObject log(Request request) throws SQLException {
        String kind = request.text("kind");
        if (!kind.isEmpty() && !KINDS.contains(kind)) throw new Refusal(400, "Este tipo não existe.");
        List<Store.Entry> found = store.entries(new Store.Search(request.body.get("before").getAsLong(), request.text("search"), kind, request.text("server")), LOG_PAGE + 1);
        JsonArray entries = new JsonArray();
        for (Store.Entry entry : found.subList(0, Math.min(LOG_PAGE, found.size()))) {
            JsonObject json = new JsonObject();
            json.addProperty("id", entry.id());
            json.addProperty("kind", entry.kind());
            json.addProperty("at", entry.at());
            json.addProperty("user", entry.username());
            json.addProperty("action", entry.action());
            json.addProperty("detail", entry.detail());
            json.addProperty("server", entry.server());
            json.addProperty("name", entry.name());
            json.addProperty("ip", entry.ip());
            entries.add(json);
        }
        JsonObject answer = new JsonObject();
        answer.add("entries", entries);
        answer.addProperty("more", found.size() > LOG_PAGE);
        return answer;
    }

    // ---- HTTP

    private void handle(HttpExchange exchange) throws IOException {
        try (exchange) {
            var headers = exchange.getResponseHeaders();
            headers.set("Content-Security-Policy", policy("'self'"));
            headers.set("X-Content-Type-Options", "nosniff");
            headers.set("Referrer-Policy", "no-referrer");
            headers.set("Cache-Control", "no-store");
            String path = exchange.getRequestURI().getPath();
            if (!isLocal(exchange) && !"https".equals(exchange.getRequestHeaders().getFirst("X-Forwarded-Proto"))) {
                send(exchange, 403, "text/plain", "O painel só abre por HTTPS. Ative o HTTPS do domínio.".getBytes(StandardCharsets.UTF_8));
                return;
            }
            if (!isLocal(exchange)) headers.set("Strict-Transport-Security", "max-age=31536000");
            if (path.startsWith("/api/")) api(exchange, path);
            else if (path.equals("/download")) download(exchange);
            else file(exchange, path);
        }
    }

    /** Nothing from other sites, and no styles or scripts written in the page itself. The only form that leaves is the one that connects GitHub. */
    private static String policy(String styles) {
        return "default-src 'none'; script-src 'self'; style-src " + styles + "; img-src 'self' data: " + PICTURES + "; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action https://github.com; frame-ancestors 'none'";
    }

    private static boolean isText(String type) {
        return type.startsWith("text/") || type.equals("application/json");
    }

    private void file(HttpExchange exchange, String path) throws IOException {
        String name = Assets.nameOf(path);
        Assets.Asset asset = assets.files().get(name);
        if (asset == null || !exchange.getRequestMethod().equals("GET")) {
            send(exchange, 404, "text/plain", "Página não encontrada.".getBytes(StandardCharsets.UTF_8));
            return;
        }
        var headers = exchange.getResponseHeaders();
        if (name.equals(Assets.PAGE)) { //the editor writes its own styles, and proves with this word that it came with the page
            byte[] bytes = new byte[18];
            random.nextBytes(bytes);
            String nonce = Base64.getEncoder().encodeToString(bytes);
            headers.set("Content-Security-Policy", policy("'self' 'nonce-" + nonce + "'"));
            send(exchange, 200, asset.type(), new String(asset.body(), StandardCharsets.UTF_8).replace("{{nonce}}", nonce).replace("{{version}}", assets.version()).getBytes(StandardCharsets.UTF_8));
            return;
        }
        headers.set("Cache-Control", "public, max-age=31536000, immutable"); //another version has another name
        headers.set("Vary", "Accept-Encoding");
        String accepted = exchange.getRequestHeaders().getFirst("Accept-Encoding");
        boolean small = asset.small() != null && accepted != null && accepted.contains("gzip");
        if (small) headers.set("Content-Encoding", "gzip");
        send(exchange, 200, asset.type(), small ? asset.small() : asset.body());
    }

    private void api(HttpExchange exchange, String path) throws IOException {
        int status = 200;
        JsonObject answer;
        try {
            Route route = routes.get(path);
            if (route == null) throw new Refusal(404, "Endereço desconhecido.");
            //other sites can neither send this header nor this method without being asked first, and nobody answers them
            if (!exchange.getRequestMethod().equals("POST") || exchange.getRequestHeaders().getFirst("X-Yukirito") == null || !isSameOrigin(exchange)) {
                throw new Refusal(403, "Pedido recusado.");
            }
            String token = cookie(exchange);
            Store.Account account = accounts.of(token);
            if (!route.open && account == null) throw new Refusal(401, "Sua sessão acabou. Entre de novo.");
            if (route.raw) {
                send(exchange, 200, "application/json", route.handler.handle(new Request(exchange, new JsonObject(), ip(exchange), token, account)).toString().getBytes(StandardCharsets.UTF_8));
                return;
            }
            int most = account == null ? LARGEST : LARGEST_FILE; //a stranger has no file to send
            byte[] body = exchange.getRequestBody().readNBytes(most + 1);
            if (body.length > most) throw new Refusal(413, "Pedido grande demais.");
            answer = route.handler.handle(new Request(exchange, JsonParser.parseString(new String(body, StandardCharsets.UTF_8)).getAsJsonObject(), ip(exchange), token, account));
        } catch (Refusal e) {
            status = e.status;
            answer = error(e.getMessage());
        } catch (JsonParseException | IllegalStateException | NullPointerException | NumberFormatException e) {
            status = 400;
            answer = error("Pedido inválido.");
        } catch (SQLException e) {
            System.err.println("Erro no banco de dados em " + path + ": " + e.getMessage());
            status = 503;
            answer = error("O banco de dados não respondeu. Tente de novo em instantes.");
        } catch (RuntimeException | IOException e) {
            e.printStackTrace();
            status = 500;
            answer = error("O painel falhou. O motivo está no log dele.");
        }
        send(exchange, status, "application/json", answer.toString().getBytes(StandardCharsets.UTF_8));
    }

    private static JsonObject error(String text) {
        JsonObject json = new JsonObject();
        json.addProperty("error", text);
        return json;
    }

    private static void send(HttpExchange exchange, int status, String type, byte[] body) throws IOException {
        exchange.getResponseHeaders().set("Content-Type", isText(type) ? type + "; charset=utf-8" : type);
        exchange.sendResponseHeaders(status, body.length);
        exchange.getResponseBody().write(body);
    }

    private static String cookie(HttpExchange exchange) {
        for (String header : exchange.getRequestHeaders().getOrDefault("Cookie", List.of())) {
            for (String part : header.split(";")) if (part.strip().startsWith(COOKIE + "=")) return part.strip().substring(COOKIE.length() + 1);
        }
        return null;
    }

    /** Only somebody on this very machine: Traefik always says for whom it asks. */
    private static boolean isLocal(HttpExchange exchange) {
        return exchange.getRemoteAddress().getAddress().isLoopbackAddress() && exchange.getRequestHeaders().getFirst("X-Forwarded-For") == null;
    }

    private static boolean isSameOrigin(HttpExchange exchange) {
        String origin = exchange.getRequestHeaders().getFirst("Origin"), host = exchange.getRequestHeaders().getFirst("Host");
        if (origin == null) return true; //not from a browser on another site, those always tell
        try {
            return URI.create(origin).getRawAuthority() != null && URI.create(origin).getRawAuthority().equalsIgnoreCase(host);
        } catch (IllegalArgumentException e) {
            return false;
        }
    }

    /** The last address is the one Traefik saw, the ones before it can be made up. */
    private static String ip(HttpExchange exchange) {
        String forwarded = exchange.getRequestHeaders().getFirst("X-Forwarded-For");
        if (forwarded == null) return exchange.getRemoteAddress().getAddress().getHostAddress();
        String last = forwarded.substring(forwarded.lastIndexOf(',') + 1).strip();
        return last.matches("[0-9a-fA-F.:]{3,45}") ? last : "?";
    }
}
