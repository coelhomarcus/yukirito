package yukirito.daemon;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;

import java.io.IOException;
import java.util.List;

/** The modpacks of the catalogue that work in a server, to create one with them. */
final class Modpacks {

    /** @param software the id of one of ours @param version of Minecraft */
    record Choice(String software, String version, Definition.Pack pack) {
    }

    private static final List<String> PROGRAMS = List.of("fabric", "neoforge", "forge");

    private final Modrinth modrinth;

    Modpacks(Modrinth modrinth) {
        this.modrinth = modrinth;
    }

    /** @param program one of ours, or empty for any @param version of Minecraft, or empty for any */
    JsonObject search(String program, String version, Modrinth.Search asked) throws IOException {
        if (!program.isEmpty() && !PROGRAMS.contains(program) || !version.isEmpty() && !Versions.isRelease(version)) throw new IllegalArgumentException("Pedido inválido.");
        return Addons.found(modrinth.search(new Modrinth.Place("", Modrinth.MODPACK, program.isEmpty() ? PROGRAMS : List.of(program), version), asked));
    }

    private static boolean serves(JsonObject release) {
        return program(release) != null && Modrinth.isModpack(release) && version(release) != null;
    }

    private static String program(JsonObject release) {
        return PROGRAMS.stream().filter(Modrinth.words(release, "loaders")::contains).findFirst().orElse(null);
    }

    /** The newest one it says. The list inside of the modpack has the last word. */
    private static String version(JsonObject release) {
        return Modrinth.words(release, "game_versions").stream().filter(Versions::isRelease).max(Versions.ORDER).orElse(null);
    }

    JsonObject releases(String project) throws IOException {
        List<JsonObject> all = Addons.shown(modrinth.releases(new Modrinth.Place("", Modrinth.MODPACK, PROGRAMS, ""), project).stream().filter(Modpacks::serves).toList());
        JsonArray list = new JsonArray();
        for (JsonObject release : all) list.add(tell(release));
        JsonObject answer = new JsonObject(), choice = Addons.choose(all);
        answer.add("releases", list);
        if (choice != null) answer.addProperty("choice", choice.get("id").getAsString());
        return answer;
    }

    private static JsonObject tell(JsonObject release) {
        JsonObject json = Addons.tell(release);
        json.addProperty("software", program(release));
        json.addProperty("minecraft", version(release));
        json.add("needs", new JsonArray());
        return json;
    }

    private List<JsonObject> every(Definition.Pack pack, String software, boolean news) throws IOException {
        return modrinth.releases(new Modrinth.Place("", Modrinth.MODPACK, List.of(software), ""), pack.project(), news).stream().filter(Modpacks::serves).toList();
    }

    /** Null if the author erased it. */
    private static JsonObject now(List<JsonObject> every, Definition.Pack pack) {
        return every.stream().filter(one -> Modrinth.file(one).url().equals(pack.file().url())).findFirst().orElse(null);
    }

    /** What changed since the version that the server has. @param id of the release it would go to */
    JsonObject changes(Definition.Pack pack, String software, String id) throws IOException {
        List<JsonObject> every = every(pack, software, true);
        JsonObject now = now(every, pack);
        if (now == null) throw new IllegalArgumentException("O autor apagou a versão " + pack.version() + " do modpack.");
        return Addons.changes(every, now, id);
    }

    /** Those that can take the place of the one that is there: of the same program, newer, and never for an older Minecraft. */
    JsonObject newer(Definition.Pack pack, String software, String minecraft) throws IOException {
        List<JsonObject> every = every(pack, software, false);
        JsonObject now = now(every, pack), answer = new JsonObject();
        List<JsonObject> all = now == null ? List.of() : Addons.shown(every.stream().filter(one -> Addons.isNewer(one, now) && Versions.ORDER.compare(version(one), minecraft) >= 0).toList());
        JsonArray list = new JsonArray();
        for (JsonObject release : all) list.add(tell(release));
        answer.add("releases", list);
        //for the same Minecraft first, since a world doesn't come back from a newer one, and whoever has a finished one is only told of another finished one
        List<JsonObject> finished = all.stream().filter(one -> Addons.isFinished(one) || !Addons.isFinished(now)).toList(), same = finished.stream().filter(one -> version(one).equals(minecraft)).toList();
        JsonObject choice = Addons.choose(same.isEmpty() ? finished : same);
        if (choice != null) answer.addProperty("choice", choice.get("id").getAsString());
        return answer;
    }

    Choice choose(String id) throws IOException {
        JsonObject release = modrinth.release(id);
        if (!serves(release)) throw new IllegalArgumentException("Este modpack não serve num servidor.");
        JsonObject project = modrinth.project(release.get("project_id").getAsString());
        return new Choice(program(release), version(release), new Definition.Pack(project.get("id").getAsString(), project.get("slug").getAsString(), project.get("title").getAsString(), release.get("version_number").getAsString(), Modrinth.file(release), !project.has("client_side") || project.get("client_side").getAsString().equals("required"), ""));
    }
}
