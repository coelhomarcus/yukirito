package yukirito.daemon;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;

import java.io.IOException;
import java.io.InputStream;
import java.nio.channels.Channels;
import java.nio.file.Files;
import java.nio.file.NoSuchFileException;
import java.nio.file.NotDirectoryException;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

/** The plugins or mods of a server, or the datapacks of its world: which are in its folder, and those that come from the catalogue. */
final class Addons {

    private record Sum(long size, long modified, String sha1) {
    }

    private record Called(long size, long modified, String name) {
    }

    private record Commands(long size, long modified, List<String> names) {
    }

    private record Asks(long size, long modified, Needs needs) {
    }

    /** @param release null if the catalogue does not know the file */
    record Installed(Folder.Entry file, String sha1, JsonObject release) {
        String project() {
            return release == null ? null : release.get("project_id").getAsString();
        }

        boolean isOff() {
            return Addons.isOff(file.name());
        }
    }

    private static final long FIRST_LOOK = 60_000, NEXT_LOOK = 6 * 3_600_000;
    private static final int MOST_RELEASES = 30, MOST_TESTS = 10, DEEPEST = 30, MOST_NEEDS = 200, MOST_NEWS = 40, LONGEST_NEWS = 30_000;
    /** At the end of the name of one that the programs must not read. */
    private static final String OFF = ".disabled";

    private final Servers servers;
    private final Modrinth modrinth;
    /** Of the files already read, by the server and the name. */
    private final Map<String, Sum> sums = new ConcurrentHashMap<>();
    /** What each one calls itself, by the server and the name of the file. */
    private final Map<String, Called> names = new ConcurrentHashMap<>();
    /** What each mod needs, by the server and the name of the file. */
    private final Map<String, Asks> needs = new ConcurrentHashMap<>();
    /** The commands of each plugin, by the server and the name of the file. */
    private final Map<String, Commands> commands = new ConcurrentHashMap<>();
    /** The servers where something is being installed or removed. */
    private final Set<String> working;
    /** The same for the datapacks, null in the one that is already of them. */
    private final Addons datapacks;

    Addons(Servers servers, Modrinth modrinth) {
        this.servers = servers;
        this.modrinth = modrinth;
        working = ConcurrentHashMap.newKeySet();
        datapacks = new Addons(this);
    }

    private Addons(Addons others) {
        servers = others.servers;
        modrinth = others.modrinth;
        working = others.working;
        datapacks = null;
    }

    Addons datapacks() {
        return datapacks;
    }

    private Modrinth.Place place(Server server) throws IOException {
        if (datapacks == null) {
            String version = server.read(one -> one.version);
            Modrinth.Place place = servers.software(server.read(one -> one.software)).isProxy() ? null : Modrinth.datapacks(Worlds.main(server.folder), version);
            if (place == null) throw new IllegalArgumentException("Este servidor não usa datapacks: eles existem a partir do Minecraft 1.13.");
            return place;
        }
        Modrinth.Place place = server.read(one -> Modrinth.place(one.software, one.version));
        if (place == null) throw new IllegalArgumentException("Este programa não usa plugins nem mods.");
        return place;
    }

    static boolean isOff(String name) {
        return name.endsWith(OFF);
    }

    /** The name of one of the folder, on or off. */
    private static String checked(String file, Modrinth.Place place) {
        Modrinth.named(isOff(file) ? file.substring(0, file.length() - OFF.length()) : file, place);
        return file;
    }

    // ---- what is there

    /** Looks from time to time for newer ones, so that who never opens the list knows of them too. */
    void start() {
        Thread.ofVirtual().name("novidades").start(() -> {
            try {
                for (long pause = FIRST_LOOK; !servers.isClosing(); pause = NEXT_LOOK) {
                    Thread.sleep(pause);
                    for (Server server : servers.all()) {
                        if (server.read(one -> one.install) != Definition.Install.READY || server.read(one -> Modrinth.place(one.software, one.version)) == null) continue;
                        try {
                            list(server);
                        } catch (IOException | RuntimeException e) {
                            System.err.println("Não deu para ver se há plugins mais novos em " + server.id + ": " + e.getMessage());
                        }
                    }
                }
            } catch (InterruptedException ignored) {
            }
        });
    }

