package yukirito.daemon;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParseException;
import com.google.gson.JsonParser;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.URI;
import java.nio.channels.Channels;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Stream;

/** What is inside of a .mrpack: a list of files to download, some that come in it, and exactly which program it was made with. Anybody can write one, so nothing in it is trusted. */
final class Modpack {

    /** @param size what the author says, which can be wrong: only the sum decides if the file is the right one @param project of the catalogue, null if it comes from somewhere else */
    record Item(String path, Downloads.File file, long size, String project) {
    }

    /** Everything of one but its program, already whole in a folder of the daemon. @param client those that may be only of who plays @param inside the ones that came inside of it */
    private record Whole(Index index, Path tree, Set<String> client, List<String> inside) {
    }

    /** @param software the id of one of ours @param build of it, the one the modpack was made with @param left what who plays has and a server doesn't use */
    record Index(String software, String version, String build, List<Item> files, List<String> left) {
    }

    /** What each program is called in the list. */
    private static final Map<String, String> PROGRAMS = Map.of("fabric-loader", "fabric", "forge", "forge", "neoforge", "neoforge");
    /** The only places the format lets files come from. */
    private static final Set<String> HOSTS = Set.of("cdn.modrinth.com", "github.com", "raw.githubusercontent.com", "gitlab.com");
    /** Of who plays: a server never reads them, and they can be larger than all the rest. */
    private static final Set<String> CLIENT = Set.of("resourcepacks", "shaderpacks", "saves", "screenshots", "options.txt", "servers.dat");
    /** What comes in it for the folder of the server. The last ones are written over the others. */
    private static final List<String> OVERRIDES = List.of("overrides", "server-overrides");
    private static final Pattern PROJECT = Pattern.compile("/data/([A-Za-z0-9]{6,12})/.+");
    private static final String INDEX = "modrinth.index.json";
    private static final int MOST_FILES = 5000, LARGEST_INDEX = 16 << 20, TRIES = 3, ASKED = 100, MOST_TOLD = 30;

    private Modpack() {
    }

    /** Refuses anything that would go out of the folder, or come from anywhere else. */
    static Index read(JsonObject json) {
        try {
            if (json.get("formatVersion").getAsInt() != 1 || !json.get("game").getAsString().equals("minecraft")) throw new IllegalArgumentException("Este modpack é de um tipo que ainda não dá para instalar.");
            JsonObject needs = json.getAsJsonObject("dependencies");
            String loader = PROGRAMS.keySet().stream().filter(needs::has).findFirst().orElseThrow(() -> new IllegalArgumentException("Este modpack usa um programa que o painel não instala."));
            String version = needs.get("minecraft").getAsString(), build = needs.get(loader).getAsString();
            if (!version.matches("[\\w.+-]{1,40}") || !build.matches("[\\w.+-]{1,60}")) throw new IllegalArgumentException("Este modpack não diz direito a versão que usa.");
            List<Item> files = new ArrayList<>();
            List<String> left = new ArrayList<>();
            for (JsonElement element : json.getAsJsonArray("files")) {
                JsonObject one = element.getAsJsonObject();
                List<String> parts = Folder.parts(one.get("path").getAsString());
                if (parts.isEmpty()) throw new IllegalArgumentException("Este modpack tem um arquivo sem nome.");
                if (CLIENT.contains(parts.getFirst())) continue;
                if (one.has("env") && one.get("env").isJsonObject() && one.getAsJsonObject("env").has("server") && one.getAsJsonObject("env").get("server").getAsString().equals("unsupported")) {
                    left.add(parts.getLast());
                    continue;
                }
                files.add(item(String.join("/", parts), one));
            }
            if (files.size() > MOST_FILES) throw new IllegalArgumentException("Este modpack tem arquivos demais.");
            return new Index(PROGRAMS.get(loader), version, build, files, left);
        } catch (NullPointerException | ClassCastException | IllegalStateException | UnsupportedOperationException | NumberFormatException e) {
            throw new IllegalArgumentException("A lista deste modpack está estragada.");
        }
    }

