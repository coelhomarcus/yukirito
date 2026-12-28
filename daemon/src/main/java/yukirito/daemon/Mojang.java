package yukirito.daemon;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;

/** Minecraft as it comes. */
final class Mojang implements Software {

    private static final String MANIFEST = "https://piston-meta.mojang.com/mc/game/version_manifest_v2.json";
    /** Before it there was no server to download. */
    private static final String OLDEST = "1.2.5";
    static final String LOGGING = "log4j2-seguro.xml";

    private final Downloads downloads;

    Mojang(Downloads downloads) {
        this.downloads = downloads;
    }

    @Override
    public String name() {
        return "Vanilla";
    }

    @Override
    public String about() {
        return "O Minecraft puro, da Mojang.";
    }

    @Override
    public Catalog catalog() throws IOException {
        JsonObject manifest = downloads.json(MANIFEST).getAsJsonObject();
        List<String> versions = new ArrayList<>();
        for (JsonElement element : manifest.getAsJsonArray("versions")) {
            JsonObject version = element.getAsJsonObject();
            String id = version.get("id").getAsString();
            if (version.get("type").getAsString().equals("release") && Versions.ORDER.compare(id, OLDEST) >= 0) versions.add(id);
        }
        return new Catalog(versions, manifest.getAsJsonObject("latest").get("release").getAsString());
    }

    private JsonObject version(String id) throws IOException {
        for (JsonElement element : downloads.json(MANIFEST).getAsJsonObject().getAsJsonArray("versions")) {
            if (element.getAsJsonObject().get("id").getAsString().equals(id)) return downloads.json(element.getAsJsonObject().get("url").getAsString()).getAsJsonObject();
        }
        throw Software.missing(name(), id);
    }

    /** The Java that Mojang says a version needs. */
    int java(String id) throws IOException {
        JsonObject version = version(id);
        return version.has("javaVersion") ? version.getAsJsonObject("javaVersion").get("majorVersion").getAsInt() : Versions.java(id);
    }

    @Override
    public Installed install(String version, Workshop workshop) throws IOException {
        JsonObject server = version(version).getAsJsonObject("downloads").getAsJsonObject("server");
        if (server == null) throw Software.missing(name(), version);
        Software.fetch(workshop, new Downloads.File(server.get("url").getAsString(), "SHA-1", server.get("sha1").getAsString(), server.get("size").getAsLong()), JAR);
        return new Installed("", java(version), secured(version, workshop.folder()));
    }

    /**
     * From 1.7 to 1.16.5 a message in the chat could make the server run something from outside, through its log (Log4Shell). Those
     * servers were never replaced, and are safe only with another configuration of the log.
     */
    static List<String> secured(String version, Folder folder) throws IOException {
        if (Versions.ORDER.compare(version, "1.7") < 0 || Versions.ORDER.compare(version, "1.17") >= 0) return LAUNCH;
        boolean first = Versions.ORDER.compare(version, "1.12") < 0; //the log of those does not know nolookups
        String filter = "<filters><RegexFilter regex=\"(?s).*\\$\\{[^}]*\\}.*\" onMatch=\"DENY\" onMismatch=\"NEUTRAL\"/></filters>", message = first ? "%msg" : "%msg{nolookups}";
        folder.write(LOGGING, ("""
                <?xml version="1.0" encoding="UTF-8"?>
                <Configuration status="WARN">
                    <Appenders>
                        <Console name="SysOut" target="SYSTEM_OUT">
                            <PatternLayout pattern="[%d{HH:mm:ss}] [%t/%level]: MESSAGE%n"/>
                        </Console>
                        <RollingRandomAccessFile name="File" fileName="logs/latest.log" filePattern="logs/%d{yyyy-MM-dd}-%i.log.gz">
                            <PatternLayout pattern="[%d{HH:mm:ss}] [%t/%level]: MESSAGE%n"/>
                            <Policies>
                                <TimeBasedTriggeringPolicy/>
                                <OnStartupTriggeringPolicy/>
                            </Policies>
                        </RollingRandomAccessFile>
                    </Appenders>
                    <Loggers>
                        <Root level="info">
                            FILTER
                            <AppenderRef ref="SysOut"/>
                            <AppenderRef ref="File"/>
                        </Root>
                    </Loggers>
                </Configuration>
                """).replace("MESSAGE", message).replace("FILTER", filter).getBytes(StandardCharsets.UTF_8));
        return List.of("-Dlog4j.configurationFile=" + LOGGING, "-jar", JAR, "nogui");
    }
}
