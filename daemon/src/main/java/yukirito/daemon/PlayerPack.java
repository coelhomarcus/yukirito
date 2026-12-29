package yukirito.daemon;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

/** What who plays has to install to join a server with mods, all in one file that their launcher opens: the program, the version and the same mods. */
final class PlayerPack {

    /** Ready to be downloaded, until another one is made for the same server. */
    private record Made(String id, Path file, long at) {
    }

    /**
     * A mod of the server.
     *
     * @param entry how the list tells where it is downloaded from, null for one that has to go inside
     * @param why "required", "optional", "unsupported" or "unknown", as its page says, "own" if nobody knows it and "needed" if another one that goes asks for it
     */
    private record Mod(Addons.Installed one, JsonObject project, JsonObject entry, String why) {
        boolean goes() {
            return !why.equals("optional") && !why.equals("unsupported");
        }
    }

    /** The modpack that the server was made with. @param mods the paths of its mods that who plays keeps @param changed the projects that the server has in another version, which go whatever their pages say @param removed the names of those that the server no longer has */
    private record Base(JsonObject index, Path opened, Set<String> mods, Set<String> changed, List<String> removed) {
    }

    private static final String MODS = "mods/";
    /** What of a modpack is of who plays. */
    private static final List<String> OVERRIDES = List.of("overrides", "client-overrides");
    private static final long OLD = 3_600_000;

    private final Servers servers;
    private final Addons addons;
    private final Modrinth modrinth;
    private final Map<String, Made> made = new ConcurrentHashMap<>();

    PlayerPack(Servers servers, Addons addons, Modrinth modrinth) {
        this.servers = servers;
        this.addons = addons;
        this.modrinth = modrinth;
    }

    /** Makes the file and says what is in it. @param chosen the files of the mods that go, among those told before, or null for what their pages say */
    JsonObject make(Server server, Set<String> chosen) throws IOException {
        Modrinth.Place place = server.read(one -> Modrinth.place(one.software, one.version));
        if (place == null || !place.folder().equals("mods")) throw new IllegalArgumentException("Só um servidor com mods precisa disto: nos outros, entram com o Minecraft normal.");
        if (server.read(one -> one.install) != Definition.Install.READY) throw new IllegalArgumentException("O servidor não está instalado.");
        if (server.busy() != null) throw new IllegalArgumentException(server.busy() + ". Espere acabar.");
        Definition.Pack pack = server.read(one -> one.pack);
        List<Addons.Installed> here = addons.installed(server, place, false);
        Path opened = server.folder.temporary(), file = server.folder.temporary();
        boolean whole = false;
        try {
            Base base = pack == null ? null : base(server, pack, here, opened);
            List<Mod> mods = mods(server, place, base == null ? here : here.stream().filter(one -> !base.mods.contains(MODS + one.file().name())).toList(), base == null ? Set.of() : base.changed);
            List<Mod> going = mods.stream().filter(one -> chosen == null ? one.goes() : chosen.contains(one.one.file().name())).toList();
            write(server, base, going, file);
            whole = true;
            return tell(server, pack, base, mods, going, keep(server, file));
        } finally {
            Folder.erase(opened);
            if (!whole) Files.deleteIfExists(file);
        }
    }

    /** One that was made. */
    Path file(Server server, String id) {
        Made one = made.get(server.id);
        if (one == null || !one.id.equals(id) || !Files.isRegularFile(one.file)) throw new IllegalArgumentException("Este pacote não está mais aqui: abra a janela dele de novo.");
        return one.file;
    }

    private Made keep(Server server, Path file) throws IOException {
        Made fresh = new Made(UUID.randomUUID().toString(), file, System.currentTimeMillis()), old = made.put(server.id, fresh);
        if (old != null) Files.deleteIfExists(old.file);
        for (Map.Entry<String, Made> each : made.entrySet()) if (each.getValue().at < fresh.at - OLD && made.remove(each.getKey(), each.getValue())) Files.deleteIfExists(each.getValue().file);
        return fresh;
    }