    private static Item item(String path, JsonObject one) {
        for (JsonElement each : one.getAsJsonArray("downloads")) {
            URI address;
            try {
                address = URI.create(each.getAsString());
            } catch (IllegalArgumentException e) {
                continue;
            }
            if (!"https".equals(address.getScheme()) || !HOSTS.contains(address.getHost())) continue;
            Matcher project = PROJECT.matcher(address.getPath());
            return new Item(path, new Downloads.File(each.getAsString(), "SHA-512", one.getAsJsonObject("hashes").get("sha512").getAsString(), 0), Math.max(0, one.get("fileSize").getAsLong()),
                    address.getHost().equals("cdn.modrinth.com") && project.matches() ? project.group(1) : null);
        }
        throw new IllegalArgumentException("Este modpack baixa " + path + " de um lugar que não vale.");
    }

    /** Many authors say that everything goes to the server, and one mod that is only of who plays doesn't let it start. The page of each mod knows better. */
    private static Set<String> client(Index index, Modrinth modrinth) throws IOException {
        List<String> projects = List.copyOf(new LinkedHashSet<>(index.files.stream().map(Item::project).filter(project -> project != null).toList()));
        Set<String> client = new HashSet<>();
        for (int i = 0; i < projects.size(); i += ASKED) {
            modrinth.projects(projects.subList(i, Math.min(projects.size(), i + ASKED))).forEach((id, project) -> {
                if (project.has("server_side") && project.get("server_side").getAsString().equals("unsupported")) client.add(id);
            });
        }
        return new LinkedHashSet<>(index.files.stream().filter(one -> one.project != null && client.contains(one.project)).map(Item::path).toList());
    }

    /**
     * Takes those out, except the ones that another mod of the server says it needs: many libraries are wrong in their page.
     *
     * @param doubtful the paths of those that may go
     * @param more what the mods that stay in the folder of the server need, by the name of the file
     * @return how many that others ask for are missing
     */
    private static int drop(Whole whole, Set<String> doubtful, Map<String, Needs> more, Software.Workshop workshop) throws IOException {
        Map<String, Needs> maybe = new LinkedHashMap<>(), stays = new LinkedHashMap<>(more);
        for (String path : files(whole.tree)) {
            if (isMod(path)) (doubtful.contains(path) ? maybe : stays).put(path, Needs.of(at(whole.tree, path), whole.index.software));
        }
        while (true) {
            Set<String> asked = Needs.missing(stays).keySet();
            List<String> back = maybe.keySet().stream().filter(path -> asked.stream().anyMatch(maybe.get(path)::has)).toList();
            if (back.isEmpty()) break;
            stays.put(back.getFirst(), maybe.remove(back.getFirst())); //one at a time: two can bring the same thing
        }
        List<String> left = new ArrayList<>(whole.index.left);
        for (String path : doubtful) {
            if (isMod(path) && !maybe.containsKey(path)) continue;
            Files.deleteIfExists(at(whole.tree, path));
            if (whole.client.contains(path)) left.add(name(path));
        }
        if (!left.isEmpty()) workshop.say(left.size() + (left.size() == 1 ? " mod ficou" : " mods ficaram") + " de fora, por ser só de quem joga: " + String.join(", ", left) + ".");
        List<String> removed = doubtful.stream().filter(path -> maybe.containsKey(path) && !whole.client.contains(path)).map(Modpack::name).toList();
        if (!removed.isEmpty()) workshop.say("Continuam de fora, porque já tinham sido tirados daqui: " + String.join(", ", removed) + ".");
        List<String> inside = whole.inside.stream().filter(path -> !maybe.containsKey(path)).map(Modpack::name).sorted().toList();
        if (!inside.isEmpty()) workshop.say("Estes vieram dentro do modpack, e o Modrinth não diz se servem num servidor: " + String.join(", ", inside) + ". Se ele não ligar por causa de um deles, tire em Mods.");
        Map<String, List<String>> missing = Needs.missing(stays);
        if (!missing.isEmpty()) workshop.say("Faltam mods, que este modpack pede e não traz: " + String.join(", ", missing.keySet()) + ". Veja em Mods.");
        return missing.size();
    }

    private static String name(String path) {
        return path.substring(path.lastIndexOf('/') + 1);
    }

    private static boolean isMod(String path) {
        return path.startsWith("mods/") && path.toLowerCase().endsWith(".jar");
    }

    private static Path at(Path folder, String path) {
        Path file = folder;
        for (String part : Folder.parts(path)) file = file.resolve(part);
        return file;
    }

