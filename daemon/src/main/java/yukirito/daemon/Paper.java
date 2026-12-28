package yukirito.daemon;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;

import java.io.IOException;
import java.util.ArrayList;
import java.util.List;

/** The projects of PaperMC. */
final class Paper implements Software {

    private static final String API = "https://fill.papermc.io/v3/projects/";
    /** How many of the newest versions are asked if they already have a stable build. */
    private static final int LOOKED = 4;

    private final Downloads downloads;
    private final String project, name, about;

    Paper(Downloads downloads, String project, String name, String about) {
        this.downloads = downloads;
        this.project = project;
        this.name = name;
        this.about = about;
    }

    @Override
    public String name() {
        return name;
    }

    @Override
    public String about() {
        return about;
    }

    @Override
    public boolean isProxy() {
        return project.equals("velocity");
    }

    @Override
    public String stop() {
        return isProxy() ? "shutdown" : "stop";
    }

    private JsonArray versions() throws IOException {
        return downloads.json(API + project + "/versions").getAsJsonObject().getAsJsonArray("versions");
    }

    @Override
    public Catalog catalog() throws IOException {
        List<String> versions = new ArrayList<>();
        for (JsonElement element : versions()) {
            String id = element.getAsJsonObject().getAsJsonObject("version").get("id").getAsString();
            if (Versions.isRelease(id)) versions.add(id);
        }
        versions.sort(Versions.ORDER.reversed());
        for (String version : versions.subList(0, Math.min(LOOKED, versions.size()))) if (isStable(newest(version))) return new Catalog(versions, version);
        return new Catalog(versions, versions.isEmpty() ? null : versions.getFirst());
    }

    private static boolean isStable(JsonObject build) {
        String channel = build.get("channel").getAsString();
        return channel.equals("STABLE") || channel.equals("RECOMMENDED");
    }

    /** The newest stable build, or the newest of all while there is no stable one. */
    private JsonObject newest(String version) throws IOException {
        JsonArray builds = downloads.json(API + project + "/versions/" + version + "/builds").getAsJsonArray();
        JsonObject best = null;
        for (JsonElement element : builds) {
            JsonObject build = element.getAsJsonObject();
            if (best == null || isStable(build) && !isStable(best) || isStable(build) == isStable(best) && build.get("id").getAsInt() > best.get("id").getAsInt()) best = build;
        }
        if (best == null) throw Software.missing(name, version);
        return best;
    }

    @Override
    public Installed install(String version, Workshop workshop) throws IOException {
        JsonObject known = null;
        for (JsonElement element : versions()) {
            JsonObject one = element.getAsJsonObject().getAsJsonObject("version");
            if (one.get("id").getAsString().equals(version)) known = one;
        }
        if (known == null) throw Software.missing(name, version);
        JsonObject build = newest(version), file = build.getAsJsonObject("downloads").getAsJsonObject("server:default");
        workshop.say(name + " " + version + ", build " + build.get("id").getAsString() + (isStable(build) ? "." : ". Esta versão ainda não tem um build estável."));
        Software.fetch(workshop, new Downloads.File(file.get("url").getAsString(), "SHA-256", file.getAsJsonObject("checksums").get("sha256").getAsString(), file.get("size").getAsLong()), JAR);
        int java = known.getAsJsonObject("java").getAsJsonObject("version").get("minimum").getAsInt();
        if (isProxy()) Properties.prepareVelocity(workshop.folder());
        return new Installed(build.get("id").getAsString(), Math.max(8, java), isProxy() ? List.of("-jar", JAR) : LAUNCH);
    }
}