    /** Each one of the folder, those that are off too. What the catalogue tells of them is missing if it does not answer. */
    JsonObject list(Server server) throws IOException {
        Modrinth.Place place = place(server);
        JsonObject answer = new JsonObject();
        List<Installed> all;
        Map<String, JsonObject> projects = Map.of();
        JsonObject newest = new JsonObject();
        try {
            all = installed(server, place, true);
            projects = modrinth.projects(all.stream().map(Installed::project).filter(id -> id != null).distinct().toList());
            //whoever has a finished one is only told of another finished one
            for (boolean finished : new boolean[]{true, false}) {
                List<String> those = all.stream().filter(one -> one.release != null && isFinished(one.release) == finished).map(Installed::sha1).toList();
                if (!those.isEmpty()) modrinth.newest(place, those, finished).asMap().forEach(newest::add);
            }
        } catch (IOException e) {
            all = files(server, place, true).stream().map(file -> new Installed(file, "", null)).toList();
            answer.addProperty("silent", true);
        }
        JsonArray list = new JsonArray();
        int updates = 0;
        for (Installed one : all) {
            JsonObject json = new JsonObject();
            json.addProperty("file", one.file.name());
            json.addProperty("size", one.file.size());
            if (one.isOff()) json.addProperty("off", true);
            String settings = datapacks == null ? null : settings(server, place, one.file);
            if (settings != null) json.addProperty("settings", settings);
            JsonObject project = one.release == null ? null : projects.get(one.project());
            if (project != null) {
                describe(json, project);
                json.addProperty("version", one.release.get("version_number").getAsString());
                JsonObject next = newest.has(one.sha1) ? newest.getAsJsonObject(one.sha1) : null;
                if (next != null && isNewer(next, one.release)) {
                    JsonObject update = new JsonObject();
                    update.addProperty("id", next.get("id").getAsString());
                    update.addProperty("version", next.get("version_number").getAsString());
                    json.add("update", update);
                    if (!one.isOff()) updates++;
                }
            }
            list.add(json);
        }
        answer.add("installed", list);
        //those of a modpack change with it
        if (datapacks != null && !answer.has("silent")) server.updates(server.read(one -> one.pack) == null ? updates : 0);
        Map<String, List<String>> missing = datapacks == null ? Map.of() : missing(server, place);
        if (!missing.isEmpty()) {
            JsonArray those = new JsonArray();
            missing.forEach((id, by) -> {
                JsonObject json = new JsonObject();
                json.addProperty("id", id);
                JsonArray names = new JsonArray();
                by.forEach(names::add);
                json.add("by", names);
                those.add(json);
            });
            for (Folder.Entry file : files(server, place, true)) {
                Needs brings = isOff(file.name()) ? needs(server, place, file) : null;
                if (brings != null) for (JsonElement each : those) if (brings.has(each.getAsJsonObject().get("id").getAsString())) each.getAsJsonObject().addProperty("off", file.name());
            }
            answer.add("missing", those);
        }
        return answer;
    }

    /** What its plugins let one type on the console, as they say. */
    JsonArray commands(Server server) throws IOException {
        Modrinth.Place place = server.read(one -> Modrinth.place(one.software, one.version));
        Set<String> all = new java.util.TreeSet<>();
        if (place != null && place.folder().equals("plugins") && !servers.software(server.read(one -> one.software)).isProxy()) {
            for (Folder.Entry file : files(server, place, false)) {
                String path = place.folder() + "/" + file.name(), key = server.id + "/" + path;
                Commands known = commands.get(key);
                if (known == null || known.size != file.size() || known.modified != file.modified()) {
                    List<String> names = List.of();
                    try (InputStream input = Channels.newInputStream(server.folder.read(path))) {
                        names = Descriptor.commands(input);
                    } catch (IOException ignored) { //it isn't a whole .jar, or went away in the meantime
                    }
                    commands.put(key, known = new Commands(file.size(), file.modified(), names));
                }
                all.addAll(known.names);
            }
        }
        JsonArray list = new JsonArray();
        all.forEach(list::add);
        return list;
    }

    boolean isWorking(Server server) {
        return working.contains(server.id);
    }

    /** The mods that others ask for and aren't here, each one with the files that ask. One that is on with everything has none, whatever they say. */
    Map<String, List<String>> missing(Server server, Modrinth.Place place) throws IOException {
        Map<String, List<String>> missing = Map.of();
        if (place.folder().equals("mods") && (server.unit.state() != Unit.State.ON || server.isOutdated())) {
            Map<String, Needs> all = new LinkedHashMap<>();
            for (Folder.Entry file : files(server, place, false)) {
                Needs each = needs(server, place, file);
                if (each != null) all.put(file.name(), each);
            }
            missing = Needs.missing(all);
        }
        server.missing(missing.size());
        return missing;
    }