    /** The paths of all that is in a folder of the daemon. */
    private static List<String> files(Path folder) throws IOException {
        try (Stream<Path> all = Files.walk(folder)) {
            return all.filter(one -> Files.isRegularFile(one, LinkOption.NOFOLLOW_LINKS)).map(one -> folder.relativize(one).toString()).sorted().toList();
        }
    }

    /** @param missing how many mods the others ask for and it doesn't bring */
    record Done(Index index, int missing) {
    }

    /** Puts everything but the program in the folder. Nothing goes there before all of it came. */
    static Done install(Definition.Pack pack, Software.Workshop workshop, Modrinth modrinth) throws IOException {
        Path opened = workshop.folder().temporary();
        try {
            Whole whole = bring(pack, opened, workshop, modrinth);
            int missing = drop(whole, whole.client, Map.of(), workshop);
            workshop.folder().merge(whole.tree, "");
            return new Done(whole.index, missing);
        } finally {
            Folder.erase(opened);
        }
    }

    /** @param opened where what comes in the .mrpack goes, and in the end all the rest too */
    private static Whole bring(Definition.Pack pack, Path opened, Software.Workshop workshop, Modrinth modrinth) throws IOException {
        open(pack, opened, workshop);
        Index index = read(list(opened.resolve(INDEX)));
        Set<String> client = client(index, modrinth); //before what takes long
        Path tree = Files.createDirectory(opened.resolve("tree-" + UUID.randomUUID()));
        download(index.files, tree, workshop);
        List<String> inside = new ArrayList<>();
        for (Map.Entry<String, Path> each : overrides(opened).entrySet()) {
            Path file = at(tree, each.getKey());
            Files.createDirectories(file.getParent());
            Files.move(each.getValue(), file, StandardCopyOption.REPLACE_EXISTING);
            if (isMod(each.getKey())) inside.add(each.getKey());
        }
        client.removeAll(inside);
        return new Whole(index, tree, client, inside);
    }

    private static void open(Definition.Pack pack, Path opened, Software.Workshop workshop) throws IOException {
        Path file = workshop.folder().temporary();
        try {
            workshop.downloads().fetch(pack.file(), file, workshop::say, workshop::downloading);
            Files.createDirectory(opened);
            try (InputStream input = Files.newInputStream(file)) {
                Zips.extract(input, opened, Zips.Limits.of(opened));
            }
        } finally {
            Files.deleteIfExists(file);
        }
    }

    /** What comes inside of it for the server, by where it goes. What is only of the server wins. */
    private static Map<String, Path> overrides(Path opened) throws IOException {
        Map<String, Path> all = new LinkedHashMap<>();
        for (String name : OVERRIDES) {
            Path folder = opened.resolve(name);
            if (!Files.isDirectory(folder, LinkOption.NOFOLLOW_LINKS)) continue;
            for (String path : files(folder)) if (!CLIENT.contains(Folder.parts(path).getFirst())) all.put(path, at(folder, path));
        }
        return all;
    }

    // ---- another version of the one that is there

    /** What the version that is there had put in the folder. @param sums of each file, in SHA-512 @param projects the paths of each project of the catalogue @param own what the mods that came inside of it call themselves, by the path */
    private record Before(Map<String, String> sums, Map<String, List<String>> projects, Map<String, Set<String>> own) {
    }

    /**
     * A newer version, ready to take the place of the one that is there. Until it is placed, nothing of the server changed.
     */
    record Update(Index index, Path tree, Map<String, String> before, int missing) {
    }

