package yukirito.daemon;

import com.google.gson.JsonObject;

import java.io.IOException;
import java.util.ArrayList;
import java.util.List;

final class Purpur implements Software {

    private static final String API = "https://api.purpurmc.org/v2/purpur";

    private final Downloads downloads;

    Purpur(Downloads downloads) {
        this.downloads = downloads;
    }

    @Override
    public String name() {
        return "Purpur";
    }

    @Override
    public String about() {
        return "O Paper com mais coisas para configurar.";
    }

    @Override
    public Catalog catalog() throws IOException {
        JsonObject answer = downloads.json(API).getAsJsonObject();
        List<String> versions = new ArrayList<>();
        answer.getAsJsonArray("versions").forEach(version -> versions.add(version.getAsString()));
        versions.removeIf(version -> !Versions.isRelease(version));
        versions.sort(Versions.ORDER.reversed());
        return new Catalog(versions, answer.getAsJsonObject("metadata").get("current").getAsString());
    }

    @Override
    public Installed install(String version, Workshop workshop) throws IOException {
        if (!catalog().versions().contains(version)) throw Software.missing(name(), version);
        JsonObject build = downloads.json(API + "/" + version + "/latest").getAsJsonObject();
        String number = build.get("build").getAsString();
        if (!build.get("result").getAsString().equals("SUCCESS")) throw new IOException("o build mais novo do Purpur " + version + " falhou");
        workshop.say("Purpur " + version + ", build " + number + ".");
        Software.fetch(workshop, new Downloads.File(API + "/" + version + "/" + number + "/download", "MD5", build.get("md5").getAsString(), 0), JAR);
        return new Installed(number, Versions.java(version), LAUNCH);
    }
}
