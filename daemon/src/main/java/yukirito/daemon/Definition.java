package yukirito.daemon;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** What is kept of a server, in data/servers. Whoever changes it holds the lock of its Server, and saves it. */
final class Definition {

    enum Install {INSTALLING, FAILED, READY}

    /** @param pause how many seconds after the one before it */
    record Task(Agenda.Action action, String text, int pause) {
    }

    /** @param once if it turns itself off after happening @param online if it only happens with the server on @param at 0 while it is off */
    record Schedule(long id, String name, Cron cron, boolean active, boolean once, boolean online, long at, long lastAt, String lastError, List<Task> tasks) {
    }

    /** The modpack it has. @param needed if who plays has to have it too @param build of its program, empty while its files aren't in the folder yet */
    record Pack(String project, String slug, String title, String version, Downloads.File file, boolean needed, String build) {
    }

    /** Never changes. The name is only what people read. */
    String id, name;
    /** The id of a Software, a version of it, and which build of that version. */
    String software, version = "", build = "";
    /** Null in one made without a modpack. */
    Pack pack;
    /** The backup it goes back to if the daemon stops while its version or its modpack is being changed, empty out of that. */
    String undo = "";
    Install install = Install.INSTALLING;
    /** Why it was not installed. */
    String error = "";
    /** The Java the version needs, and the one somebody chose instead, or 0. */
    int needs, java;
    /** What the program may use, in megabytes: its -Xmx. */
    int memory;
    int port;
    /** Only this machine reaches it, as behind a proxy. */
    boolean internal;
    /** Turned on by somebody, so it comes back when the daemon starts. */
    boolean wanted;
    /** Comes back by itself also when it ends well, as after a match. */
    boolean again;
    /** What comes after the options of Java, as -jar server.jar. */
    List<String> launch = new ArrayList<>();
    /** More options of Java. */
    String flags = "";
    Map<String, String> environment = new LinkedHashMap<>();
    /** What was chosen of server.properties with the server on. The game may write its file over it, so it is written again at the next start. */
    Map<String, String> options = new LinkedHashMap<>();
    /** The user of the system it runs as, where each one has its own. */
    int user;
    long created;
    /** Who accepted the EULA of Minecraft, and when. */
    String eulaBy = "";
    long eulaAt;
    List<Schedule> schedules = new ArrayList<>();
}