    private JsonObject tell(Server server, Definition.Pack pack, Base base, List<Mod> mods, List<Mod> going, Made file) throws IOException {
        JsonObject json = new JsonObject();
        json.addProperty("id", file.id);
        json.addProperty("size", Files.size(file.file));
        JsonArray list = new JsonArray();
        for (Mod mod : mods) {
            JsonObject one = new JsonObject();
            one.addProperty("file", mod.one.file().name());
            if (mod.project != null) Addons.describe(one, mod.project);
            one.addProperty("why", mod.why);
            if (going.contains(mod)) one.addProperty("goes", true);
            list.add(one);
        }
        json.add("mods", list);
        if (base != null) {
            JsonObject from = new JsonObject();
            from.addProperty("title", pack.title());
            from.addProperty("version", pack.version());
            JsonArray removed = new JsonArray();
            base.removed.forEach(removed::add);
            from.add("removed", removed);
            json.add("base", from);
        }
        return json;
    }

    // ---- what goes

    private List<Mod> mods(Server server, Modrinth.Place place, List<Addons.Installed> here, Set<String> always) throws IOException {
        Map<String, JsonObject> projects = modrinth.projects(here.stream().map(Addons.Installed::project).filter(id -> id != null).distinct().toList());
        List<Mod> all = new ArrayList<>();
        for (Addons.Installed one : here) {
            JsonObject project = one.release() == null ? null : projects.get(one.project());
            String client = project == null || !project.has("client_side") ? "own" : always.contains(one.project()) ? "required" : project.get("client_side").getAsString();
            all.add(new Mod(one, project, entry(one), client));
        }
        Map<String, Needs> needs = new LinkedHashMap<>();
        for (Mod mod : all) {
            Needs each = addons.needs(server, place, mod.one.file());
            needs.put(mod.one.file().name(), each == null ? Needs.NOTHING : each);
        }
        for (boolean again = true; again; ) { //a library that its page calls optional isn't, for who asks for it
            again = false;
            Set<String> asked = new HashSet<>();
            for (Mod mod : all) if (mod.goes()) asked.addAll(needs.get(mod.one.file().name()).others());
            for (int i = 0; i < all.size(); i++) {
                Mod mod = all.get(i);
                if (mod.goes() || asked.stream().noneMatch(needs.get(mod.one.file().name())::has)) continue;
                all.set(i, new Mod(mod.one, mod.project, mod.entry, "needed"));
                again = true;
            }
        }
        return all;
    }

    /** Exactly the file that is in the server. Null if the catalogue doesn't have it, or not where the format lets files come from. */
    private static JsonObject entry(Addons.Installed one) {
        if (one.release() == null) return null;
        for (JsonElement each : one.release().getAsJsonArray("files")) {
            JsonObject file = each.getAsJsonObject(), hashes = file.getAsJsonObject("hashes");
            if (!hashes.has("sha1") || !hashes.get("sha1").getAsString().equalsIgnoreCase(one.sha1()) || !Modrinth.isOurs(file.get("url").getAsString())) continue;
            JsonObject entry = new JsonObject(), sums = new JsonObject(), env = new JsonObject();
            entry.addProperty("path", MODS + one.file().name());
            for (String sum : List.of("sha1", "sha512")) sums.addProperty(sum, hashes.get(sum).getAsString());
            entry.add("hashes", sums);
            for (String side : List.of("client", "server")) env.addProperty(side, "required");
            entry.add("env", env);
            JsonArray from = new JsonArray();
            from.add(file.get("url").getAsString());
            entry.add("downloads", from);
            entry.addProperty("fileSize", one.file().size());
            return entry;
        }
        return null;
    }

