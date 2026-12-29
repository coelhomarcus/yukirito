package yukirito.daemon;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.List;
import java.util.regex.Pattern;

/** The program of a server: starts it, tries again when it crashes, and talks to its console. */
final class Unit {

    enum State {OFF, STARTING, ON, STOPPING}

    /** What is needed to start it. */
    interface Launch {
        /** Puts what is missing in place and returns the command. */
        ProcessBuilder prepare() throws IOException;

        /** What is typed for it to end. */
        String stop();

        /** The port that says it is ready, for a program that may not say it on the console. 0 for none. */
        int probe();

        /** If it starts again when it ends well without anybody having asked here, as a minigame does after each match. */
        boolean again();

        /** It is ready for who plays. */
        void ready();

        /** It ended and does not come back: by itself, or because it kept crashing. */
        void ended();
    }

    /** How long it has to save and end, and then how long after being asked by the system. */
    private static final Duration PATIENCE = Duration.ofSeconds(60), LAST_PATIENCE = Duration.ofSeconds(15);
    /** How long to wait before each new try. After the last one it stays off. */
    static final long[] PAUSES = {5_000, 30_000, 120_000};
    /** Whoever lived longer than this starts to count again. */
    private static final long STEADY = 10 * 60_000, DAY = 86_400_000;
    /** Whoever ends sooner than this, even if well, has something wrong: starting it again and again at once would never end. */
    static final long[] SHORT = {60_000};
    private static final Pattern CONTROLS = Pattern.compile("\u001B\\[[?;\\d]*[A-Za-z]|\u001B[=>]|\r|\u0007");
    private static final Pattern READY = Pattern.compile("Done \\(\\d");

    final Console console;
    private final Launch launch;
    private boolean wanted, closed, restarting, pausing;
    private int tries;
    /** The number of the first line it printed since the last start. */
    private long first;
    /** If it got to be ready since then. */
    private volatile boolean came;
    private Process process;
    private volatile State state = State.OFF;
    private volatile long since = System.currentTimeMillis(), launched;
    /** Why it is off without anybody having asked, null if it was asked. */
    private volatile String problem;
    /** The last known reason for it to end, until it is started again. */
    private volatile Causes.Cause cause;
    /** When it ended by an error in the last day, oldest first. */
    private final Deque<Long> crashes = new ArrayDeque<>();
    /** Why the last of them was, null if it isn't known. It stays after the server comes back. */
    private volatile String crashedBy;
    /** How long a tick of the game takes, in milliseconds, 0 while it isn't known. */
    private volatile double tick;

    Unit(String name, Console console, Launch launch) {
        this.console = console;
        this.launch = launch;
        Thread.ofPlatform().daemon().name(name).start(this::run);
    }

    State state() {
        return state;
    }

    /** Since when it is in this state. */
    long since() {
        return since;
    }

    long launched() {
        return launched;
    }

    String problem() {
        return problem;
    }

    /** Why it is off, also while it waits to try again. */
    String why() {
        Causes.Cause known = cause;
        return problem != null || known == null || state != State.OFF ? problem : known.text();
    }

    /** Null if it isn't known, or it is up. */
    Causes.Cause cause() {
        return state == State.OFF ? cause : null;
    }

    synchronized long pid() {
        return process != null && process.isAlive() ? process.pid() : 0;
    }

    synchronized List<Long> crashes() {
        crashes.removeIf(at -> at < System.currentTimeMillis() - DAY);
        return List.copyOf(crashes);
    }

    String crashedBy() {
        return crashedBy;
    }

    double tick() {
        return state == State.ON ? tick : 0;
    }

    synchronized boolean isWanted() {
        return wanted;
    }

    synchronized void start() {
        wanted = true;
        tries = 0;
        problem = null;
        cause = null;
        pausing = false;
        if (state == State.STOPPING) restarting = true;
        notifyAll();
    }

    synchronized void stop() {
        wanted = false;
        restarting = false;
        problem = null;
        cause = null;
        end();
        notifyAll();
    }

    synchronized void restart() {
        start();
        if (process != null && process.isAlive()) {
            restarting = true;
            end();
        }
    }

    /** At once, without saving. */
    synchronized void kill() {
        wanted = false;
        restarting = false;
        problem = null;
        cause = null;
        if (process != null && process.isAlive()) {
            set(State.STOPPING);
            process.destroyForcibly();
        }
        notifyAll();
    }

    /** Stops for good. */
    synchronized void close() {
        closed = true;
        stop();
    }

    synchronized void awaitEnd() throws InterruptedException {
        while (state != State.OFF || process != null) wait(1000);
    }

    /** @return false if it is not running */
    synchronized boolean command(String text) {
        if (process == null || !process.isAlive()) return false;
        try {
            OutputStream input = process.getOutputStream();
            input.write((text + "\n").getBytes(StandardCharsets.UTF_8));
            input.flush();
            return true;
        } catch (IOException e) { //it is ending
            return false;
        }
    }

    private void end() {
        if (process == null || !process.isAlive() || state == State.STOPPING) return;
        set(State.STOPPING);
        Process old = process;
        if (!command(launch.stop())) old.destroy();
        Thread.startVirtualThread(() -> {
            try {
                if (old.waitFor(PATIENCE)) return;
                say("Não desligou com o comando. Pedindo ao sistema.");
                old.destroy();
                if (old.waitFor(LAST_PATIENCE)) return;
                say("Não respondeu. Encerrado à força.");
                old.destroyForcibly();
            } catch (InterruptedException ignored) {
            }
        });
    }

