package yukirito.daemon;

import java.io.IOException;
import java.util.List;

/** Forge and NeoForge come as a program that sets the server up, and leaves behind how to start it. */
final class Installers {

    private static final String INSTALLER = "instalador.jar";

    private Installers() {
    }

    /** @param libraries the folder where the newer ones leave their list of arguments @param jars what the older ones leave, the first to exist */
    static Software.Installed run(Software.Workshop workshop, String url, String build, int java, String libraries, List<String> jars) throws IOException {
        Folder folder = workshop.folder();
        Software.fetch(workshop, sum(workshop.downloads(), url), INSTALLER);
        try {
            workshop.run(java, INSTALLER, "--installServer");
        } finally {
            for (String left : new String[]{INSTALLER, INSTALLER + ".log"}) if (folder.has(left)) folder.delete(left);
        }
        if (folder.has(libraries + "/unix_args.txt")) return new Software.Installed(build, java, List.of("@" + libraries + "/unix_args.txt", "nogui"));
        for (String jar : jars) if (folder.has(jar)) return new Software.Installed(build, java, List.of("-jar", jar, "nogui"));
        throw new IOException("o instalador acabou sem deixar o servidor pronto");
    }

    /** The sum is a file next to it. The oldest ones only have the SHA-1. */
    private static Downloads.File sum(Downloads downloads, String url) throws IOException {
        try {
            return new Downloads.File(url, "SHA-256", downloads.text(url + ".sha256").strip(), 0);
        } catch (Downloads.Missing e) {
            return new Downloads.File(url, "SHA-1", downloads.text(url + ".sha1").strip(), 0);
        }
    }
}