    /** @param software the program of the server, which can't be another @param version of Minecraft, which can't go back @param opened a new folder of the daemon, which whoever asked erases */
    static Update prepare(Definition.Pack now, Definition.Pack next, String software, String version, Path opened, Software.Workshop workshop, Modrinth modrinth) throws IOException {
        Folder folder = workshop.folder();
        Before before;
        Path old = folder.temporary();
        try {
            open(now, old, workshop);
            before = before(old);
        } catch (Downloads.Missing e) {
            throw new IllegalArgumentException("O autor apagou a versão " + now.version() + ", e sem ela não dá para saber o que é seu e o que é do modpack.");
        } finally {
            Folder.erase(old);
        }
        Whole whole = bring(next, opened, workshop, modrinth);
        if (!whole.index.software.equals(software)) throw new IllegalArgumentException("Esta versão do modpack usa outro programa. Crie outro servidor com ela.");
        if (Versions.ORDER.compare(whole.index.version, version) < 0) throw new IllegalArgumentException("Esta versão do modpack é para o Minecraft " + whole.index.version + ", e um mundo não volta para um Minecraft mais velho.");
        Map<String, Needs> added = new LinkedHashMap<>(); //by who takes care of the server, or in the place of one of the modpack
        for (String path : mods(folder)) if (!before.sums.containsKey(path) && !Files.exists(at(whole.tree, path))) added.put(path, needs(folder, path, software));
        Set<String> doubtful = new LinkedHashSet<>(whole.client), fresh = new HashSet<>();
        for (String path : files(whole.tree)) {
            if (!isMod(path)) continue;
            Set<String> own = Needs.of(at(whole.tree, path), software).own();
            fresh.addAll(own);
            if (added.values().stream().noneMatch(one -> one.own().stream().anyMatch(own::contains)) && wasRemoved(folder, before, whole.index, path, own)) doubtful.add(path);
        }
        List<String> replaced = added.keySet().stream().filter(path -> added.get(path).own().stream().anyMatch(fresh::contains)).toList();
        replaced.forEach(added::remove);
        int missing = drop(whole, doubtful, added, workshop);
        for (String path : replaced) {
            String sum = sum(folder, path);
            if (sum != null) before.sums.put(path, sum); //goes away as one of the version before
        }
        if (!added.isEmpty()) workshop.say("Ficam os mods que não são do modpack: " + String.join(", ", added.keySet().stream().map(Modpack::name).toList()) + (whole.index.version.equals(version) ? "." : ". Confira se servem no Minecraft " + whole.index.version + "."));
        return new Update(whole.index, whole.tree, before.sums, missing);
    }

    private static Before before(Path opened) throws IOException {
        JsonObject json = list(opened.resolve(INDEX));
        Index index = read(json);
        Before before = new Before(new LinkedHashMap<>(), new HashMap<>(), new HashMap<>());
        for (Item one : index.files) {
            before.sums.put(one.path, one.file.sum().toLowerCase());
            if (one.project != null) before.projects.computeIfAbsent(one.project, key -> new ArrayList<>()).add(one.path);
        }
        for (Map.Entry<String, Path> each : overrides(opened).entrySet()) {
            try (InputStream input = Files.newInputStream(each.getValue())) {
                before.sums.put(each.getKey(), sum(input));
            }
            if (isMod(each.getKey())) before.own.put(each.getKey(), Needs.of(each.getValue(), index.software).own());
        }
        return before;
    }

    /** If the version before had this mod and somebody took it out. */
    private static boolean wasRemoved(Folder folder, Before before, Index index, String path, Set<String> own) throws IOException {
        Set<String> places = new HashSet<>();
        if (before.sums.containsKey(path)) places.add(path);
        for (Item one : index.files) if (one.path.equals(path) && one.project != null) places.addAll(before.projects.getOrDefault(one.project, List.of()));
        before.own.forEach((place, ids) -> {
            if (ids.stream().anyMatch(own::contains)) places.add(place);
        });
        for (String place : places) if (folder.has(place)) return false;
        return !places.isEmpty();
    }

    private static List<String> mods(Folder folder) throws IOException {
        if (!folder.has("mods")) return List.of();
        return folder.list("mods").stream().filter(one -> !one.folder() && !one.link()).map(one -> "mods/" + one.name()).filter(Modpack::isMod).toList();
    }

    /** Of a mod in the folder of a server, which is read from a copy. */
    static Needs needs(Folder folder, String path, String software) throws IOException {
        Path copy = folder.temporary();
        try (OutputStream output = Files.newOutputStream(copy)) {
            folder.send(path, output);
            output.flush();
            return Needs.of(copy, software);
        } finally {
            Files.deleteIfExists(copy);
        }
    }