    /** Null if it went away in the meantime. */
    Needs needs(Server server, Modrinth.Place place, Folder.Entry file) throws IOException {
        String path = place.folder() + "/" + file.name(), key = server.id + "/" + path;
        Asks known = needs.get(key);
        if (known != null && known.size == file.size() && known.modified == file.modified()) return known.needs;
        try {
            needs.put(key, known = new Asks(file.size(), file.modified(), Modpack.needs(server.folder, path, server.read(one -> one.software))));
        } catch (NoSuchFileException e) {
            return null;
        }
        return known.needs;
    }

    static boolean isNewer(JsonObject next, JsonObject now) {
        return !next.get("id").equals(now.get("id")) && at(next) > at(now);
    }

    static boolean isFinished(JsonObject release) {
        return release.get("version_type").getAsString().equals("release");
    }

    private static long at(JsonObject release) {
        return Instant.parse(release.get("date_published").getAsString()).toEpochMilli();
    }

    static void describe(JsonObject json, JsonObject project) {
        json.addProperty("project", project.has("project_id") ? project.get("project_id").getAsString() : project.get("id").getAsString());
        json.addProperty("title", project.get("title").getAsString());
        json.addProperty("slug", project.get("slug").getAsString());
        if (project.has("icon_url") && !project.get("icon_url").isJsonNull() && !project.get("icon_url").getAsString().isEmpty()) json.addProperty("icon", project.get("icon_url").getAsString());
    }

    /** @param off if those that are off come too */
    private static List<Folder.Entry> files(Server server, Modrinth.Place place, boolean off) throws IOException {
        try {
            return server.folder.list(place.folder()).stream().filter(one -> !one.folder() && !one.link() && (one.name().toLowerCase().endsWith(place.ending()) || off && one.name().toLowerCase().endsWith(place.ending() + OFF) && isOff(one.name()))).toList();
        } catch (NoSuchFileException | NotDirectoryException e) { //it is made at the first start
            return List.of();
        }
    }

    List<Installed> installed(Server server, Modrinth.Place place, boolean off) throws IOException {
        Map<Folder.Entry, String> files = new LinkedHashMap<>();
        for (Folder.Entry file : files(server, place, off)) {
            try {
                files.put(file, sum(server, place.folder() + "/" + file.name(), file));
            } catch (NoSuchFileException ignored) { //it went away in the meantime
            }
        }
        JsonObject known = files.isEmpty() ? new JsonObject() : modrinth.known(new LinkedHashSet<>(files.values()));
        List<Installed> all = new ArrayList<>();
        files.forEach((file, sha1) -> all.add(new Installed(file, sha1, known.has(sha1) ? known.getAsJsonObject(sha1) : null)));
        return all;
    }

    /** Where what it lets change is: the file, if there is one with a known name, or its folder, with a / at the end. Null before it starts for the first time. */
    private String settings(Server server, Modrinth.Place place, Folder.Entry file) throws IOException {
        String path = place.folder() + "/" + file.name(), where = place.folder().equals("mods") ? "config" : place.folder();
        Called known = names.get(server.id + "/" + path);
        if (known == null || known.size != file.size() || known.modified != file.modified()) {
            String name;
            try (InputStream input = Channels.newInputStream(server.folder.read(path))) {
                name = Descriptor.name(input, server.read(one -> one.software));
            } catch (IOException e) { //it isn't a whole .jar, or went away in the meantime
                name = "";
            }
            names.put(server.id + "/" + path, known = new Called(file.size(), file.modified(), name));
        }
        String name = known.name;
        if (name.isEmpty()) return null;
        try {
            List<Folder.Entry> all = server.folder.list(where).stream().filter(one -> !one.link()).toList();
            for (Folder.Entry one : all) {
                if (!one.folder() || !one.name().equals(name)) continue;
                for (Folder.Entry inside : server.folder.list(where + "/" + name)) if (!inside.folder() && !inside.link() && inside.name().matches("config\\.(yml|yaml|conf|toml|json)")) return where + "/" + name + "/" + inside.name();
                return where + "/" + name + "/";
            }
            for (Folder.Entry one : all) if (where.equals("config") && !one.folder() && (one.name().startsWith(name + ".") || one.name().startsWith(name + "-"))) return where + "/" + one.name();
        } catch (NoSuchFileException | NotDirectoryException e) { //it is made at the first start
            return null;
        }
        return null;
    }

