package yukirito.daemon;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** A program a server can run, and where it comes from. */
interface Software {

    /** @param recommended the one to choose, null if there is none */
    record Catalog(List<String> versions, String recommended) {
    }

    /** What is needed to install one. */
    interface Workshop {
        Folder folder();

        Downloads downloads();

        /** The file of a modpack that somebody sent. */
        Path sent(Definition.Pack pack);

        /** On the console of the server. */
        void say(String text);

        /** How much of the program already came, in bytes. @param total 0 if it is not known */
        void downloading(long done, long total);

        /** Runs a .jar of the folder, as the server would, and waits for it. */
        void run(int java, String jar, String... arguments) throws IOException;
    }

    /** @param needs the Java it asks for, 0 if nobody knows @param launch what comes after the options of Java */
    record Installed(String build, int needs, List<String> launch) {
    }

    /** The name of the file, for those that are a single one. */
    String JAR = "server.jar";
    List<String> LAUNCH = List.of("-jar", JAR, "nogui");

    String name();

    /** What people read about it. */
    String about();

    Catalog catalog() throws IOException;

    /** Never takes another version in the place of one that is missing. */
    Installed install(String version, Workshop workshop) throws IOException;

    /** With the build a modpack was made with, and no other. */
    default Installed install(String version, String build, Workshop workshop) throws IOException {
        throw new IllegalArgumentException("O " + name() + " não usa modpacks.");
    }

    /** What is typed for it to end. */
    default String stop() {
        return "stop";
    }

    /** It joins servers, and is not one: it has no world, and no EULA to accept. */
    default boolean isProxy() {
        return false;
    }

    static Map<String, Software> all(Downloads downloads) {
        Mojang mojang = new Mojang(downloads);
        Map<String, Software> all = new LinkedHashMap<>();
        all.put("paper", new Paper(downloads, "paper", "Paper", "Com plugins, e o mais usado."));
        all.put("purpur", new Purpur(downloads));
        all.put("vanilla", mojang);
        all.put("fabric", new Fabric(downloads, mojang));
        all.put("forge", new Forge(downloads));
        all.put("neoforge", new NeoForge(downloads));
        all.put("velocity", new Paper(downloads, "velocity", "Velocity", "Um proxy, que junta vários servidores num endereço só."));
        all.put("custom", new Custom());
        return all;
    }

    /** Downloads the program of a server that is a single file. */
    static void fetch(Workshop workshop, Downloads.File file, String name) throws IOException {
        Path temporary = workshop.folder().temporary();
        try {
            workshop.downloads().fetch(file, temporary, workshop::say, workshop::downloading);
            workshop.folder().take(temporary, name);
        } finally {
            Files.deleteIfExists(temporary);
        }
    }

    static IllegalArgumentException missing(String name, String version) {
        return new IllegalArgumentException("O " + name + " não tem a versão " + version + ".");
    }
}
