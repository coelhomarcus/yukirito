package yukirito.daemon;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.channels.Channels;
import java.nio.channels.SeekableByteChannel;
import java.nio.file.DirectoryStream;
import java.nio.file.FileAlreadyExistsException;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.NoSuchFileException;
import java.nio.file.NotDirectoryException;
import java.nio.file.Path;
import java.nio.file.SecureDirectoryStream;
import java.nio.file.StandardOpenOption;
import java.nio.file.attribute.BasicFileAttributeView;
import java.nio.file.attribute.BasicFileAttributes;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Set;
import java.util.UUID;

/**
 * The files of one server, and nothing outside of them. A plugin can put any link in there while the daemon looks, so no path is
 * ever given whole to the system: each folder is opened from the one before, without following links. What is new is written
 * in a folder that only the daemon reaches, and goes to its place when it is whole.
 */
final class Folder {

    record Entry(String name, boolean folder, boolean link, long size, long modified) {
    }

    /** Somebody who reads a whole folder, file by file. */
    interface Visitor {
        /** @param content null for a folder */
        void visit(String path, Entry entry, InputStream content) throws IOException;
    }

    private static final int DEEPEST = 64, LONGEST = 255;

    final Path root;
    private final Path temporary;
    private final int user;

    /** @param temporary on the same disk, and only of the daemon */
    Folder(Path root, Path temporary, int user) {
        this.root = root;
        this.temporary = temporary;
        this.user = user;
    }

    void create() throws IOException {
        Files.createDirectories(root);
        Identity.permit(root, "rwx------");
        Identity.own(root, user);
    }

    /** The names on the way to it, none for the folder itself. */
    static List<String> parts(String path) {
        List<String> parts = new ArrayList<>();
        for (String part : path.split("/")) {
            if (part.isEmpty()) continue;
            if (part.equals(".") || part.equals("..") || part.length() > LONGEST || part.indexOf('\\') >= 0 || part.chars().anyMatch(Character::isISOControl)) {
                throw new IllegalArgumentException("Esse nome não vale para um arquivo.");
            }
            parts.add(part);
        }
        if (parts.size() > DEEPEST) throw new IllegalArgumentException("São pastas demais, uma dentro da outra.");
        return parts;
    }

    /** One that has to be something inside of the folder. */
    private static List<String> inside(String path) {
        List<String> parts = parts(path);
        if (parts.isEmpty()) throw new IllegalArgumentException("Falta o nome.");
        return parts;
    }

    private static SecureDirectoryStream<Path> secure(Path folder) throws IOException {
        DirectoryStream<Path> stream = Files.newDirectoryStream(folder);
        if (stream instanceof SecureDirectoryStream<Path> secure) return secure;
        stream.close();
        throw new IOException("este sistema não deixa abrir pastas com segurança");
    }

    private SecureDirectoryStream<Path> open(List<String> parts) throws IOException {
        SecureDirectoryStream<Path> at = secure(root);
        for (String part : parts) {
            try (SecureDirectoryStream<Path> parent = at) {
                if (!attributes(parent, part).isDirectory()) throw new NotDirectoryException(part);
                at = parent.newDirectoryStream(Path.of(part), LinkOption.NOFOLLOW_LINKS);
            }
        }
        return at;
    }

    private SecureDirectoryStream<Path> parent(List<String> parts) throws IOException {
        return open(parts.subList(0, parts.size() - 1));
    }

    private static BasicFileAttributes attributes(SecureDirectoryStream<Path> folder, String name) throws IOException {
        return folder.getFileAttributeView(Path.of(name), BasicFileAttributeView.class, LinkOption.NOFOLLOW_LINKS).readAttributes();
    }

    private static boolean exists(SecureDirectoryStream<Path> folder, String name) throws IOException {
        try {
            attributes(folder, name);
            return true;
        } catch (NoSuchFileException e) {
            return false;
        }
    }

    private static Entry entry(SecureDirectoryStream<Path> folder, String name) throws IOException {
        BasicFileAttributes attributes = attributes(folder, name);
        return new Entry(name, attributes.isDirectory(), attributes.isSymbolicLink(), attributes.isRegularFile() ? attributes.size() : 0, attributes.lastModifiedTime().toMillis());
    }

    /** Null if there is nothing there. */
    Entry find(String path) throws IOException {
        List<String> parts = inside(path);
        try (SecureDirectoryStream<Path> parent = parent(parts)) {
            return entry(parent, parts.getLast());
        } catch (NoSuchFileException | NotDirectoryException e) {
            return null;
        }
    }

    boolean has(String path) throws IOException {
        return find(path) != null;
    }

