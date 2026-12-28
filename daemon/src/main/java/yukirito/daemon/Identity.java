package yukirito.daemon;

import java.io.IOException;
import java.nio.file.FileVisitResult;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.nio.file.SimpleFileVisitor;
import java.nio.file.attribute.BasicFileAttributes;
import java.nio.file.attribute.PosixFilePermissions;
import java.util.ArrayList;
import java.util.List;

/**
 * Each server as its own user of the system, so that a plugin reaches neither the files of the others nor what the daemon knows.
 * It takes Linux and the daemon as root, as in its container. Anywhere else, as on a Mac, all of them run as whoever started the daemon.
 */
final class Identity {

    static final boolean ACTIVE = Files.isDirectory(Path.of("/proc/self")) && "root".equals(System.getProperty("user.name")) && Files.isExecutable(Path.of("/usr/bin/setpriv"));
    /** The first one. None of them has a name. */
    static final int FIRST = 20_000;

    private Identity() {
    }

    /** The command as that user, who can never become another. */
    static List<String> as(int user, List<String> command) {
        if (!ACTIVE) return command;
        List<String> all = new ArrayList<>(List.of("/usr/bin/setpriv", "--reuid=" + user, "--regid=" + user, "--clear-groups", "--no-new-privs", "--inh-caps=-all", "--bounding-set=-all", "--"));
        all.addAll(command);
        return all;
    }

    /** With the memory over, the system ends this before the daemon. */
    static void expendable(long pid) {
        if (!Files.isDirectory(Path.of("/proc/self"))) return;
        try {
            Files.writeString(Path.of("/proc/" + pid + "/oom_score_adj"), "500");
        } catch (IOException ignored) {
        }
    }

    /** A file or a whole folder becomes of that user. Links are never followed. */
    static void own(Path path, int user) throws IOException {
        if (!ACTIVE) return;
        Files.walkFileTree(path, new SimpleFileVisitor<>() {
            @Override
            public FileVisitResult preVisitDirectory(Path dir, BasicFileAttributes attributes) throws IOException {
                return give(dir);
            }

            @Override
            public FileVisitResult visitFile(Path file, BasicFileAttributes attributes) throws IOException {
                return give(file);
            }

            private FileVisitResult give(Path one) throws IOException {
                Files.setAttribute(one, "unix:uid", user, LinkOption.NOFOLLOW_LINKS);
                Files.setAttribute(one, "unix:gid", user, LinkOption.NOFOLLOW_LINKS);
                return FileVisitResult.CONTINUE;
            }
        });
    }

    /** @param mode as rwx------ */
    static void permit(Path path, String mode) throws IOException {
        if (path.getFileSystem().supportedFileAttributeViews().contains("posix")) Files.setPosixFilePermissions(path, PosixFilePermissions.fromString(mode));
    }
}
