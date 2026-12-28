package yukirito.daemon;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;

import java.io.IOException;
import java.util.List;
import java.util.TreeSet;

final class Forge implements Software {

    private static final String FILES = "https://files.minecraftforge.net/net/minecraftforge/forge/", MAVEN = "https://maven.minecraftforge.net/net/minecraftforge/forge/";
    private static final String OLDEST = "1.7.10";

    private final Downloads downloads;

    Forge(Downloads downloads) {
        this.downloads = downloads;
    }

    @Override
    public String name() {
        return "Forge";
    }

    @Override
    public String about() {
        return "Com mods, os de sempre.";
    }

    private JsonObject promoted() throws IOException {
        return downloads.json(FILES + "promotions_slim.json").getAsJsonObject().getAsJsonObject("promos");
    }

    @Override
    public Catalog catalog() throws IOException {
        TreeSet<String> versions = new TreeSet<>(Versions.ORDER.reversed());
        JsonObject promoted = promoted();
        for (String key : promoted.keySet()) {
            String version = key.substring(0, key.lastIndexOf('-'));
            if (Versions.isRelease(version) && Versions.ORDER.compare(version, OLDEST) >= 0) versions.add(version);
        }
        return new Catalog(List.copyOf(versions), versions.stream().filter(version -> promoted.has(version + "-recommended")).findFirst().orElse(versions.isEmpty() ? null : versions.first()));
    }

    @Override
    public Installed install(String version, Workshop workshop) throws IOException {
        JsonObject promoted = promoted();
        String build = promoted.has(version + "-recommended") ? promoted.get(version + "-recommended").getAsString() : promoted.has(version + "-latest") ? promoted.get(version + "-latest").getAsString() : null;
        JsonObject known = downloads.json(FILES + "maven-metadata.json").getAsJsonObject();
        if (build == null || !known.has(version)) throw Software.missing(name(), version);
        String full = null, start = version + "-" + build;
        for (JsonElement each : known.getAsJsonArray(version)) if (each.getAsString().equals(start) || each.getAsString().startsWith(start + "-")) full = each.getAsString();
        if (full == null) throw Software.missing(name(), version);
        workshop.say("Forge " + build + " para o Minecraft " + version + ".");
        return Installers.run(workshop, MAVEN + full + "/forge-" + full + "-installer.jar", build, Versions.java(version), "libraries/net/minecraftforge/forge/" + full,
                List.of("forge-" + full + "-shim.jar", "forge-" + full + ".jar", "forge-" + full + "-universal.jar"));
    }
}
