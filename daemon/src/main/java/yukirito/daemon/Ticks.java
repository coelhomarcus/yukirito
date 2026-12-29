package yukirito.daemon;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.jar.Attributes;
import java.util.jar.JarEntry;
import java.util.jar.JarOutputStream;
import java.util.jar.Manifest;

/** How long the ticks of a server take, as the Reader inside of it prints: 20 in each second when none is late. */
final class Ticks {

    /** What each line of the Reader begins with. The same as there, which can't be used here: it is compiled apart. */
    static final String MARK = "[yukirito:ticks] ";
    private static final String READER = "yukirito.ticks.Reader", FILE = "ticks.jar";
    private static final int PAUSE = 5_000;
    /** The first version of the game that publishes them. */
    private static final String FIRST = "1.16";

    private Ticks() {
    }

    /** The .jar that goes with the servers: only the Reader, so that nothing of the daemon gets in their way. They read it, and can't change it. */
    static void prepare(Path folder) throws IOException {
        Path file = folder.resolve(FILE), fresh = folder.resolve(FILE + ".novo");
        Manifest manifest = new Manifest();
        manifest.getMainAttributes().put(Attributes.Name.MANIFEST_VERSION, "1.0");
        manifest.getMainAttributes().putValue("Premain-Class", READER);
        String path = READER.replace('.', '/') + ".class";
        try (InputStream reader = Ticks.class.getResourceAsStream("/" + path)) {
            if (reader == null) throw new IOException("falta o leitor dos ticks");
            try (JarOutputStream jar = new JarOutputStream(Files.newOutputStream(fresh), manifest)) {
                jar.putNextEntry(new JarEntry(path));
                reader.transferTo(jar);
                jar.closeEntry();
            }
        }
        Identity.permit(fresh, "rw-r--r--");
        Files.move(fresh, file, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
    }

    /** If the game says how long they take. In a jar of one's own nobody knows until it does. */
    static boolean isTold(Software software, String version) {
        return !software.isProxy() && (!Versions.isRelease(version) || Versions.ORDER.compare(version, FIRST) >= 0);
    }

    /** The option of Java that puts the Reader in a server, null without its file: Java wouldn't even start. */
    static String option(Path folder) {
        Path file = folder.resolve(FILE);
        return Files.isReadable(file) ? "-javaagent:" + file + "=" + PAUSE : null;
    }

    /** If it is that option, which nobody chose. */
    static boolean isOption(String argument) {
        return argument.startsWith("-javaagent:") && argument.endsWith("/" + FILE + "=" + PAUSE);
    }

    /** In milliseconds, by what comes after the mark. 0 if it makes no sense. */
    static double read(String text) {
        try {
            double took = Double.parseDouble(text.strip());
            return took > 0 && took < 1e6 ? took : 0;
        } catch (NumberFormatException e) {
            return 0;
        }
    }

    /** How many fit in a second, which are never more than 20. */
    static double perSecond(double took) {
        return Math.min(20, 1000 / took);
    }
}
