package yukirito.daemon;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParseException;

import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** The open catalogue of plugins, mods and modpacks. It publishes the sum of each file, and asks for no account. */
class Modrinth {

    private static final String API = "https://api.modrinth.com/v2/", FILES = "cdn.modrinth.com";
    static final String MODPACK = "modpack", DATAPACK = "datapack";

    /**
     * What a server takes from the catalogue.
     *
     * @param folder where they go
     * @param type how the catalogue calls them
     * @param loaders which programs they are made for, any of them serves
     * @param version of Minecraft, empty if it does not matter, as in a proxy
     */
    record Place(String folder, String type, List<String> loaders, String version) {

        /** How the names of the files end. */
        String ending() {
            return type.equals(DATAPACK) ? ".zip" : ".jar";
        }

        boolean takes(JsonObject release) {
            return loaders.stream().anyMatch(words(release, "loaders")::contains) && (version.isEmpty() || words(release, "game_versions").contains(version));
        }
    }

    private final Downloads downloads;

    Modrinth(Downloads downloads) {
        this.downloads = downloads;
    }

    /** Null for a program that takes neither plugins nor mods, or that nobody knows. */
    static Place place(String software, String version) {
        return switch (software) {
            case "paper" -> new Place("plugins", "plugin", List.of("paper", "spigot", "bukkit"), version);
            case "purpur" -> new Place("plugins", "plugin", List.of("purpur", "paper", "spigot", "bukkit"), version);
            case "velocity" -> new Place("plugins", "plugin", List.of("velocity"), "");
            case "fabric", "forge", "neoforge" -> new Place("mods", "mod", List.of(software), version);
            default -> null;
        };
    }

    /** The datapacks, which are of the game itself and go inside of the world. Null where there are none. @param world the path of it */
    static Place datapacks(String world, String version) {
        return version.isEmpty() || Versions.ORDER.compare(version, "1.13") < 0 ? null : new Place(world + "/datapacks", DATAPACK, List.of(DATAPACK), version);
    }

    static List<String> words(JsonObject json, String key) {
        List<String> words = new ArrayList<>();
        if (json.has(key) && json.get(key).isJsonArray()) json.getAsJsonArray(key).forEach(word -> words.add(word.getAsString()));
        return words;
    }

    /**
     * What is looked for.
     *
     * @param order one of ORDERS
     * @param with every one has all of these categories
     * @param without and none of these
     * @param hidden projects left out, by their ids
     * @param alone only those that who plays doesn't have to install
     * @param open only those with the code open
     */
    record Search(String text, int from, int count, String order, List<String> with, List<String> without, List<String> hidden, boolean alone, boolean open) {

        static final List<String> ORDERS = List.of("relevance", "downloads", "follows", "updated", "newest");
        private static final int MOST = 100;

        Search {
            if (text.length() > 200 || from < 0 || count < 1 || count > MOST || !ORDERS.contains(order) || with.size() + without.size() > 40 || hidden.size() > MOST) throw new IllegalArgumentException("Pedido inválido.");
            for (List<String> names : List.of(with, without)) for (String name : names) if (!name.matches("[a-z0-9-]{2,40}")) throw new IllegalArgumentException("Pedido inválido.");
            hidden.forEach(Modrinth::id);
        }
    }

    JsonObject search(Place place, Search search) throws IOException {
        JsonArray facets = new JsonArray();
        facets.add(any("project_type:", List.of(place.type)));
        facets.add(any("categories:", place.loaders));
        if (!place.version.isEmpty()) facets.add(any("versions:", List.of(place.version)));
        if (place.type.equals("mod")) facets.add(any("server_side:", List.of("required", "optional", "unknown"))); //not those only for who plays
        if (place.type.equals(MODPACK)) facets.add(any("server_side:", List.of("required", "optional")));
        search.with.forEach(name -> facets.add(any("categories:", List.of(name))));
        search.without.forEach(name -> facets.add(any("categories!=", List.of(name))));
        search.hidden.forEach(id -> facets.add(any("project_id!=", List.of(id))));
        if (search.alone) facets.add(any("client_side:", List.of("optional", "unsupported")));
        if (search.open) facets.add(any("open_source:", List.of("true")));
        return ask("search?limit=" + search.count + "&offset=" + search.from + "&index=" + search.order + "&query=" + encode(search.text) + "&facets=" + encode(facets.toString()), null).getAsJsonObject();
    }

    /** @param named by its id or by the name in its address */
    JsonObject project(String named) throws IOException {
        return ask("project/" + named(named), null).getAsJsonObject();
    }

    /** Who makes it, or an empty text. */
    String author(String named) throws IOException {
        JsonArray members = ask("project/" + named(named) + "/members", null).getAsJsonArray();
        for (JsonElement each : members) {
            JsonObject member = each.getAsJsonObject();
            if (member.has("is_owner") && member.get("is_owner").getAsBoolean() || members.size() == 1) return member.getAsJsonObject("user").get("username").getAsString();
        }
        return "";
    }

