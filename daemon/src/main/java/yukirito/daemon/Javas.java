package yukirito.daemon;

import java.io.IOException;
import java.nio.file.DirectoryStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;
import java.util.NavigableMap;
import java.util.TreeMap;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** The Javas of this machine, by their number. */
final class Javas {

    private static final Pattern VERSION = Pattern.compile("(?m)^JAVA_VERSION=\"(?:1\\.)?(\\d+)[^\"]*\"");

    private final NavigableMap<Integer, Path> found = new TreeMap<>();

    Javas(NavigableMap<Integer, Path> found) {
        this.found.putAll(found);
    }

    static Javas ofMachine() {
        NavigableMap<Integer, Path> found = new TreeMap<>();
        look(Path.of(System.getProperty("java.home")), found);
        for (String folder : new String[]{"/opt/java", "/usr/lib/jvm", "/opt/homebrew/opt", "/usr/local/opt", "/Library/Java/JavaVirtualMachines"}) {
            if (!Files.isDirectory(Path.of(folder))) continue;
            try (DirectoryStream<Path> all = Files.newDirectoryStream(Path.of(folder))) {
                for (Path each : all) if (each.toString().matches(".*(java|jdk|jre|\\d).*")) look(each, found);
            } catch (IOException ignored) {
            }
        }
        return new Javas(found);
    }

    private static void look(Path folder, Map<Integer, Path> found) {
        for (String inside : new String[]{"", "Contents/Home", "libexec/openjdk.jdk/Contents/Home"}) {
            Path home = folder.resolve(inside), program = home.resolve("bin/java");
            if (!Files.isExecutable(program) || !Files.isReadable(home.resolve("release"))) continue;
            try {
                Matcher version = VERSION.matcher(Files.readString(home.resolve("release")));
                if (version.find()) found.putIfAbsent(Integer.parseInt(version.group(1)), program);
            } catch (IOException ignored) {
            }
        }
    }

    Iterable<Integer> all() {
        return found.keySet();
    }

    boolean has(int number) {
        return found.containsKey(number);
    }

    /** The smallest one that is enough. @param needs 0 when nobody knows */
    int pick(int needs) {
        Integer enough = found.ceilingKey(needs == 0 ? 17 : needs);
        if (enough == null && needs == 0) enough = found.lastKey();
        if (enough == null) throw new IllegalArgumentException("Esta versão precisa do Java " + needs + ", que não está nesta máquina.");
        return enough;
    }

    /** The one closest to what the program said that it takes, null if there is none here. @param least and @param most 0 for what wasn't said */
    Integer between(int least, int most) {
        Integer one = least > 0 ? found.ceilingKey(least) : most > 0 ? found.floorKey(most) : null;
        return one == null || most > 0 && one > most ? null : one;
    }

    Path program(int number) {
        Path program = found.get(number);
        if (program == null) throw new IllegalArgumentException("O Java " + number + " não está nesta máquina. Escolha outro em Configurações, Programa.");
        return program;
    }
}
