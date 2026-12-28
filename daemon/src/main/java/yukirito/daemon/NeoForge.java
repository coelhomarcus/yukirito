package yukirito.daemon;

import com.google.gson.JsonElement;
import com.google.gson.JsonPrimitive;

import java.io.IOException;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;

final class NeoForge implements Software {

    private static final String API = "https://maven.neoforged.net/api/maven/versions/releases/net/neoforged/neoforge", MAVEN = "https://maven.neoforged.net/releases/net/neoforged/neoforge/";

    private final Downloads downloads;

    NeoForge(Downloads downloads) {
        this.downloads = downloads;
    }

    @Override
    public String name() {
        return "NeoForge";
    }

    @Override
    public String about() {
        return "Com mods, o sucessor do Forge.";
    }

    /** 21.1.5 is for 1.21.1, 21.0.5 for 1.21, 26.4.1.7 for 26.4.1 and 26.4.0.3 for 26.4. Null if it is for no release. */
    static String minecraft(String build) {
        if (!build.matches("\\d+(\\.\\d+){2,3}(-beta)?")) return null;
        String[] parts = build.replace("-beta", "").split("\\.");
        int year = Integer.parseInt(parts[0]);
        if (year < 20 || year > 21 && year < 26 || (year >= 26) != (parts.length == 4)) return null;
        if (year < 26) return "1." + parts[0] + (parts[1].equals("0") ? "" : "." + parts[1]);
        return parts[0] + "." + parts[1] + (parts[2].equals("0") ? "" : "." + parts[2]);
    }

    /** The newest build of each version, one that is not a beta if there is any. */
    private Map<String, String> builds() throws IOException {
        Map<String, String> best = new TreeMap<>(Versions.ORDER.reversed());
        for (JsonElement each : downloads.json(API).getAsJsonObject().getAsJsonArray("versions")) {
            String build = each.getAsString(), version = minecraft(build);
            if (version == null) continue;
            best.merge(version, build, (a, b) -> a.endsWith("-beta") != b.endsWith("-beta") ? a.endsWith("-beta") ? b : a : Versions.ORDER.compare(a, b) > 0 ? a : b);
        }
        return best;
    }

    @Override
    public Catalog catalog() throws IOException {
        Map<String, String> builds = builds();
        return new Catalog(List.copyOf(builds.keySet()), builds.entrySet().stream().filter(entry -> !entry.getValue().endsWith("-beta")).map(Map.Entry::getKey).findFirst().orElse(null));
    }

    @Override
    public Installed install(String version, Workshop workshop) throws IOException {
        String build = builds().get(version);
        if (build == null) throw Software.missing(name(), version);
        return install(version, build, workshop);
    }

    @Override
    public Installed install(String version, String build, Workshop workshop) throws IOException {
        if (!version.equals(minecraft(build)) || !downloads.json(API).getAsJsonObject().getAsJsonArray("versions").contains(new JsonPrimitive(build))) throw Software.missing(name(), build);
        workshop.say("NeoForge " + build + " para o Minecraft " + version + (build.endsWith("-beta") ? ", que ainda é uma beta." : "."));
        return Installers.run(workshop, MAVEN + build + "/neoforge-" + build + "-installer.jar", build, Versions.java(version), "libraries/net/neoforged/neoforge/" + build, List.of());
    }
}
