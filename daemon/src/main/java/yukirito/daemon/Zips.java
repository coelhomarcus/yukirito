package yukirito.daemon;

import java.io.FilterInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.function.LongConsumer;
import java.util.zip.Deflater;
import java.util.zip.ZipEntry;
import java.util.zip.ZipException;
import java.util.zip.ZipFile;
import java.util.zip.ZipInputStream;
import java.util.zip.ZipOutputStream;

/** Puts files in a .zip and takes them out. One from outside may lie about everything, so what comes out is counted while it does. */
final class Zips {

    /** @param ratio how many times larger than the file what comes out may be, once it is large */
    record Limits(long bytes, int files, int ratio) {
        /** Leaves some of the disk for the servers. */
        static Limits of(Path disk) throws IOException {
            return new Limits(Math.max(0, Files.getFileStore(disk).getUsableSpace() - (1L << 30)), MOST_FILES, 200);
        }
    }

    /** Below this, no file is suspicious for being well compressed. */
    private static final long SMALL = 100L << 20;
    static final int MOST_FILES = 200_000;

    private Zips() {
    }

    /** @param paths each one with all that is inside of it; an empty one is the whole folder @param progress hears how many bytes were read */
    static void make(Folder folder, List<String> paths, OutputStream output, LongConsumer progress) throws IOException {
        make(folder, paths, output, progress, Sqlite.Copies.NONE, Map.of());
    }

    /** @param copies what goes in place of the databases of the server, by their path in it @param more files of the daemon that go at the root, by their name, in place of those of the server */
    static void make(Folder folder, List<String> paths, OutputStream output, LongConsumer progress, Sqlite.Copies copies, Map<String, Path> more) throws IOException {
        ZipOutputStream zip = new ZipOutputStream(output, StandardCharsets.UTF_8);
        zip.setLevel(Deflater.BEST_SPEED);
        long[] total = {0};
        byte[] buffer = new byte[1 << 16];
        for (Map.Entry<String, Path> each : more.entrySet()) {
            zip.putNextEntry(new ZipEntry(each.getKey()));
            Files.copy(each.getValue(), zip);
            zip.closeEntry();
        }
        for (String path : paths) {
            List<String> parts = Folder.parts(path);
            String name = parts.isEmpty() ? "" : parts.getLast();
            Folder.Entry own = parts.isEmpty() ? null : folder.find(path);
            if (!parts.isEmpty() && own == null) continue;
            if (own != null && own.folder()) add(zip, name + "/", own);
            folder.walk(path, (inside, entry, content) -> {
                String full = name.isEmpty() ? inside : inside.isEmpty() ? name : name + "/" + inside;
                if (entry.folder()) {
                    add(zip, full + "/", entry);
                    return;
                }
                if (copies.leavesOut(full) || more.containsKey(full)) return;
                ZipEntry one = new ZipEntry(full);
                one.setTime(entry.modified());
                zip.putNextEntry(one);
                try (InputStream copy = copies.open(full)) {
                    InputStream source = copy == null ? content : copy;
                    for (int count; (count = source.read(buffer)) > 0; ) {
                        zip.write(buffer, 0, count);
                        progress.accept(total[0] += count);
                    }
                }
                zip.closeEntry();
            });
        }
        zip.finish();
    }

    private static void add(ZipOutputStream zip, String name, Folder.Entry entry) throws IOException {
        ZipEntry one = new ZipEntry(name);
        one.setTime(entry.modified());
        zip.putNextEntry(one);
        zip.closeEntry();
    }

    /** Only some of its files. @param files by where each one goes in the target, with their paths already checked @param target a folder of the daemon, never one of a server @param progress hears how many bytes came out */
    static void extract(ZipFile zip, Map<String, ZipEntry> files, Path target, Limits limits, LongConsumer progress) throws IOException {
        long total = 0, read = 0;
        byte[] buffer = new byte[1 << 16];
        try {
            for (Map.Entry<String, ZipEntry> each : files.entrySet()) {
                Path file = target.resolve(each.getKey());
                Files.createDirectories(file.getParent());
                read += Math.max(0, each.getValue().getCompressedSize());
                try (InputStream input = zip.getInputStream(each.getValue()); OutputStream output = Files.newOutputStream(file)) {
                    for (int count; (count = input.read(buffer)) > 0; ) {
                        if (Thread.currentThread().isInterrupted()) throw new IOException("parou no meio");
                        total += count;
                        if (total > limits.bytes) throw new IllegalArgumentException("O que está neste .zip não cabe no disco.");
                        if (total > SMALL && total / limits.ratio > read) throw new IllegalArgumentException("Este .zip é uma armadilha: ele cresce demais ao ser aberto.");
                        output.write(buffer, 0, count);
                        progress.accept(total);
                    }
                }
                if (each.getValue().getTime() > 0) Files.setLastModifiedTime(file, java.nio.file.attribute.FileTime.fromMillis(each.getValue().getTime()));
            }
        } catch (ZipException e) {
            throw new IllegalArgumentException("Este .zip está estragado ou tem uma senha.");
        }
    }

    /** @param target a folder of the daemon, never one of a server */
    static void extract(InputStream input, Path target, Limits limits) throws IOException {
        long[] read = {0};
        InputStream counted = new FilterInputStream(input) {
            @Override
            public int read() throws IOException {
                int value = super.read();
                if (value >= 0) read[0]++;
                return value;
            }

            @Override
            public int read(byte[] bytes, int from, int length) throws IOException {
                int count = super.read(bytes, from, length);
                if (count > 0) read[0] += count;
                return count;
            }
        };
        long total = 0;
        int files = 0;
        byte[] buffer = new byte[1 << 16];
        try (ZipInputStream zip = new ZipInputStream(counted, StandardCharsets.UTF_8)) {
            for (ZipEntry entry; (entry = zip.getNextEntry()) != null; ) {
                if (++files > limits.files) throw new IllegalArgumentException("Este .zip tem arquivos demais.");
                List<String> parts = Folder.parts(entry.getName().replace('\\', '/'));
                if (entry.getName().startsWith("/")) throw new IllegalArgumentException("Este .zip tem um caminho que não vale: " + entry.getName());
                if (parts.isEmpty()) continue;
                Path file = target;
                for (String part : parts) file = file.resolve(part);
                if (entry.isDirectory()) {
                    Files.createDirectories(file);
                    continue;
                }
                Files.createDirectories(file.getParent());
                try (OutputStream output = Files.newOutputStream(file)) {
                    for (int count; (count = zip.read(buffer)) > 0; ) {
                        total += count;
                        if (total > limits.bytes) throw new IllegalArgumentException("O que está neste .zip não cabe no disco.");
                        if (total > SMALL && total / limits.ratio > read[0]) throw new IllegalArgumentException("Este .zip é uma armadilha: ele cresce demais ao ser aberto.");
                        output.write(buffer, 0, count);
                    }
                }
                if (entry.getTime() > 0) Files.setLastModifiedTime(file, java.nio.file.attribute.FileTime.fromMillis(entry.getTime()));
            }
        } catch (ZipException e) {
            throw new IllegalArgumentException("Este .zip está estragado ou não é um .zip.");
        }
        if (files == 0) throw new IllegalArgumentException("Este arquivo não é um .zip, ou está vazio.");
    }
}