    /** Who made the modpack knows what who plays needs: from it only goes away what the server no longer has, as it was. */
    private Base base(Server server, Definition.Pack pack, List<Addons.Installed> here, Path opened) throws IOException {
        Modpack.open(pack, opened, server.quiet());
        JsonObject index = Modpack.list(opened.resolve(Modpack.INDEX));
        Modpack.Index read = Modpack.read(index);
        Set<String> ofPlayers = Modpack.client(read, modrinth), mods = new HashSet<>(), changed = new HashSet<>();
        Map<String, String> projects = new HashMap<>();
        for (Modpack.Item one : read.files()) if (one.project() != null) projects.put(one.path(), one.project());
        List<String> removed = new ArrayList<>();
        JsonArray files = new JsonArray();
        for (JsonElement each : index.getAsJsonArray("files")) {
            JsonObject one = each.getAsJsonObject();
            String path = String.join("/", Folder.parts(one.get("path").getAsString()));
            boolean both = Modpack.isMod(path) && !ofPlayers.contains(path) && !Modpack.isNotFor("server", one);
            JsonObject hashes = one.getAsJsonObject("hashes");
            if (both && !has(here, path, hashes.has("sha1") ? hashes.get("sha1").getAsString() : null)) {
                String project = projects.get(path);
                if (project != null && here.stream().anyMatch(other -> project.equals(other.project()))) changed.add(project);
                else removed.add(path.substring(MODS.length()));
                continue;
            }
            mods.add(path);
            files.add(one);
        }
        index.add("files", files);
        Path inside = opened.resolve(OVERRIDES.getFirst());
        if (Files.isDirectory(inside, LinkOption.NOFOLLOW_LINKS)) for (String path : Merge.files(inside)) {
            if (!Modpack.isMod(path)) continue;
            if (has(here, path, Addons.sum(Files.newInputStream(Merge.at(inside, path))))) {
                mods.add(path);
                continue;
            }
            removed.add(path.substring(MODS.length()));
            Files.delete(Merge.at(inside, path));
        }
        return new Base(index, opened, mods, changed, removed);
    }

    private static boolean has(List<Addons.Installed> here, String path, String sha1) {
        return here.stream().anyMatch(one -> path.equals(MODS + one.file().name()) && (sha1 == null || sha1.equalsIgnoreCase(one.sha1())));
    }

    // ---- the file

    private static void write(Server server, Base base, List<Mod> going, Path target) throws IOException {
        JsonObject index = base == null ? new JsonObject() : base.index, needs = new JsonObject();
        index.addProperty("formatVersion", 1);
        index.addProperty("game", "minecraft");
        index.addProperty("versionId", LocalDate.now().toString());
        index.addProperty("name", server.name());
        if (!index.has("files")) index.add("files", new JsonArray());
        String version = server.read(one -> one.version), build = server.read(one -> one.build);
        needs.addProperty("minecraft", version);
        needs.addProperty(Modpack.loader(server.read(one -> one.software)), build);
        index.add("dependencies", needs);
        for (Mod mod : going) if (mod.entry != null) index.getAsJsonArray("files").add(mod.entry);
        try (OutputStream output = Files.newOutputStream(target); ZipOutputStream zip = new ZipOutputStream(output, StandardCharsets.UTF_8)) {
            zip.putNextEntry(new ZipEntry(Modpack.INDEX));
            zip.write(index.toString().getBytes(StandardCharsets.UTF_8));
            Set<String> written = new HashSet<>();
            for (Mod mod : going) {
                if (mod.entry != null) continue;
                String path = OVERRIDES.getFirst() + "/" + MODS + mod.one.file().name();
                written.add(path);
                zip.putNextEntry(new ZipEntry(path));
                server.folder.send(MODS + mod.one.file().name(), zip);
            }
            if (base == null) return;
            for (String place : OVERRIDES) {
                Path folder = base.opened.resolve(place);
                if (!Files.isDirectory(folder, LinkOption.NOFOLLOW_LINKS)) continue;
                for (String path : Merge.files(folder)) {
                    if (!written.add(place + "/" + path)) continue;
                    zip.putNextEntry(new ZipEntry(place + "/" + path));
                    try (InputStream input = Files.newInputStream(Merge.at(folder, path))) {
                        input.transferTo(zip);
                    }
                }
            }
        }
    }
}
