package yukirito.daemon;

import com.google.gson.Gson;
import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParseException;
import com.google.gson.JsonParser;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.security.GeneralSecurityException;
import java.security.KeyFactory;
import java.security.MessageDigest;
import java.security.PrivateKey;
import java.security.SecureRandom;
import java.security.Signature;
import java.security.spec.PKCS8EncodedKeySpec;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Comparator;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * The repositories of GitHub. The public ones are read by anybody. For the private ones there is a GitHub App, which only this daemon has: it is
 * made on GitHub by whoever has the account, who chooses there which repositories it reads. It never writes anything.
 */
final class GitHub {

    /** @param name with its owner, as owner/name */
    record Repository(String name, String description, String branch, boolean isPrivate) {
    }

    /**
     * A release, or a commit of a branch.
     *
     * @param ref what the files are asked with
     * @param label what people call it
     * @param notes what its author says of it
     * @param early if the author says it isn't finished
     */
    record Version(String id, String ref, String label, String notes, long at, boolean early, List<Asset> assets) {
    }

    /** @param sum in SHA-256, or null if GitHub doesn't tell it */
    record Asset(long id, String name, long size, String sum) {
    }

    /** What is kept of the App, in data/github.json. @param key what it signs with */
    private record App(long id, String slug, String owner, String page, String key) {
    }

    private record Token(String text, long until) {
    }