    /** Folders first, then by name. */
    List<Entry> list(String path) throws IOException {
        List<Entry> entries = new ArrayList<>();
        try (SecureDirectoryStream<Path> folder = open(parts(path))) {
            for (Path each : folder) {
                try {
                    entries.add(entry(folder, each.getFileName().toString()));
                } catch (NoSuchFileException ignored) { //it went away in the meantime
                }
            }
        }
        entries.sort(Comparator.comparing((Entry entry) -> !entry.folder).thenComparing(Entry::name, String.CASE_INSENSITIVE_ORDER));
        return entries;
    }

    /** Whoever asks closes it. Only a common file: reading from anything else could wait forever. */
    SeekableByteChannel read(String path) throws IOException {
        List<String> parts = inside(path);
        try (SecureDirectoryStream<Path> parent = parent(parts)) {
            return read(parent, parts.getLast());
        }
    }

    private static SeekableByteChannel read(SecureDirectoryStream<Path> folder, String name) throws IOException {
        if (!attributes(folder, name).isRegularFile()) throw new IllegalArgumentException("Isso não é um arquivo comum.");
        return folder.newByteChannel(Path.of(name), Set.of(StandardOpenOption.READ, LinkOption.NOFOLLOW_LINKS));
    }

    /** @return null if there is none, or it is larger */
    byte[] read(String path, int most) throws IOException {
        Entry entry = find(path);
        if (entry == null || entry.folder || entry.link || entry.size > most) return null;
        try (InputStream input = Channels.newInputStream(read(path))) {
            byte[] bytes = input.readNBytes(most + 1);
            return bytes.length > most ? null : bytes;
        }
    }

    void write(String path, byte[] content) throws IOException {
        write(path, new ByteArrayInputStream(content));
    }

    /** The folders on the way are created. What was there is replaced. */
    void write(String path, InputStream content) throws IOException {
        Path file = temporary();
        try {
            Files.copy(content, file);
            take(file, path);
        } finally {
            Files.deleteIfExists(file);
        }
    }

    /** A new name in the folder of the daemon. */
    Path temporary() {
        return temporary.resolve(UUID.randomUUID().toString());
    }

    /** Puts a file of the daemon, already whole, in its place. */
    void take(Path file, String path) throws IOException {
        List<String> parts = inside(path);
        List<String> folder = parts.subList(0, parts.size() - 1);
        folders(folder);
        Identity.permit(file, "rw-r-----");
        Identity.own(file, user);
        try (SecureDirectoryStream<Path> source = secure(temporary); SecureDirectoryStream<Path> target = open(folder)) {
            if (exists(target, parts.getLast()) && attributes(target, parts.getLast()).isDirectory()) throw new IllegalArgumentException("Já existe uma pasta com o nome " + parts.getLast() + ".");
            source.move(file.getFileName(), target, Path.of(parts.getLast()));
        }
    }

    /** Everything of a folder of the daemon goes to a folder of the server, over what has the same name. */
    void merge(Path from, String path) throws IOException {
        folders(parts(path));
        String prefix = path.isEmpty() ? "" : path + "/";
        try (DirectoryStream<Path> all = Files.newDirectoryStream(from)) {
            for (Path each : all) {
                String target = prefix + each.getFileName();
                if (Files.isDirectory(each, LinkOption.NOFOLLOW_LINKS)) merge(each, target);
                else { //only what is right in the folder of the daemon is moved
                    Path file = temporary();
                    Files.move(each, file);
                    take(file, target);
                }
            }
        }
    }

    void newFolder(String path) throws IOException {
        if (has(path)) throw new IllegalArgumentException("Já existe algo com esse nome.");
        folders(inside(path));
    }

    private void folders(List<String> parts) throws IOException {
        for (int i = 1; i <= parts.size(); i++) {
            try (SecureDirectoryStream<Path> parent = open(parts.subList(0, i - 1))) {
                String name = parts.get(i - 1);
                if (exists(parent, name)) continue;
                Path fresh = Files.createDirectory(temporary());
                Identity.permit(fresh, "rwxr-x---");
                Identity.own(fresh, user);
                try (SecureDirectoryStream<Path> source = secure(temporary)) {
                    source.move(fresh.getFileName(), parent, Path.of(name));
                }
            }
        }
    }

    /** Also gives another name. Never over something. */
    void move(String from, String to) throws IOException {
        List<String> source = inside(from), target = inside(to);
        if (source.equals(target)) return;
        if (target.size() > source.size() && target.subList(0, source.size()).equals(source)) throw new IllegalArgumentException("Uma pasta não cabe dentro dela mesma.");
        folders(target.subList(0, target.size() - 1));
        try (SecureDirectoryStream<Path> old = parent(source); SecureDirectoryStream<Path> place = parent(target)) {
            if (exists(place, target.getLast())) throw new IllegalArgumentException("Já existe algo com o nome " + target.getLast() + ".");
            old.move(Path.of(source.getLast()), place, Path.of(target.getLast()));
        }
    }

