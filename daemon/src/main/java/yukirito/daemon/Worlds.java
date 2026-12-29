package yukirito.daemon;

import java.io.IOException;
import java.io.StringReader;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;

/** Where the worlds of a server are in its folder. */
final class Worlds {

    private static final int LARGEST = 1 << 20;

    private Worlds() {
    }

    /** The path of the one who plays enters in, as server.properties says. It may not exist yet. */
    static String main(Folder folder) throws IOException {
        byte[] file = folder.read(Options.FILE, LARGEST);
        java.util.Properties all = new java.util.Properties();
        if (file != null) {
            try {
                all.load(new StringReader(new String(file, StandardCharsets.UTF_8)));
            } catch (IllegalArgumentException ignored) { //somebody wrote it by hand
            }
        }
        String name = all.getProperty("level-name", "world").strip();
        List<String> parts;
        try {
            parts = Folder.parts(name);
        } catch (IllegalArgumentException e) {
            parts = List.of();
        }
        if (parts.isEmpty()) throw new IllegalArgumentException("O nome do mundo no server.properties não vale: " + name);
        return String.join("/", parts);
    }

    /** The folders of the root with a world, that one first: the Nether and the End may have their own, as those that plugins make. */
    static List<String> folders(Folder folder) throws IOException {
        List<String> found = new ArrayList<>();
        String main = main(folder), first = main.split("/")[0];
        List<Folder.Entry> all = folder.list("").stream().filter(one -> one.folder() && !one.link()).toList();
        if (folder.has(main) && all.stream().anyMatch(one -> one.name().equals(first))) found.add(first);
        for (Folder.Entry one : all) {
            if (!found.contains(one.name()) && (folder.has(one.name() + "/level.dat") || one.name().equals(first + "_nether") || one.name().equals(first + "_the_end"))) found.add(one.name());
        }
        return found;
    }
}
