package yukirito.daemon;

import java.io.IOException;
import java.io.InputStream;
import java.nio.channels.Channels;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;

/** The few lines of the files of a server that are chosen in the panel: where it listens, and the EULA. All the rest is of whoever edits them. */
final class Properties {

    private static final int LARGEST = 1 << 20;
    private static final String VELOCITY = "velocity.toml", SECRET = "forwarding.secret";
    private static final Pattern BIND = Pattern.compile("(?m)^\\s*bind\\s*=.*$");

    /** A line of the list of servers of a Velocity, which leads to one on this same machine. */
    private static final Pattern BEHIND = Pattern.compile("[^#=]+=\\s*[\"'](?:127\\.0\\.0\\.1|localhost|\\[::1]):(\\d{1,5})[\"'].*");

    private Properties() {
    }

    /** The ports of this machine that a Velocity leads to, as its file says. */
    static Set<Integer> behind(Folder folder) {
        Set<Integer> ports = new HashSet<>();
        try {
            byte[] velocity = folder.read(VELOCITY, LARGEST);
            if (velocity == null) return ports;
            boolean listed = false;
            for (String line : new String(velocity, StandardCharsets.UTF_8).lines().map(String::strip).toList()) {
                if (line.startsWith("[")) listed = line.startsWith("[servers]");
                Matcher one = BEHIND.matcher(line);
                if (listed && one.matches()) ports.add(Integer.parseInt(one.group(1)));
            }
        } catch (IOException | IllegalArgumentException e) {
            return Set.of(); //what it is can be changed by anybody who edits it
        }
        return ports;
    }

    /** @param internal only this machine reaches it @param query where it says who is on, which is never open to the outside */
    static void listen(Folder folder, boolean proxy, int port, boolean internal, int query) throws IOException {
        byte[] velocity = folder.read(VELOCITY, LARGEST);
        if (velocity != null) {
            String text = new String(velocity, StandardCharsets.UTF_8), bind = "bind = \"" + (internal ? "127.0.0.1" : "0.0.0.0") + ":" + port + "\"";
            String next = BIND.matcher(text).find() ? BIND.matcher(text).replaceFirst(bind) : bind + "\n" + text;
            if (!next.equals(text)) folder.write(VELOCITY, next.getBytes(StandardCharsets.UTF_8));
        }
        if (proxy) return;
        byte[] now = folder.read("server.properties", LARGEST);
        String text = now == null ? "" : new String(now, StandardCharsets.UTF_8);
        Map<String, String> wanted = new LinkedHashMap<>();
        wanted.put("server-port", String.valueOf(port));
        wanted.put("server-ip", internal ? "127.0.0.1" : "");
        wanted.put("query.port", String.valueOf(query));
        wanted.put("enable-query", "true"); //how the daemon knows who is on
        wanted.put("enable-jmx-monitoring", "true"); //and how long the ticks take, which only who is inside of it reads
        String next = with(text, wanted);
        if (!next.equals(text)) folder.write("server.properties", next.getBytes(StandardCharsets.UTF_8));
    }

    /** The other lines stay as they are, comments included. */
    static String with(String text, Map<String, String> values) {
        Map<String, String> missing = new LinkedHashMap<>(values);
        List<String> lines = new ArrayList<>();
        if (!text.isEmpty()) {
            for (String line : text.replace("\r\n", "\n").replaceFirst("\n$", "").split("\n", -1)) {
                String key = line.split("[=:]", 2)[0].strip();
                if (values.containsKey(key)) {
                    String value = missing.remove(key);
                    if (value != null) lines.add(key + "=" + value); //twice, only the first stays
                } else {
                    lines.add(line);
                }
            }
        }
        missing.forEach((key, value) -> lines.add(key + "=" + value));
        return String.join("\n", lines) + "\n";
    }

    static void acceptEula(Folder folder) throws IOException {
        folder.write("eula.txt", "eula=true\n".getBytes(StandardCharsets.UTF_8));
    }

    /** Its first file, taken from the program itself, so that where it listens is right from the first start. */
    static void prepareVelocity(Folder folder) throws IOException {
        if (folder.has(VELOCITY)) return;
        Path copy = folder.temporary();
        try {
            try (InputStream jar = Channels.newInputStream(folder.read(Software.JAR))) {
                Files.copy(jar, copy, StandardCopyOption.REPLACE_EXISTING);
            }
            try (ZipFile zip = new ZipFile(copy.toFile())) {
                ZipEntry file = zip.getEntry("default-velocity.toml");
                if (file == null) file = zip.getEntry(VELOCITY);
                if (file == null) return;
                folder.write(VELOCITY, zip.getInputStream(file).readNBytes(LARGEST));
            }
        } finally {
            Files.deleteIfExists(copy);
        }
        if (folder.has(SECRET)) return;
        String letters = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
        folder.write(SECRET, new SecureRandom().ints(24, 0, letters.length()).collect(StringBuilder::new, (text, at) -> text.append(letters.charAt(at)), StringBuilder::append).toString().getBytes(StandardCharsets.UTF_8));
    }
}