    /** Next to it, with another name. @return the new path */
    String copy(String path) throws IOException {
        List<String> parts = inside(path);
        Entry entry = find(path);
        if (entry == null) throw new NoSuchFileException(path);
        if (entry.link) throw new IllegalArgumentException("Um atalho não se copia.");
        String name = entry.name, folder = String.join("/", parts.subList(0, parts.size() - 1)), prefix = folder.isEmpty() ? "" : folder + "/";
        int dot = entry.folder ? -1 : name.lastIndexOf('.');
        String start = dot > 0 ? name.substring(0, dot) : name, end = dot > 0 ? name.substring(dot) : "", target;
        int count = 1;
        do target = prefix + start + " cópia" + (count == 1 ? "" : " " + count) + end;
        while (has(target) && ++count < 1000);
        String place = target;
        if (entry.folder) folders(parts(place));
        walk(path, (inside, each, content) -> {
            String to = inside.isEmpty() ? place : place + "/" + inside;
            if (each.folder) folders(parts(to));
            else write(to, content);
        });
        return place;
    }

    void delete(String path) throws IOException {
        List<String> parts = inside(path);
        try (SecureDirectoryStream<Path> parent = parent(parts)) {
            delete(parent, parts.getLast());
        }
    }

    /** Everything inside, for the folder to begin again. */
    void clear() throws IOException {
        for (Entry entry : list("")) delete(entry.name);
    }

    private static void delete(SecureDirectoryStream<Path> parent, String name) throws IOException {
        if (!attributes(parent, name).isDirectory()) {
            parent.deleteFile(Path.of(name));
            return;
        }
        List<String> names = new ArrayList<>();
        try (SecureDirectoryStream<Path> folder = parent.newDirectoryStream(Path.of(name), LinkOption.NOFOLLOW_LINKS)) {
            for (Path each : folder) names.add(each.getFileName().toString());
        }
        for (String each : names) {
            try (SecureDirectoryStream<Path> folder = parent.newDirectoryStream(Path.of(name), LinkOption.NOFOLLOW_LINKS)) {
                delete(folder, each);
            } catch (NoSuchFileException ignored) {
            }
        }
        parent.deleteDirectory(Path.of(name));
    }

    /** All of a file or folder, without links and anything that is not a common file. The paths are from it, so a file alone has none. */
    void walk(String path, Visitor visitor) throws IOException {
        List<String> parts = parts(path);
        if (parts.isEmpty()) {
            try (SecureDirectoryStream<Path> folder = secure(root)) {
                walk(folder, "", visitor);
            }
            return;
        }
        try (SecureDirectoryStream<Path> parent = parent(parts)) {
            Entry entry = entry(parent, parts.getLast());
            if (entry.folder) {
                try (SecureDirectoryStream<Path> folder = parent.newDirectoryStream(Path.of(entry.name), LinkOption.NOFOLLOW_LINKS)) {
                    walk(folder, "", visitor);
                }
            } else {
                visit(parent, "", entry, visitor);
            }
        }
    }

    private static void walk(SecureDirectoryStream<Path> folder, String prefix, Visitor visitor) throws IOException {
        for (Path each : folder) {
            String name = each.getFileName().toString(), path = prefix + name;
            try {
                Entry entry = entry(folder, name);
                if (entry.folder) {
                    visitor.visit(path, entry, null);
                    try (SecureDirectoryStream<Path> inside = folder.newDirectoryStream(Path.of(name), LinkOption.NOFOLLOW_LINKS)) {
                        walk(inside, path + "/", visitor);
                    }
                } else {
                    visit(folder, path, entry, visitor);
                }
            } catch (NoSuchFileException ignored) {
            }
        }
    }

    private static void visit(SecureDirectoryStream<Path> folder, String path, Entry entry, Visitor visitor) throws IOException {
        if (entry.link || !attributes(folder, entry.name).isRegularFile()) return;
        try (InputStream content = Channels.newInputStream(read(folder, entry.name))) {
            visitor.visit(path, entry, content);
        }
    }

    /** Copies a file out, or a part of it. */
    void send(String path, OutputStream output) throws IOException {
        try (InputStream input = Channels.newInputStream(read(path))) {
            input.transferTo(output);
        }
    }

    /** Erases a folder of the daemon. */
    static void erase(Path folder) throws IOException {
        if (!Files.exists(folder, LinkOption.NOFOLLOW_LINKS)) return;
        try (SecureDirectoryStream<Path> parent = secure(folder.toAbsolutePath().getParent())) {
            delete(parent, folder.getFileName().toString());
        } catch (FileAlreadyExistsException ignored) {
        }
    }
}
