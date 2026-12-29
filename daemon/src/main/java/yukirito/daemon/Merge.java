package yukirito.daemon;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.channels.Channels;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Predicate;
import java.util.stream.Collectors;
import java.util.stream.Stream;

/**
 * Files that come from somebody else, in another version, over a server where people also change things. What is still as the version before
 * brought it becomes what the new one brings, and what was changed here stays. The worlds are never touched, except their datapacks.
 *
 * @param put what goes to the server
 * @param both what changed here and in the new version: it only goes if whoever takes care of the server wants it
 * @param gone what the new version no longer has
 */
record Merge(List<String> put, List<String> both, List<String> gone) {

    private static final int LARGEST_OPTIONS = 1 << 20;
    /** What Properties writes at each start. */
    private static final Set<String> OF_THE_PANEL = Set.of("server-port", "server-ip", "query.port", "enable-query", "enable-jmx-monitoring");

    /** @param tree the new version, in a folder of the daemon @param before what the version before brought @param always what goes even if it was changed here */
    static Merge of(Folder folder, Path tree, Placed before, Predicate<String> always) throws IOException {
        Set<String> worlds = new HashSet<>();
        for (Folder.Entry one : folder.list("")) if (one.folder() && folder.has(one.name() + "/level.dat")) worlds.add(one.name());
        List<String> put = new ArrayList<>(), both = new ArrayList<>(), gone = new ArrayList<>(), fresh = files(tree);
        for (String path : fresh) {
            if (isWorld(worlds, path)) continue;
            String old = before.given().get(path), now = sum(folder, path), next = sum(at(tree, path));
            if (next.equals(now) || next.equals(old) && before.isOurs(path, now)) continue;
            if (always.test(path) || before.isOurs(path, now) || old == null && now == null) put.add(path);
            else if (!next.equals(old)) both.add(path); //changed here, taken out, or never of who brings it
        }
        Set<String> stays = new HashSet<>(fresh);
        for (String path : before.given().keySet()) {
            if (!stays.contains(path) && !isWorld(worlds, path) && before.isOurs(path, sum(folder, path))) gone.add(path);
        }
        return new Merge(put, both, gone);
    }

    boolean isEmpty() {
        return put.isEmpty() && both.isEmpty() && gone.isEmpty();
    }

    /** @param chosen which of those that changed in both go too */
    void apply(Folder folder, Path tree, Set<String> chosen) throws IOException {
        for (String path : Stream.concat(put.stream(), both.stream().filter(chosen::contains)).toList()) {
            Path file = folder.temporary();
            Files.move(at(tree, path), file);
            folder.take(file, path);
        }
        for (String path : gone) if (folder.has(path)) folder.delete(path);
    }

    /** The datapacks of a world are of who brings them, and the rest is of who plays there. */
    private static boolean isWorld(Set<String> worlds, String path) {
        int end = path.indexOf('/');
        return end > 0 && worlds.contains(path.substring(0, end)) && !path.startsWith("datapacks/", end + 1);
    }

    static Path at(Path folder, String path) {
        Path file = folder;
        for (String part : Folder.parts(path)) file = file.resolve(part);
        return file;
    }

    /** The paths of all that is in a folder of the daemon. */
    static List<String> files(Path folder) throws IOException {
        try (Stream<Path> all = Files.walk(folder)) {
            return all.filter(one -> Files.isRegularFile(one, LinkOption.NOFOLLOW_LINKS)).map(one -> folder.relativize(one).toString()).sorted().toList();
        }
    }

    /** Null if there is no such file. */
    static String sum(Folder folder, String path) throws IOException {
        Folder.Entry entry = folder.find(path);
        if (entry == null || entry.folder() || entry.link()) return null;
        try (InputStream input = Channels.newInputStream(folder.read(path))) {
            return sum(path, input);
        }
    }

    static String sum(Path file) throws IOException {
        try (InputStream input = Files.newInputStream(file)) {
            return sum(file.toString(), input);
        }
    }

    /** Of server.properties only what it says counts: the game changes the order of the lines and writes the date in it, and where it listens is of the panel. */
    private static String sum(String path, InputStream input) throws IOException {
        if (!path.equals("server.properties") && !path.endsWith("/server.properties")) return sum(input);
        byte[] bytes = input.readNBytes(LARGEST_OPTIONS);
        String text = new String(bytes, StandardCharsets.UTF_8).lines().map(String::strip).filter(line -> !line.isEmpty() && !line.startsWith("#") && !OF_THE_PANEL.contains(line.split("[=:]", 2)[0].strip())).sorted().collect(Collectors.joining("\n"));
        return sum(new ByteArrayInputStream(text.getBytes(StandardCharsets.UTF_8)));
    }

    private static String sum(InputStream input) throws IOException {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-512");
            byte[] buffer = new byte[1 << 16];
            for (int count; (count = input.read(buffer)) > 0; ) digest.update(buffer, 0, count);
            return HexFormat.of().formatHex(digest.digest());
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