    static final String REPOSITORY = "[A-Za-z0-9][A-Za-z0-9-]{0,38}/[A-Za-z0-9._-]{1,100}";
    private static final int LARGEST_ANSWER = 16 << 20, SHOWN = 30, MOST_NOTES = 20_000, MOST_JUMPS = 5;
    private static final long LARGEST = 2L << 30, HOUR = 3_600_000;
    private static final Gson GSON = new Gson();

    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).followRedirects(HttpClient.Redirect.NEVER).build();
    private final URI api;
    private final Path file;
    private volatile App app;
    /** By the repository. */
    private final Map<String, Token> tokens = new ConcurrentHashMap<>();
    /** What GitHub has to bring back for the App to be ours, and until when. */
    private String state = "";
    private long stateUntil;

    GitHub(Path data) throws IOException {
        this(data, "https://api.github.com");
    }

    /** @param api another one only in the tests */
    GitHub(Path data, String api) throws IOException {
        this.api = URI.create(api);
        file = data.resolve("github.json");
        if (!Files.exists(file)) return;
        try {
            app = GSON.fromJson(Files.readString(file), App.class);
        } catch (JsonParseException e) {
            System.err.println("O arquivo github.json foi deixado de lado: conecte o GitHub de novo.");
        }
    }

    // ---- the connection

    /** What the page shows. The key is never in it. */
    JsonObject status() {
        JsonObject answer = new JsonObject();
        App app = this.app;
        answer.addProperty("connected", app != null);
        if (app == null) return answer;
        answer.addProperty("owner", app.owner);
        answer.addProperty("choose", "https://github.com/apps/" + app.slug + "/installations/new");
        answer.addProperty("page", app.page);
        return answer;
    }

    /**
     * What the page sends to GitHub, for an App to be made there with nothing to fill in.
     *
     * @param origin the address of the panel, where GitHub comes back to
     * @param organization whose it will be, or empty for whoever is on GitHub
     */
    synchronized JsonObject connect(String origin, String organization) {
        if (app != null) throw new IllegalArgumentException("O GitHub já está conectado.");
        if (!origin.matches("https?://[A-Za-z0-9.:\\[\\]-]{1,255}")) throw new IllegalArgumentException("Pedido inválido.");
        if (!organization.isEmpty() && !organization.matches("[A-Za-z0-9][A-Za-z0-9-]{0,38}")) throw new IllegalArgumentException("Esse não é o nome de uma organização do GitHub.");
        state = random(32);
        stateUntil = System.currentTimeMillis() + HOUR;
        JsonObject manifest = new JsonObject(), permissions = new JsonObject();
        permissions.addProperty("contents", "read");
        permissions.addProperty("metadata", "read");
        manifest.addProperty("name", "Yukirito " + random(6)); //no two on GitHub have the same name
        manifest.addProperty("url", origin);
        manifest.addProperty("redirect_url", origin + "/admin/github");
        manifest.addProperty("setup_url", origin + "/admin/github");
        manifest.addProperty("public", false);
        manifest.add("default_permissions", permissions);
        manifest.add("default_events", new JsonArray());
        JsonObject answer = new JsonObject();
        answer.addProperty("url", "https://github.com/" + (organization.isEmpty() ? "" : "organizations/" + organization + "/") + "settings/apps/new?state=" + state);
        answer.addProperty("manifest", manifest.toString());
        return answer;
    }

    /** GitHub came back: the App exists, and its key is asked for, which is only given once. */
    synchronized JsonObject connected(String code, String given) throws IOException {
        if (state.isEmpty() || System.currentTimeMillis() > stateUntil || !MessageDigest.isEqual(state.getBytes(StandardCharsets.UTF_8), given.getBytes(StandardCharsets.UTF_8)) || !code.matches("[A-Za-z0-9_-]{1,200}")) {
            throw new IllegalArgumentException("Esse pedido de conexão não vale mais. Clique em Conectar o GitHub de novo.");
        }
        state = "";
        JsonObject made = json("POST", "/app-manifests/" + code + "/conversions", null).getAsJsonObject();
        App fresh = new App(made.get("id").getAsLong(), made.get("slug").getAsString(), made.getAsJsonObject("owner").get("login").getAsString(), made.get("html_url").getAsString(), made.get("pem").getAsString());
        if (!fresh.slug.matches("[A-Za-z0-9-]{1,100}") || !fresh.page.startsWith("https://github.com/")) throw new IOException("o GitHub respondeu algo que não se entende");
        key(fresh.key); //tells now if it can't be read
        Path whole = file.resolveSibling("github.novo");
        Files.writeString(whole, GSON.toJson(fresh));
        Identity.permit(whole, "rw-------");
        Files.move(whole, file, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
        app = fresh;
        return status();
    }

    /** Only here: the App stays on GitHub until somebody erases it there. */
    synchronized void forget() throws IOException {
        Files.deleteIfExists(file);
        app = null;
        tokens.clear();
    }

    private static String random(int length) {
        String letters = "abcdefghijkmnpqrstuvwxyz23456789";
        return new SecureRandom().ints(length, 0, letters.length()).collect(StringBuilder::new, (text, at) -> text.append(letters.charAt(at)), StringBuilder::append).toString();
    }

    /** What says that a request is of the App. Counts for a few minutes. */
    private static String sign(App app) throws IOException {
        Base64.Encoder encoder = Base64.getUrlEncoder().withoutPadding();
        long now = System.currentTimeMillis() / 1000;
        String text = encoder.encodeToString("{\"alg\":\"RS256\",\"typ\":\"JWT\"}".getBytes(StandardCharsets.UTF_8)) + "."
                + encoder.encodeToString(("{\"iat\":" + (now - 60) + ",\"exp\":" + (now + 8 * 60) + ",\"iss\":\"" + app.id + "\"}").getBytes(StandardCharsets.UTF_8));
        try {
            Signature signature = Signature.getInstance("SHA256withRSA");
            signature.initSign(key(app.key));
            signature.update(text.getBytes(StandardCharsets.UTF_8));
            return text + "." + encoder.encodeToString(signature.sign());
        } catch (GeneralSecurityException e) {
            throw new IOException("a chave do GitHub não serve: conecte de novo");
        }
    }

    /** GitHub writes it in an older form than the one Java reads, which is the same with a few bytes before. */
    private static PrivateKey key(String pem) throws IOException {
        try {
            byte[] bytes = Base64.getMimeDecoder().decode(pem.replaceAll("-----[A-Z ]+-----", ""));
            if (pem.contains("BEGIN RSA PRIVATE KEY")) {
                byte[] kind = HexFormat.of().parseHex("020100300d06092a864886f70d0101010500"); //version 0, and that it is RSA
                bytes = piece(0x30, join(kind, piece(0x04, bytes)));
            }
            return KeyFactory.getInstance("RSA").generatePrivate(new PKCS8EncodedKeySpec(bytes));
        } catch (GeneralSecurityException | IllegalArgumentException e) {
            throw new IOException("a chave que o GitHub mandou não serve");
        }
    }

    private static byte[] join(byte[] a, byte[] b) {
        ByteArrayOutputStream all = new ByteArrayOutputStream();
        all.writeBytes(a);
        all.writeBytes(b);
        return all.toByteArray();
    }

    private static byte[] piece(int tag, byte[] content) {
        byte[] length = content.length < 128 ? new byte[]{(byte) content.length} : content.length < 256 ? new byte[]{(byte) 0x81, (byte) content.length}
                : new byte[]{(byte) 0x82, (byte) (content.length >> 8), (byte) content.length};
        return join(join(new byte[]{(byte) tag}, length), content);
    }

    /** For one repository, or null if the App doesn't read it: a public one doesn't need it. */
    private String token(String repository) throws IOException {
        App app = this.app;
        if (app == null) return null;
        Token known = tokens.get(repository.toLowerCase());
        if (known != null && System.currentTimeMillis() < known.until) return known.text;
        long installation;
        try {
            installation = json("GET", "/repos/" + repository + "/installation", sign(app)).getAsJsonObject().get("id").getAsLong();
        } catch (Downloads.Missing e) {
            return null;
        }
        Token fresh = open(installation, app);
        tokens.put(repository.toLowerCase(), fresh);
        return fresh.text;
    }

    private Token open(long installation, App app) throws IOException {
        String text = json("POST", "/app/installations/" + installation + "/access_tokens", sign(app)).getAsJsonObject().get("token").getAsString();
        return new Token(text, System.currentTimeMillis() + HOUR * 5 / 6); //they count for an hour
    }

    /** Those the App was allowed to read. */
    List<Repository> repositories() throws IOException {
        App app = this.app;
        List<Repository> all = new ArrayList<>();
        if (app == null) return all;
        for (JsonElement installation : json("GET", "/app/installations?per_page=100", sign(app)).getAsJsonArray()) {
            Token token = open(installation.getAsJsonObject().get("id").getAsLong(), app);
            for (int page = 1; page <= 10; page++) {
                JsonArray found = json("GET", "/installation/repositories?per_page=100&page=" + page, token.text).getAsJsonObject().getAsJsonArray("repositories");
                found.forEach(one -> all.add(repository(one.getAsJsonObject())));
                if (found.size() < 100) break;
            }
        }
        all.sort(Comparator.comparing(Repository::name, String.CASE_INSENSITIVE_ORDER));
        return all;
    }

    // ---- what is in a repository

    /** @param given as somebody writes or pastes it */
    static String nameOf(String given) {
        String name = given.strip().replaceFirst("^(https?://)?(www\\.)?github\\.com/", "").replaceFirst("[?#].*$", "").replaceFirst("(\\.git)?/?$", "");
        String[] parts = name.split("/");
        if (parts.length > 2) name = parts[0] + "/" + parts[1]; //a page inside of it
        if (!name.matches(REPOSITORY) || name.endsWith("/.") || name.endsWith("/..")) throw new IllegalArgumentException("Escreva o repositório como dono/nome, ou cole o endereço dele no GitHub.");
        return name;
    }

    private static Repository repository(JsonObject json) {
        return new Repository(json.get("full_name").getAsString(), text(json, "description"), json.get("default_branch").getAsString(), json.get("private").getAsBoolean());
    }

    private static String text(JsonObject json, String field) {
        return json.has(field) && json.get(field).isJsonPrimitive() ? json.get(field).getAsString() : "";
    }

    Repository find(String name) throws IOException {
        try {
            return repository(json("GET", "/repos/" + name, token(name)).getAsJsonObject());
        } catch (Downloads.Missing e) {
            throw new IllegalArgumentException("O repositório " + name + " não existe ou é privado." + (app == null ? " Se for seu, conecte o GitHub em Administração." : " Se for seu, deixe o Yukirito ler ele, em Escolher repositórios."));
        }
    }

    /** Newest first. @param branch empty for the releases */
    List<Version> versions(String repository, String branch) throws IOException {
        String token = token(repository);
        List<Version> all = new ArrayList<>();
        if (branch.isEmpty()) {
            for (JsonElement element : json("GET", "/repos/" + repository + "/releases?per_page=" + SHOWN, token).getAsJsonArray()) {
                JsonObject one = element.getAsJsonObject();
                if (one.get("draft").getAsBoolean() || text(one, "published_at").isEmpty()) continue;
                List<Asset> assets = new ArrayList<>();
                for (JsonElement each : one.getAsJsonArray("assets")) {
                    JsonObject asset = each.getAsJsonObject();
                    String sum = text(asset, "digest");
                    assets.add(new Asset(asset.get("id").getAsLong(), asset.get("name").getAsString(), asset.get("size").getAsLong(), sum.startsWith("sha256:") ? sum.substring(7) : null));
                }
                String tag = one.get("tag_name").getAsString();
                all.add(new Version("release-" + one.get("id").getAsLong(), "refs/tags/" + tag, tag, shorten(text(one, "body")), at(text(one, "published_at")), one.get("prerelease").getAsBoolean(), assets));
            }
            all.sort(Comparator.comparingLong(Version::at).reversed());
            return all;
        }
        try {
            for (JsonElement element : json("GET", "/repos/" + repository + "/commits?per_page=" + SHOWN + "&sha=" + encode(branch), token).getAsJsonArray()) {
                JsonObject one = element.getAsJsonObject(), commit = one.getAsJsonObject("commit");
                String sum = one.get("sha").getAsString();
                all.add(new Version(sum, sum, sum.substring(0, 7), shorten(text(commit, "message")), at(text(commit.getAsJsonObject("committer"), "date")), false, List.of()));
            }
        } catch (Downloads.Missing e) {
            throw new IllegalArgumentException("O repositório " + repository + " não tem a branch " + branch + ".");
        }
        return all;
    }

    private static String shorten(String notes) {
        return notes.length() > MOST_NOTES ? notes.substring(0, MOST_NOTES) : notes;
    }

    private static long at(String date) {
        return Instant.parse(date).toEpochMilli();
    }

    /** Its yukirito.json, in a version of it. */
    Manifest manifest(String repository, Version version) throws IOException {
        try (InputStream input = open("GET", api + "/repos/" + repository + "/contents/" + Manifest.FILE + "?ref=" + encode(version.ref), token(repository), "application/vnd.github.raw+json").body()) {
            byte[] bytes = input.readNBytes(Manifest.LARGEST + 1);
            if (bytes.length > Manifest.LARGEST) throw new IllegalArgumentException("O " + Manifest.FILE + " é grande demais.");
            return Manifest.read(new String(bytes, StandardCharsets.UTF_8));
        } catch (Downloads.Missing e) {
            throw new IllegalArgumentException("O repositório " + repository + " não tem o arquivo " + Manifest.FILE + " na versão " + version.label + ". É ele que diz quais são os servidores.");
        }
    }

    /** All of it, in a .zip with a folder that has everything. */
    void archive(String repository, Version version, Path target, Downloads.Watcher watcher) throws IOException {
        fetch(api + "/repos/" + repository + "/zipball/" + encode(version.ref).replace("%2F", "/"), token(repository), "application/vnd.github+json", target, 0, null, watcher);
    }

    void asset(String repository, Asset asset, Path target, Downloads.Watcher watcher) throws IOException {
        fetch(api + "/repos/" + repository + "/releases/assets/" + asset.id, token(repository), "application/octet-stream", target, asset.size, asset.sum, watcher);
    }

    // ---- asking

    private static String encode(String text) {
        return URLEncoder.encode(text, StandardCharsets.UTF_8).replace("+", "%20");
    }

    private JsonElement json(String method, String path, String token) throws IOException {
        try (InputStream input = open(method, api + path, token, "application/vnd.github+json").body()) {
            byte[] bytes = input.readNBytes(LARGEST_ANSWER + 1);
            if (bytes.length > LARGEST_ANSWER) throw new IOException("a resposta do GitHub é grande demais");
            return JsonParser.parseString(new String(bytes, StandardCharsets.UTF_8));
        } catch (JsonParseException e) {
            throw new IOException("o GitHub respondeu algo que não se entende");
        }
    }

    /** It is only left there if it is whole. */
    private void fetch(String url, String token, String kind, Path target, long size, String sum, Downloads.Watcher watcher) throws IOException {
        boolean whole = false;
        try {
            Downloads.Answer answer = open("GET", url, token, kind);
            long expected = size > 0 ? size : answer.length(), total = 0;
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] buffer = new byte[1 << 16];
            watcher.at(0, expected);
            try (InputStream body = answer.body(); OutputStream output = Files.newOutputStream(target)) {
                for (int count; (count = body.read(buffer)) > 0; ) {
                    total += count;
                    if (Thread.currentThread().isInterrupted()) throw new IOException("parou no meio");
                    if (total > LARGEST) throw new IOException("o arquivo é grande demais");
                    digest.update(buffer, 0, count);
                    output.write(buffer, 0, count);
                    watcher.at(total, expected);
                }
            }
            if (expected > 0 && total != expected) throw new IOException("o arquivo veio pela metade");
            if (sum != null && !HexFormat.of().formatHex(digest.digest()).equalsIgnoreCase(sum)) throw new IOException("o arquivo não é o que foi publicado: a soma SHA-256 é outra");
            whole = true;
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException(e);
        } finally {
            if (!whole) Files.deleteIfExists(target);
        }
    }

    /** The files are in other machines, which GitHub leads to. The token is only for its API, and never goes with it. */
    private Downloads.Answer open(String method, String url, String token, String kind) throws IOException {
        URI at = URI.create(url);
        for (int jump = 0; jump <= MOST_JUMPS; jump++) {
            boolean ours = at.getScheme().equals(api.getScheme()) && at.getRawAuthority().equals(api.getRawAuthority());
            if (!api.getScheme().equals(at.getScheme())) throw new IOException("só se baixa por HTTPS");
            HttpRequest.Builder request = HttpRequest.newBuilder(at).timeout(Duration.ofMinutes(2)).header("User-Agent", "yukirito").method(method, HttpRequest.BodyPublishers.noBody());
            if (ours) {
                request.header("Accept", kind).header("X-GitHub-Api-Version", "2022-11-28");
                if (token != null) request.header("Authorization", "Bearer " + token);
            }
            HttpResponse<InputStream> response;
            try {
                response = http.send(request.build(), HttpResponse.BodyHandlers.ofInputStream());
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                throw new IOException("parou no meio");
            } catch (IOException e) {
                throw new IOException("o GitHub não respondeu", e);
            }
            int status = response.statusCode();
            if (status == 200 || status == 201) return new Downloads.Answer(response.body(), response.headers().firstValueAsLong("Content-Length").orElse(0));
            response.body().close();
            if (status == 301 || status == 302 || status == 307 || status == 308) {
                try {
                    at = at.resolve(response.headers().firstValue("Location").orElseThrow(() -> new IOException("o GitHub respondeu algo que não se entende")));
                } catch (IllegalArgumentException e) {
                    throw new IOException("o GitHub respondeu algo que não se entende");
                }
                continue;
            }
            if (status == 404 || status == 409 || status == 422) throw new Downloads.Missing(at.getHost() + at.getPath()); //409 is of an empty repository, and 422 of a branch that isn't there
            if ((status == 403 || status == 429) && response.headers().firstValue("x-ratelimit-remaining").orElse("").equals("0")) {
                long until = response.headers().firstValueAsLong("x-ratelimit-reset").orElse(0);
                throw new IOException("o GitHub já foi perguntado vezes demais" + (until > 0 ? ". Tente depois das " + DateTimeFormatter.ofPattern("HH:mm").format(Instant.ofEpochSecond(until).atZone(ZoneId.systemDefault())) : "") + (app == null ? ". Com o GitHub conectado, o limite é bem maior" : ""));
            }
            if (status == 401) tokens.clear();
            if (status == 401) throw new IOException("o GitHub não aceitou a conexão: desconecte e conecte de novo");
            throw new IOException("o GitHub respondeu com o erro " + status);
        }
        throw new IOException("o GitHub deu voltas demais");
    }
}