    /** What is still as the version before had put it becomes what the new one brings. What was changed here stays, and so do the worlds. */
    static void place(Update update, Software.Workshop workshop) throws IOException {
        Folder folder = workshop.folder();
        Set<String> worlds = new HashSet<>();
        for (Folder.Entry one : folder.list("")) if (one.folder() && folder.has(one.name() + "/level.dat")) worlds.add(one.name());
        List<String> kept = new ArrayList<>(), fresh = files(update.tree);
        for (String path : fresh) {
            if (isWorld(worlds, path)) continue;
            String old = update.before.get(path), now = sum(folder, path), next;
            try (InputStream input = Files.newInputStream(at(update.tree, path))) {
                next = sum(input);
            }
            if (next.equals(now)) continue;
            if (!isMod(path) && !Objects.equals(old, now)) { //changed here, taken out, or never of the modpack
                if (!next.equals(old)) kept.add(path);
                continue;
            }
            Path file = folder.temporary();
            Files.move(at(update.tree, path), file);
            folder.take(file, path);
        }
        Set<String> stays = new HashSet<>(fresh);
        for (Map.Entry<String, String> old : update.before.entrySet()) {
            if (!stays.contains(old.getKey()) && !isWorld(worlds, old.getKey()) && old.getValue().equals(sum(folder, old.getKey()))) folder.delete(old.getKey());
        }
        if (!kept.isEmpty()) workshop.say((kept.size() == 1 ? "Um arquivo mudou no modpack e ficou como estava aqui" : kept.size() + " arquivos mudaram no modpack e ficaram como estavam aqui") + ", porque não eram mais os que ele trouxe: "
                + String.join(", ", kept.subList(0, Math.min(MOST_TOLD, kept.size()))) + (kept.size() > MOST_TOLD ? " e mais " + (kept.size() - MOST_TOLD) : "") + ".");
    }

    /** The datapacks of a world are of the modpack, and the rest is of who plays there. */
    private static boolean isWorld(Set<String> worlds, String path) {
        int end = path.indexOf('/');
        return end > 0 && worlds.contains(path.substring(0, end)) && !path.startsWith("datapacks/", end + 1);
    }

    /** Null if there is no such file. */
    private static String sum(Folder folder, String path) throws IOException {
        Folder.Entry entry = folder.find(path);
        if (entry == null || entry.folder() || entry.link()) return null;
        try (InputStream input = Channels.newInputStream(folder.read(path))) {
            return sum(input);
        }
    }

    private static String sum(InputStream input) throws IOException {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-512");
            byte[] buffer = new byte[1 << 16];
            for (int count; (count = input.read(buffer)) > 0; ) digest.update(buffer, 0, count);
            return HexFormat.of().formatHex(digest.digest());
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    private static JsonObject list(Path file) throws IOException {
        if (!Files.isRegularFile(file, LinkOption.NOFOLLOW_LINKS) || Files.size(file) > LARGEST_INDEX) throw new IllegalArgumentException("Este modpack não tem a lista do que usa.");
        try {
            return JsonParser.parseString(Files.readString(file)).getAsJsonObject();
        } catch (JsonParseException | IllegalStateException | java.nio.charset.CharacterCodingException e) {
            throw new IllegalArgumentException("A lista deste modpack está estragada.");
        }
    }

    private static void download(List<Item> files, Path target, Software.Workshop workshop) throws IOException {
        long total = files.stream().mapToLong(Item::size).sum(), done = 0;
        if (total > Zips.Limits.of(target).bytes()) throw new IllegalArgumentException("Este modpack não cabe no disco: ele tem " + (total >> 20) + " MB.");
        workshop.say("Baixando " + files.size() + (files.size() == 1 ? " arquivo" : " arquivos") + " do modpack, " + Math.max(1, total >> 20) + " MB...");
        for (Item one : files) {
            if (Zips.Limits.of(target).bytes() == 0) throw new IllegalArgumentException("Este modpack não cabe no disco.");
            Path file = at(target, one.path);
            Files.createDirectories(file.getParent());
            long before = done;
            fetch(one, file, workshop, (now, size) -> workshop.downloading(Math.min(total, before + now), total));
            done += one.size;
        }
        workshop.say("Baixados, com a soma SHA-512 de cada um conferida.");
    }

    /** With hundreds of files, one that fails for a moment doesn't ruin the others. */
    private static void fetch(Item one, Path file, Software.Workshop workshop, Downloads.Watcher watcher) throws IOException {
        for (int tried = 1; ; tried++) {
            try {
                workshop.downloads().fetch(one.file, file, line -> {
                }, watcher);
                return;
            } catch (IOException e) {
                if (tried == TRIES || e instanceof Downloads.Missing || Thread.currentThread().isInterrupted()) throw new IOException(name(one.path) + " não veio: " + e.getMessage());
            }
        }
    }
}
