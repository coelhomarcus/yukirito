package yukirito.daemon;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/** What is kept of a server, in data/servers. Whoever changes it holds the lock of its Server, and saves it. */
final class Definition {

    enum Install {INSTALLING, FAILED, READY}

    /** @param pause how many seconds after the one before it @param warn for how many seconds it is told in the chat before stopping or restarting, 0 for not at all */
    record Task(Agenda.Action action, String text, int pause, int warn) {
        Task(Agenda.Action action, String text, int pause) {
            this(action, text, pause, 0);
        }
    }

    /** @param once if it turns itself off after happening @param online if it only happens with the server on @param at 0 while it is off */
    record Schedule(long id, String name, Cron cron, boolean active, boolean once, boolean online, long at, long lastAt, String lastError, List<Task> tasks) {
    }

    /** The modpack it has. @param needed if who plays has to have it too @param build of its program, empty while its files aren't in the folder yet */
    record Pack(String project, String slug, String title, String version, Downloads.File file, boolean needed, String build) {
    }

    /** What a repository says of how a server is started. @param variables with their values, those of all its servers included */
    record Wish(int java, String flags, boolean again, Map<String, String> variables) {
    }

    /**
     * The repository it came from.
     *
     * @param project the id of one of the Projects
     * @param key what the server is called in its yukirito.json
     * @param version the id of the version it has, and what people call it
     * @param wish what that version says. What is no longer as it says was changed by somebody, and stays
     * @param placed false until its files are in the folder
     */
    record Origin(String project, String key, String version, String label, Wish wish, boolean placed) {
    }

    /** One more port open to the outside, for something of it that isn't the game. @param use what somebody wrote that it is for */
    record Extra(int port, String use) {
    }

    /** The server that this one is being made from. @param backup one of its backups, or empty for how it is now */
    record Copy(String server, String backup) {
    }

    /**
     * The .zip of a server from another place, and what the person chose of what came in it.
     *
     * @param id one of the Imports
     * @param online if only the accounts of Minecraft enter
     * @param operators the only ones that go on being so
     * @param voice the port its voice chat gets here, or 0 to leave it as it came
     */
    record Brought(String id, boolean online, List<String> operators, int voice) {
    }

    /** Becomes as another version of the repository says, except in what somebody changed here. */
    void follow(Wish next) {
        Wish now = origin.wish();
        environment = followed(next);
        if (java == now.java()) java = next.java();
        if (flags.equals(now.flags())) flags = next.flags();
        if (again == now.again()) again = next.again();
    }

    /** The variables it would have. */
    Map<String, String> followed(Wish next) {
        Map<String, String> before = origin.wish().variables(), all = new LinkedHashMap<>(environment);
        before.forEach((name, value) -> {
            if (!next.variables().containsKey(name)) all.remove(name, value);
        });
        next.variables().forEach((name, value) -> {
            if (Objects.equals(all.get(name), before.get(name))) all.put(name, value);
        });
        return all;
    }

    /** Never changes. The name is only what people read. */
    String id, name;
    /** The id of a Software, a version of it, and which build of that version. */
    String software, version = "", build = "";
    /** The only build that is installed of that version, as its mods were used with it in another place. Empty for the newest. */
    String pinned = "";
    /** Null in one made without a modpack. */
    Pack pack;
    /** Null in one that somebody created here. */
    Origin origin;
    /** Null as soon as it has all the files of the other. */
    Copy copy;
    /** Null as soon as it has the files of the .zip. */
    Brought brought;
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
    List<Extra> extra = new ArrayList<>();
    /** Only this machine reaches it, as behind a proxy. */
    boolean internal;
    /** Turned on by somebody, so it comes back when the daemon starts. */
    boolean wanted;
    /** Turned off only for an update, after which it comes back. */
    boolean paused;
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