    private String sum(Server server, String path, Folder.Entry file) throws IOException {
        Sum known = sums.get(server.id + "/" + path);
        if (known != null && known.size == file.size() && known.modified == file.modified()) return known.sha1;
        String sha1 = sum(Channels.newInputStream(server.folder.read(path)));
        sums.put(server.id + "/" + path, new Sum(file.size(), file.modified(), sha1));
        return sha1;
    }

    /** In SHA-1, as the catalogue knows them. */
    static String sum(InputStream content) throws IOException {
        try (InputStream input = content) {
            MessageDigest digest = MessageDigest.getInstance("SHA-1");
            byte[] buffer = new byte[1 << 16];
            for (int count; (count = input.read(buffer)) > 0; ) digest.update(buffer, 0, count);
            return HexFormat.of().formatHex(digest.digest());
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    // ---- in another version

    /** @param next the release that serves in the other version, null if it stays as it is */
    private record Fate(Installed one, boolean fits, JsonObject next) {
    }

    private List<Fate> fates(Server server, Modrinth.Place place) throws IOException {
        List<Installed> all = installed(server, place, false);
        Map<String, JsonObject> next = new HashMap<>();
        for (boolean finished : new boolean[]{true, false}) { //one still being tested only where there is no other
            List<String> those = all.stream().filter(one -> one.release != null && !place.takes(one.release) && !next.containsKey(one.sha1)).map(Installed::sha1).toList();
            if (!those.isEmpty()) modrinth.newest(place, those, finished).asMap().forEach((sum, release) -> {
                if (place.takes(release.getAsJsonObject())) next.put(sum, release.getAsJsonObject());
            });
        }
        return all.stream().map(one -> new Fate(one, one.release != null && place.takes(one.release), next.get(one.sha1))).toList();
    }

    /** What becomes of each one if the server goes to another version, by what its author says. */
    JsonObject fates(Server server, String version) throws IOException {
        Modrinth.Place place = server.read(one -> Modrinth.place(one.software, version));
        JsonArray list = new JsonArray();
        if (place != null && !place.version().isEmpty()) {
            List<Fate> all = fates(server, place);
            Map<String, JsonObject> projects = modrinth.projects(all.stream().map(each -> each.one.project()).filter(id -> id != null).distinct().toList());
            for (Fate each : all) {
                JsonObject json = new JsonObject();
                json.addProperty("file", each.one.file.name());
                JsonObject project = each.one.release == null ? null : projects.get(each.one.project());
                if (project != null) {
                    describe(json, project);
                    json.addProperty("version", each.one.release.get("version_number").getAsString());
                }
                json.addProperty("fate", each.one.release == null ? "unknown" : each.fits ? "fits" : each.next != null ? "update" : "none");
                if (each.next != null) json.add("next", tell(each.next));
                list.add(json);
            }
        }
        JsonObject answer = new JsonObject();
        answer.add("addons", list);
        return answer;
    }

    /**
     * What changes in the folder for another version, already in a folder of the daemon.
     *
     * @param fresh where each new one is, by its name
     * @param gone those that the new ones take the place of
     * @param off those that stop being read
     */
    record Move(String folder, Map<String, Path> fresh, List<String> gone, List<String> off) {

        void place(Server server) throws IOException {
            for (String name : gone) server.folder.delete(folder + "/" + name);
            for (String name : off) {
                String path = folder + "/" + name, aside = path + OFF;
                if (server.folder.has(aside)) server.folder.delete(aside);
                server.folder.move(path, aside);
            }
            for (Map.Entry<String, Path> each : fresh.entrySet()) {
                Path file = server.folder.temporary(); //only what is right in the folder of the daemon goes to the one of the server
                Files.move(each.getValue(), file);
                server.folder.take(file, folder + "/" + each.getKey());
            }
        }
    }

    /** Downloads the releases for another version, with what they need. Nothing of the server changes. @param off the files to turn off @param opened a new folder of the daemon */
    Move bring(Server server, String version, Set<String> off, Path opened, Software.Workshop workshop) throws IOException {
        Modrinth.Place place = server.read(one -> Modrinth.place(one.software, version));
        if (place == null) return new Move("", Map.of(), List.of(), List.of());
        List<Fate> all = fates(server, place), stay = all.stream().filter(each -> !off.contains(each.one.file.name())).toList();
        Map<String, JsonObject> plan = new LinkedHashMap<>();
        for (Fate each : stay) if (each.next != null) plan.put(each.one.project(), each.next);
        Set<String> asked = new HashSet<>();
        for (List<JsonObject> turn = List.copyOf(plan.values()); !turn.isEmpty(); ) {
            List<JsonObject> more = new ArrayList<>();
            for (JsonObject release : turn) {
                for (Map.Entry<String, String> need : needs(release).entrySet()) {
                    String project = need.getKey();
                    if (plan.containsKey(project) || stay.stream().anyMatch(each -> project.equals(each.one.project())) || !asked.add(project)) continue;
                    if (asked.size() > MOST_NEEDS) throw new IllegalArgumentException("Os " + place.folder() + " precisam de coisas demais: atualize à mão.");
                    JsonObject found = need.getValue().isEmpty() ? null : modrinth.release(need.getValue());
                    if (found == null || !place.takes(found)) found = choose(modrinth.releases(place, project));
                    if (found == null) {
                        JsonObject named = modrinth.projects(List.of(project)).get(project);
                        workshop.say(Modrinth.name(release, place) + " precisa de " + (named == null ? "outro" : named.get("title").getAsString()) + ", que não tem versão para a " + version + ".");
                        continue;
                    }
                    plan.put(project, found);
                    more.add(found);
                }
            }
            turn = more;
        }
        List<String> gone = stay.stream().filter(each -> each.next != null).map(each -> each.one.file.name()).toList();
        Map<String, Path> fresh = new LinkedHashMap<>();
        long total = plan.values().stream().mapToLong(release -> Modrinth.file(release).size()).sum();
        long[] before = {0};
        if (!plan.isEmpty()) {
            workshop.say("Baixando " + plan.size() + " " + (plan.size() == 1 ? place.folder().substring(0, place.folder().length() - 1) : place.folder()) + " para a " + version + ", " + Math.max(1, total >> 20) + " MB...");
            Files.createDirectory(opened);
        }
        for (JsonObject release : plan.values()) {
            String name = Modrinth.name(release, place);
            if (stay.stream().anyMatch(each -> each.next == null && each.one.file.name().equalsIgnoreCase(name)) || fresh.keySet().stream().anyMatch(name::equalsIgnoreCase)) {
                throw new IllegalArgumentException("Já existe outro arquivo com o nome " + name + " na pasta " + place.folder() + ".");
            }
            Path file = opened.resolve(fresh.size() + ".jar");
            servers.downloads().fetch(Modrinth.file(release), file, line -> {
            }, (done, size) -> workshop.downloading(before[0] + done, total));
            before[0] += Modrinth.file(release).size();
            fresh.put(name, file);
        }
        List<String> turned = all.stream().map(each -> each.one.file.name()).filter(off::contains).toList();
        if (!plan.isEmpty()) workshop.say("Baixados, com a soma SHA-512 de cada um conferida.");
        if (!turned.isEmpty()) workshop.say("Ficam desligados, com " + OFF + " no fim do nome: " + String.join(", ", turned) + ".");
        List<String> doubtful = stay.stream().filter(each -> !each.fits && each.next == null).map(each -> each.one.file.name()).toList();
        if (!doubtful.isEmpty()) workshop.say("Ficam ligados, sem ninguém dizer que servem na " + version + ": " + String.join(", ", doubtful) + ".");
        return new Move(place.folder(), fresh, gone, turned);
    }

    /** After the version changed: how many mods are missing now. */
    void recount(Server server) throws IOException {
        Modrinth.Place place = server.read(one -> Modrinth.place(one.software, one.version));
        if (place != null) missing(server, place);
    }

    // ---- the catalogue

    JsonObject search(Server server, Modrinth.Search asked) throws IOException {
        return found(modrinth.search(place(server), asked));
    }

    static JsonObject found(JsonObject found) {
        JsonObject answer = new JsonObject();
        JsonArray list = new JsonArray();
        for (JsonElement element : found.getAsJsonArray("hits")) {
            JsonObject hit = element.getAsJsonObject(), json = new JsonObject();
            describe(json, hit);
            json.addProperty("author", hit.get("author").getAsString());
            tell(json, hit, "follows", "date_modified", hit.getAsJsonArray("categories"));
            Modrinth.words(hit, "versions").stream().filter(Versions::isRelease).max(Versions.ORDER).ifPresent(version -> json.addProperty("minecraft", version));
            list.add(json);
        }
        answer.add("found", list);
        answer.addProperty("total", found.get("total_hits").getAsInt());
        return answer;
    }

    /** What the search and the page of a project tell alike. */
    private static void tell(JsonObject json, JsonObject project, String followers, String updated, JsonArray categories) {
        json.addProperty("about", project.get("description").getAsString());
        json.addProperty("downloads", project.get("downloads").getAsLong());
        json.addProperty("followers", project.get(followers).getAsLong());
        json.addProperty("updated", OffsetDateTime.parse(project.get(updated).getAsString()).toInstant().toEpochMilli());
        json.addProperty("client", text(project, "client_side"));
        json.add("categories", categories);
    }

    private static String text(JsonObject json, String key) {
        return json.has(key) && json.get(key).isJsonPrimitive() ? json.get(key).getAsString() : "";
    }

    /** Everything about one, to decide if it is the right one. */
    JsonObject project(String named) throws IOException {
        JsonObject project = modrinth.project(named), json = new JsonObject(), links = new JsonObject();
        describe(json, project);
        json.addProperty("type", project.get("project_type").getAsString());
        json.addProperty("author", modrinth.author(named));
        tell(json, project, "followers", "updated", project.getAsJsonArray("categories"));
        json.addProperty("published", OffsetDateTime.parse(project.get("published").getAsString()).toInstant().toEpochMilli());
        json.addProperty("body", text(project, "body"));
        if (project.has("license") && project.get("license").isJsonObject()) json.addProperty("license", text(project.getAsJsonObject("license"), "id"));
        for (String link : new String[]{"source", "issues", "wiki", "discord"}) {
            String to = text(project, link + "_url");
            if (to.startsWith("https://") || to.startsWith("http://")) links.addProperty(link, to);
        }
        json.add("links", links);
        json.add("versions", project.getAsJsonArray("game_versions"));
        JsonArray gallery = new JsonArray();
        if (project.has("gallery") && project.get("gallery").isJsonArray()) {
            for (JsonElement each : project.getAsJsonArray("gallery")) {
                JsonObject picture = new JsonObject();
                picture.addProperty("url", text(each.getAsJsonObject(), "url"));
                picture.addProperty("title", text(each.getAsJsonObject(), "title"));
                gallery.add(picture);
            }
        }
        json.add("gallery", gallery);
        return json;
    }

    /** What changed in a release, in the words of who made it. */
    JsonObject news(String release) throws IOException {
        JsonObject json = new JsonObject();
        json.addProperty("text", text(modrinth.release(release), "changelog"));
        return json;
    }

    /** What changed since the version that is in the folder. @param id of the release it would go to */
    JsonObject changes(Server server, String file, String id) throws IOException {
        Modrinth.Place place = place(server);
        String path = place.folder() + "/" + checked(file, place);
        Folder.Entry entry = server.folder.find(path);
        if (entry == null || entry.folder() || entry.link()) throw new IllegalArgumentException("Este arquivo não está mais na pasta " + place.folder() + ".");
        String sha1 = sum(server, path, entry);
        JsonObject known = modrinth.known(List.of(sha1));
        if (!known.has(sha1)) throw new IllegalArgumentException("O Modrinth não conhece este arquivo.");
        JsonObject now = known.getAsJsonObject(sha1);
        return changes(modrinth.releases(place, now.get("project_id").getAsString(), true), now, id);
    }

    /** What each one after `now` changed, up to the one asked for, newest first. Those still being tested only count for who has or wants one. */
    static JsonObject changes(List<JsonObject> releases, JsonObject now, String id) {
        JsonObject next = releases.stream().filter(one -> one.get("id").getAsString().equals(id)).findFirst().orElseThrow(() -> new IllegalArgumentException("Esta versão não está mais no Modrinth."));
        boolean finished = isFinished(now) && isFinished(next);
        Set<String> told = new HashSet<>(); //the same one, for another program that also serves here
        List<JsonObject> between = releases.stream().filter(one -> one == next || isNewer(one, now) && at(one) <= at(next) && (!finished || isFinished(one)))
                .sorted(Comparator.comparingLong(Addons::at).reversed()).filter(one -> told.add(one.get("version_number").getAsString() + "\n" + text(one, "changelog"))).toList();
        JsonArray list = new JsonArray();
        for (JsonObject one : between.subList(0, Math.min(MOST_NEWS, between.size()))) {
            String text = text(one, "changelog");
            JsonObject json = new JsonObject();
            json.addProperty("version", one.get("version_number").getAsString());
            json.addProperty("type", one.get("version_type").getAsString());
            json.addProperty("at", at(one));
            json.addProperty("text", text.length() > LONGEST_NEWS ? text.substring(0, LONGEST_NEWS) + "\n\n…" : text);
            list.add(json);
        }
        JsonObject answer = new JsonObject();
        answer.add("changes", list);
        if (between.size() > list.size()) answer.addProperty("more", between.size() - list.size());
        return answer;
    }

    /** The versions of one that serve in this server, and what each needs to work. */
    JsonObject releases(Server server, String project) throws IOException {
        Modrinth.Place place = place(server);
        List<JsonObject> all = shown(modrinth.releases(place, project));
        Set<String> needed = new LinkedHashSet<>();
        for (JsonObject release : all) needed.addAll(needs(release).keySet());
        Map<String, JsonObject> projects = modrinth.projects(needed);
        List<String> here = needed.isEmpty() ? List.of() : installed(server, place, false).stream().map(Installed::project).toList();
        JsonObject choice = choose(all);
        JsonArray list = new JsonArray();
        for (JsonObject release : all) {
            JsonObject json = tell(release);
            JsonArray needs = new JsonArray();
            for (String each : needs(release).keySet()) {
                if (!projects.containsKey(each) || here.contains(each)) continue;
                needs.add(projects.get(each).get("title").getAsString());
            }
            json.add("needs", needs);
            list.add(json);
        }
        JsonObject answer = new JsonObject();
        answer.add("releases", list);
        if (choice != null) answer.addProperty("choice", choice.get("id").getAsString());
        return answer;
    }

    /** Some have hundreds still being tested, and those cannot hide the finished ones. */
    static List<JsonObject> shown(List<JsonObject> every) {
        Set<JsonObject> shown = new LinkedHashSet<>();
        every.stream().filter(Addons::isFinished).limit(MOST_RELEASES).forEach(shown::add);
        every.stream().filter(release -> !isFinished(release)).limit(MOST_TESTS).forEach(shown::add);
        return every.stream().filter(shown::contains).toList();
    }

    static JsonObject tell(JsonObject release) {
        JsonObject json = new JsonObject();
        json.addProperty("id", release.get("id").getAsString());
        json.addProperty("version", release.get("version_number").getAsString());
        json.addProperty("type", release.get("version_type").getAsString());
        json.addProperty("at", at(release));
        json.addProperty("size", Modrinth.file(release).size());
        return json;
    }

    /** The newest finished one, or the newest of all. */
    static JsonObject choose(List<JsonObject> releases) {
        return releases.stream().filter(Addons::isFinished).findFirst().orElse(releases.isEmpty() ? null : releases.getFirst());
    }

    /** The projects it does not work without, and which release of each, or an empty text for any. */
    private static Map<String, String> needs(JsonObject release) {
        Map<String, String> needs = new LinkedHashMap<>();
        if (!release.has("dependencies") || !release.get("dependencies").isJsonArray()) return needs;
        for (JsonElement element : release.getAsJsonArray("dependencies")) {
            JsonObject one = element.getAsJsonObject();
            if (!one.get("dependency_type").getAsString().equals("required") || one.get("project_id") == null || one.get("project_id").isJsonNull()) continue;
            JsonElement version = one.get("version_id");
            needs.put(one.get("project_id").getAsString(), version == null || version.isJsonNull() ? "" : version.getAsString());
        }
        return needs;
    }

    // ---- putting and taking

    /** With what it needs, in the place of the version that was there. Nothing goes to the folder before everything came. */
    JsonObject install(Server server, String id) throws IOException {
        Modrinth.Place place = place(server);
        begin(server);
        Map<JsonObject, Path> ready = new LinkedHashMap<>();
        try {
            JsonObject release = modrinth.release(id);
            if (!place.takes(release)) throw new IllegalArgumentException("Esta versão não serve neste servidor.");
            List<Installed> here = installed(server, place, true), same = here.stream().filter(one -> release.get("project_id").getAsString().equals(one.project())).toList();
            boolean off = !same.isEmpty() && same.stream().allMatch(Installed::isOff); //one that is off stays off, and needs nothing
            Map<String, JsonObject> plan = new LinkedHashMap<>();
            List<String> left = new ArrayList<>();
            if (off) plan.put(release.get("project_id").getAsString(), release);
            else gather(place, release, here.stream().filter(one -> !one.isOff()).toList(), plan, left);
            for (JsonObject each : plan.values()) {
                String name = Modrinth.name(each, place) + (off ? OFF : "");
                if (here.stream().anyMatch(one -> one.file.name().equalsIgnoreCase(name) && !each.get("project_id").getAsString().equals(one.project()))) {
                    throw new IllegalArgumentException("Já existe outro arquivo com o nome " + name + " na pasta " + place.folder() + ".");
                }
            }
            for (JsonObject each : plan.values()) {
                Path file = server.folder.temporary();
                ready.put(each, file);
                servers.downloads().fetch(Modrinth.file(each), file, line -> {
                }, (done, total) -> {
                });
            }
            JsonArray names = new JsonArray();
            Map<String, JsonObject> projects = modrinth.projects(plan.keySet());
            for (Map.Entry<JsonObject, Path> each : ready.entrySet()) {
                String project = each.getKey().get("project_id").getAsString(), name = Modrinth.name(each.getKey(), place) + (off ? OFF : "");
                server.folder.take(each.getValue(), place.folder() + "/" + name);
                for (Installed old : here) if (project.equals(old.project()) && !old.file.name().equals(name) && server.folder.has(place.folder() + "/" + old.file.name())) server.folder.delete(place.folder() + "/" + old.file.name());
                names.add((projects.containsKey(project) ? projects.get(project).get("title").getAsString() : name) + " " + each.getKey().get("version_number").getAsString());
            }
            server.touch();
            JsonObject answer = new JsonObject();
            answer.add("names", names);
            if (!left.isEmpty()) answer.addProperty("left", String.join(", ", left));
            if (off) answer.addProperty("off", true);
            return answer;
        } catch (IOException e) {
            throw new IllegalArgumentException("Não deu para instalar, e nada mudou: " + e.getMessage() + ".");
        } finally {
            for (Path file : ready.values()) Files.deleteIfExists(file);
            working.remove(server.id);
            servers.usage().recount(server);
        }
    }

    /** What it needs comes first, so that it is told if it does not exist for this server. @param left what a datapack asks for and isn't one */
    private void gather(Modrinth.Place place, JsonObject release, List<Installed> here, Map<String, JsonObject> plan, List<String> left) throws IOException {
        plan.put(release.get("project_id").getAsString(), release);
        if (plan.size() > DEEPEST) throw new IllegalArgumentException("Ele precisa de coisas demais: instale à mão.");
        for (Map.Entry<String, String> need : needs(release).entrySet()) {
            if (plan.containsKey(need.getKey()) || here.stream().anyMatch(one -> need.getKey().equals(one.project()))) continue;
            JsonObject found = need.getValue().isEmpty() ? null : modrinth.release(need.getValue());
            if (found == null || !place.takes(found)) found = choose(modrinth.releases(place, need.getKey()));
            if (found == null) {
                JsonObject project = modrinth.projects(List.of(need.getKey())).get(need.getKey());
                if (datapacks == null) { //it may be something for who plays, like textures
                    if (project != null) left.add(project.get("title").getAsString());
                    continue;
                }
                throw new IllegalArgumentException("Ele precisa de " + (project == null ? "outro" : project.get("title").getAsString()) + ", que não tem versão para este servidor.");
            }
            gather(place, found, here, plan, left);
        }
    }

    /** Only the file: its settings stay, for if it comes back. */
    void remove(Server server, String file) throws IOException {
        Modrinth.Place place = place(server);
        begin(server);
        try {
            server.folder.delete(place.folder() + "/" + checked(file, place));
            sums.remove(server.id + "/" + place.folder() + "/" + file);
            server.touch();
        } finally {
            working.remove(server.id);
            servers.usage().recount(server);
        }
    }

    /** One that is off stays in the folder, with a name that the programs don't read. */
    void turn(Server server, String file, boolean on) throws IOException {
        Modrinth.Place place = place(server);
        String from = place.folder() + "/" + checked(file, place), to = on ? from.substring(0, from.length() - (isOff(from) ? OFF.length() : 0)) : isOff(from) ? from : from + OFF;
        if (from.equals(to)) return;
        begin(server);
        try {
            if (!server.folder.has(from)) throw new IllegalArgumentException("Este arquivo não está mais na pasta " + place.folder() + ".");
            if (server.folder.has(to)) throw new IllegalArgumentException("A pasta " + place.folder() + " já tem este mesmo arquivo " + (on ? "ligado" : "desligado") + ": remova um dos dois.");
            server.folder.move(from, to);
            server.touch();
        } finally {
            working.remove(server.id);
        }
    }

    private void begin(Server server) {
        if (server.busy() != null) throw new IllegalArgumentException(server.busy() + ". Espere acabar.");
        if (server.read(one -> one.install) == Definition.Install.INSTALLING) throw new IllegalArgumentException("Espere a instalação do servidor acabar.");
        if (!working.add(server.id)) throw new IllegalArgumentException("Espere a instalação que está sendo feita.");
        if (server.busy() != null) { //whoever took it in the meantime may not have seen this one
            working.remove(server.id);
            throw new IllegalArgumentException(server.busy() + ". Espere acabar.");
        }
    }
}
