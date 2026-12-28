package yukirito.daemon;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParseException;
import com.google.gson.JsonParser;

import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.nio.file.DirectoryStream;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** What is inside of a .mrpack: a list of files to download, some that come in it, and exactly which program it was made with. Anybody can write one, so nothing in it is trusted. */
final class Modpack {

    /** @param size what the author says, which can be wrong: only the sum decides if the file is the right one @param project of the catalogue, null if it comes from somewhere else */
    record Item(String path, Downloads.File file, long size, String project) {
        String name() {
            return path.substring(path.lastIndexOf('/') + 1);
        }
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
    private static final int MOST_FILES = 5000, LARGEST_INDEX = 16 << 20, TRIES = 3, ASKED = 100;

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
    private static Set<Item> client(Index index, Modrinth modrinth) throws IOException {
        List<String> projects = List.copyOf(new LinkedHashSet<>(index.files.stream().map(Item::project).filter(project -> project != null).toList()));
        Set<String> client = new HashSet<>();
        for (int i = 0; i < projects.size(); i += ASKED) {
            modrinth.projects(projects.subList(i, Math.min(projects.size(), i + ASKED))).forEach((id, project) -> {
                if (project.has("server_side") && project.get("server_side").getAsString().equals("unsupported")) client.add(id);
            });
        }
        return new LinkedHashSet<>(index.files.stream().filter(one -> one.project != null && client.contains(one.project)).toList());
    }

    /** Takes those out, except the ones that another mod of the server says it needs: many libraries are wrong in their page. */
    private static List<String> drop(Index index, Set<Item> client, Path files, List<Path> inside) throws IOException {
        Map<Item, Needs> doubtful = new LinkedHashMap<>();
        Set<String> here = new HashSet<>();
        Deque<String> needed = new ArrayDeque<>();
        for (Item one : index.files) {
            if (!one.path.endsWith(".jar")) continue;
            Needs needs = Needs.of(at(files, one));
            if (client.contains(one)) {
                doubtful.put(one, needs);
                continue;
            }
            here.addAll(needs.own());
            needed.addAll(needs.others());
        }
        for (Path jar : inside) {
            Needs needs = Needs.of(jar);
            here.addAll(needs.own());
            needed.addAll(needs.others());
        }
        while (!needed.isEmpty()) {
            String id = needed.pop();
            if (here.contains(id)) continue;
            Item found = doubtful.entrySet().stream().filter(each -> each.getValue().own().contains(id)).map(Map.Entry::getKey).findFirst().orElse(null);
            if (found == null) continue; //of the game, or inside of another one
            Needs needs = doubtful.remove(found);
            here.addAll(needs.own());
            needed.addAll(needs.others());
        }
        List<String> left = new ArrayList<>();
        for (Item one : client) {
            if (!doubtful.containsKey(one) && one.path.endsWith(".jar")) continue;
            Files.deleteIfExists(at(files, one));
            left.add(one.name());
        }
        return left;
    }

    private static Path at(Path folder, Item one) {
        Path file = folder;
        for (String part : Folder.parts(one.path)) file = file.resolve(part);
        return file;
    }

    /** Puts everything but the program in the folder. Nothing goes there before all of it came. */
    static Index install(Definition.Pack pack, Software.Workshop workshop, Modrinth modrinth) throws IOException {
        Folder folder = workshop.folder();
        Path file = folder.temporary(), opened = folder.temporary(), files = folder.temporary();
        try {
            workshop.downloads().fetch(pack.file(), file, workshop::say, workshop::downloading);
            Files.createDirectory(opened);
            Files.createDirectory(files);
            try (InputStream input = Files.newInputStream(file)) {
                Zips.extract(input, opened, Zips.Limits.of(opened));
            }
            Files.delete(file);
            Index index = read(list(opened.resolve(INDEX)));
            Set<Item> client = client(index, modrinth); //before what takes long
            download(index.files, files, workshop);
            List<Path> inside = new ArrayList<>();
            for (String name : OVERRIDES) {
                Path mods = opened.resolve(name).resolve("mods");
                if (!Files.isDirectory(mods, LinkOption.NOFOLLOW_LINKS)) continue;
                try (DirectoryStream<Path> jars = Files.newDirectoryStream(mods, "*.jar")) {
                    jars.forEach(inside::add);
                }
            }
            List<String> left = new ArrayList<>(index.left);
            left.addAll(drop(index, client, files, inside));
            if (!left.isEmpty()) workshop.say(left.size() + (left.size() == 1 ? " mod ficou" : " mods ficaram") + " de fora, por ser só de quem joga: " + String.join(", ", left) + ".");
            folder.merge(files, "");
            for (String name : OVERRIDES) { //what is only of the server wins
                Path more = opened.resolve(name);
                if (!Files.isDirectory(more, LinkOption.NOFOLLOW_LINKS)) continue;
                for (String own : CLIENT) Folder.erase(more.resolve(own));
                folder.merge(more, "");
            }
            if (!inside.isEmpty()) workshop.say("Estes vieram dentro do modpack, e o Modrinth não diz se servem num servidor: " + String.join(", ", inside.stream().map(jar -> jar.getFileName().toString()).sorted().toList()) + ". Se ele não ligar por causa de um deles, tire em Mods.");
            return index;
        } finally {
            Files.deleteIfExists(file);
            Folder.erase(opened);
            Folder.erase(files);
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
            Path file = at(target, one);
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
                if (tried == TRIES || e instanceof Downloads.Missing || Thread.currentThread().isInterrupted()) throw new IOException(one.name() + " não veio: " + e.getMessage());
            }
        }
    }
}