    private synchronized void set(State state) {
        this.state = state;
        since = System.currentTimeMillis();
        notifyAll();
    }

    private void run() {
        try {
            while (true) {
                synchronized (this) {
                    while (!wanted && !closed) wait();
                    if (closed) return;
                }
                String failure = launch();
                int code = failure == null ? follow() : -1;
                boolean over = false;
                synchronized (this) {
                    long lived = System.currentTimeMillis() - launched;
                    boolean asked = !wanted || restarting || closed, steady = lived > STEADY, well = failure == null && code == 0, again = well && launch.again();
                    process = null;
                    set(State.OFF);
                    if (asked) {
                        restarting = false;
                    } else if (again && lived >= SHORT[0]) {
                        tries = 0;
                        say("Desligou sozinho. Ligando de novo.");
                    } else if (well && !again) { //somebody typed stop, or it says why it can't go on, as without the EULA
                        wanted = false;
                        over = true;
                        cause = came ? null : Causes.of(printed());
                        if (cause != null) say("Ficou desligado. " + (problem = cause.text()));
                    } else {
                        if (failure == null) crashes.add(System.currentTimeMillis());
                        if (steady) tries = 0;
                        if (failure == null) {
                            cause = well && came ? null : Causes.of(printed());
                            crashedBy = cause == null ? null : cause.text();
                        }
                        String why = failure != null ? failure : cause != null ? cause.text() : well ? "Desligou logo depois de ligar." : null;
                        if (failure != null || tries == PAUSES.length) {
                            wanted = false;
                            over = true;
                            problem = why != null ? why : "Caiu " + (tries + 1) + " vezes seguidas. O motivo está no console.";
                            say("Ficou desligado. " + problem);
                        } else {
                            long pause = PAUSES[tries++];
                            say("Caiu (código " + code + ")." + (why == null ? "" : " " + why) + " Tentativa " + tries + " de " + PAUSES.length + " em " + pause / 1000 + " segundos.");
                            pausing = true;
                            for (long end = System.currentTimeMillis() + pause, left = pause; wanted && !closed && pausing && left > 0; left = end - System.currentTimeMillis()) wait(left);
                        }
                    }
                }
                if (over) launch.ended();
            }
        } catch (InterruptedException ignored) {
        }
    }

    /** The last lines of this time only: what was wrong before may already be right. */
    private List<String> printed() throws InterruptedException {
        List<String> lines = console.after(first, 0).lines();
        return lines.subList(Math.max(0, lines.size() - 200), lines.size());
    }

    /** @return why it did not even start, null if it did */
    private String launch() {
        launched = System.currentTimeMillis();
        first = console.next();
        came = false;
        tick = 0;
        try {
            ProcessBuilder builder = launch.prepare(); //without the lock: it reads and writes files
            synchronized (this) {
                if (!wanted || closed) return "";
                console.add("$ " + String.join(" ", shown(builder.command())));
                process = builder.redirectErrorStream(true).start();
                Identity.expendable(process.pid());
                set(State.STARTING);
            }
            return null;
        } catch (IOException | IllegalArgumentException e) {
            cause = e instanceof Refused refused ? new Causes.Cause(e.getMessage(), refused.fix, 0, 0) : null;
            return e instanceof IllegalArgumentException ? e.getMessage() : "Não deu para ligar: " + e.getMessage();
        }
    }

    /** Without the folders of this machine and who it runs as. */
    static List<String> shown(List<String> command) {
        for (int i = 0; i < command.size(); i++) {
            if (command.get(i).endsWith("/bin/java")) {
                List<String> shown = new java.util.ArrayList<>(command.subList(i, command.size()));
                shown.set(0, "java");
                shown.removeIf(Ticks::isOption);
                return shown;
            }
        }
        return command;
    }

    /** Reads what it prints until it ends. @return with which code */
    private int follow() throws InterruptedException {
        Process current = process;
        int port = launch.probe();
        if (port > 0) Thread.startVirtualThread(() -> probe(current, port));
        try (BufferedReader reader = new BufferedReader(new InputStreamReader(current.getInputStream(), StandardCharsets.UTF_8))) {
            for (String line; (line = reader.readLine()) != null; ) {
                String plain = CONTROLS.matcher(line).replaceAll("");
                int told = plain.indexOf(Ticks.MARK);
                if (told >= 0) { //only for the daemon. What was left of another line goes on
                    tick = Ticks.read(plain.substring(told + Ticks.MARK.length()));
                    plain = plain.substring(0, told);
                    if (plain.isBlank()) continue;
                }
                if (plain.equals(">") || plain.equals("> ")) continue;
                console.add(plain.startsWith("> ") ? plain.substring(2) : plain);
                if (state == State.STARTING && READY.matcher(plain).find()) ready();
            }
        } catch (IOException e) {
            say("O console parou: " + e.getMessage());
        }
        return current.waitFor();
    }

    private void ready() {
        synchronized (this) {
            if (state != State.STARTING) return;
            came = true;
            set(State.ON);
        }
        launch.ready();
    }

    private void probe(Process current, int port) {
        try {
            while (current.isAlive() && state == State.STARTING) {
                try (Socket socket = new Socket()) {
                    socket.connect(new InetSocketAddress("127.0.0.1", port), 500);
                    ready();
                } catch (IOException e) {
                    Thread.sleep(1000);
                }
            }
        } catch (InterruptedException ignored) {
        }
    }

    void say(String text) {
        console.add("[yukirito] " + text);
    }
}