    private static JsonArray any(String start, List<String> words) {
        JsonArray list = new JsonArray();
        words.forEach(word -> list.add(start + word));
        return list;
    }

    /** Only those that serve there, newest first. */
    List<JsonObject> releases(Place place, String project) throws IOException {
        return releases(place, project, false);
    }

    /** @param news with what changed in each one, which can be long */
    List<JsonObject> releases(Place place, String project, boolean news) throws IOException {
        String asked = "project/" + named(project) + "/version?include_changelog=" + news + "&loaders=" + encode(any("", place.loaders).toString());
        if (!place.version.isEmpty()) asked += "&game_versions=" + encode(any("", List.of(place.version)).toString());
        List<JsonObject> all = new ArrayList<>();
        for (JsonElement each : ask(asked, null).getAsJsonArray()) if (place.takes(each.getAsJsonObject())) all.add(each.getAsJsonObject());
        return all;
    }

    JsonObject release(String id) throws IOException {
        return ask("version/" + id(id), null).getAsJsonObject();
    }

    /** By their ids. */
    Map<String, JsonObject> projects(Collection<String> ids) throws IOException {
        Map<String, JsonObject> all = new LinkedHashMap<>();
        if (ids.isEmpty()) return all;
        for (JsonElement each : ask("projects?ids=" + encode(any("", List.copyOf(ids)).toString()), null).getAsJsonArray()) all.put(each.getAsJsonObject().get("id").getAsString(), each.getAsJsonObject());
        return all;
    }

    /** Which release each file is, by its SHA-1. Those it does not know are left out. */
    JsonObject known(Collection<String> sums) throws IOException {
        return ask("version_files", sums(sums)).getAsJsonObject();
    }

    /** The newest release that serves there for each file, by its SHA-1. @param finished without those still being tested */
    JsonObject newest(Place place, Collection<String> sums, boolean finished) throws IOException {
        JsonObject body = sums(sums);
        if (finished) body.add("version_types", any("", List.of("release")));
        body.add("loaders", any("", place.loaders));
        if (!place.version.isEmpty()) body.add("game_versions", any("", List.of(place.version)));
        return ask("version_files/update", body).getAsJsonObject();
    }

    private static JsonObject sums(Collection<String> sums) {
        JsonObject body = new JsonObject();
        body.add("hashes", any("", List.copyOf(sums)));
        body.addProperty("algorithm", "sha1");
        return body;
    }

    static boolean isOurs(String url) {
        URI address = URI.create(url);
        return "https".equals(address.getScheme()) && FILES.equals(address.getHost());
    }

    /** The file of a release, which is only taken from them. */
    static Downloads.File file(JsonObject release) {
        JsonObject chosen = main(release);
        String url = chosen.get("url").getAsString();
        if (!isOurs(url)) throw new IllegalArgumentException("O arquivo está fora do Modrinth.");
        return new Downloads.File(url, "SHA-512", chosen.getAsJsonObject("hashes").get("sha512").getAsString(), chosen.get("size").getAsLong());
    }

    /** What it is called: one of that place, and nothing that goes to another folder. */
    static String name(JsonObject release, Place place) {
        return named(main(release).get("filename").getAsString(), place);
    }

    static String named(String name, Place place) {
        if (!name.toLowerCase().endsWith(place.ending()) || !Folder.parts(name).equals(List.of(name))) throw new IllegalArgumentException("Isto não é um " + place.ending() + ": " + name + ".");
        return name;
    }

    static boolean isModpack(JsonObject release) {
        return main(release).get("filename").getAsString().toLowerCase().endsWith(".mrpack");
    }

    private static JsonObject main(JsonObject release) {
        JsonArray files = release.getAsJsonArray("files");
        for (JsonElement each : files) if (each.getAsJsonObject().get("primary").getAsBoolean()) return each.getAsJsonObject();
        if (files.isEmpty()) throw new IllegalArgumentException("Esta versão não tem arquivo.");
        return files.get(0).getAsJsonObject();
    }

    private static String id(String given) {
        if (!given.matches("[A-Za-z0-9]{6,12}")) throw new IllegalArgumentException("Pedido inválido.");
        return given;
    }

    private static String named(String given) {
        if (!given.matches("[\\w!@$()`.+,\"'-]{3,64}")) throw new IllegalArgumentException("Pedido inválido.");
        return encode(given);
    }

    private static String encode(String text) {
        return URLEncoder.encode(text, StandardCharsets.UTF_8);
    }

    /** @param body null to only read */
    JsonElement ask(String path, JsonObject body) throws IOException {
        try {
            return downloads.now(API + path, body);
        } catch (JsonParseException e) {
            throw new IOException("o Modrinth respondeu algo que não se entende");
        }
    }
}
