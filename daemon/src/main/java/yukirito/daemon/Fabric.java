package yukirito.daemon;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;

import java.io.IOException;
import java.util.ArrayList;
import java.util.List;

final class Fabric implements Software {

    private static final String API = "https://meta.fabricmc.net/v2/versions/";

    private final Downloads downloads;
    private final Mojang mojang;

    Fabric(Downloads downloads, Mojang mojang) {
        this.downloads = downloads;
        this.mojang = mojang;
    }

    @Override
    public String name() {
        return "Fabric";
    }

    @Override
    public String about() {
        return "Com mods, leve e rápido de atualizar.";
    }

    @Override
    public Catalog catalog() throws IOException {
        List<String> versions = new ArrayList<>();
        for (JsonElement element : downloads.json(API + "game").getAsJsonArray()) {
            JsonObject version = element.getAsJsonObject();
            if (version.get("stable").getAsBoolean() && Versions.isRelease(version.get("version").getAsString())) versions.add(version.get("version").getAsString());
        }
        return new Catalog(versions, versions.isEmpty() ? null : versions.getFirst());
    }

    private String stable(String what) throws IOException {
        for (JsonElement element : downloads.json(API + what).getAsJsonArray()) {
            if (element.getAsJsonObject().get("stable").getAsBoolean()) return element.getAsJsonObject().get("version").getAsString();
        }
        throw new IOException("o Fabric não tem um " + what + " estável");
    }

    @Override
    public Installed install(String version, Workshop workshop) throws IOException {
        return install(version, stable("loader"), workshop);
    }

    @Override
    public Installed install(String version, String loader, Workshop workshop) throws IOException {
        if (!catalog().versions().contains(version)) throw Software.missing(name(), version);
        if (downloads.json(API + "loader").getAsJsonArray().asList().stream().noneMatch(one -> one.getAsJsonObject().get("version").getAsString().equals(loader))) throw Software.missing("Fabric Loader", loader);
        String installer = stable("installer");
        workshop.say("Fabric " + loader + " para o Minecraft " + version + ". O Minecraft ele baixa ao ligar pela primeira vez.");
        Software.fetch(workshop, new Downloads.File(API + "loader/" + version + "/" + loader + "/" + installer + "/server/jar", null, null, 0), JAR);
        return new Installed(loader, mojang.java(version), Mojang.secured(version, workshop.folder()));
    }
}
