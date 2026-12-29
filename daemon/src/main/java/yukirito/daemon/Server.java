package yukirito.daemon;

import com.google.gson.Gson;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.StandardOpenOption;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.function.Consumer;
import java.util.function.Function;

/** One server: what is kept of it, its files and its program. */
final class Server {

    /** Where an installation is. @param total in bytes, 0 if it is not known @param setup if everything came, and its installer is running */
    record Progress(long done, long total, boolean setup) {
    }

    private static final Gson GSON = new Gson();
    /** Some plugins still write their settings a little after it is ready. */
    private static final Duration SETTLING = Duration.ofSeconds(10);
    private static final Duration LONGEST_INSTALL = Duration.ofMinutes(20);

    final String id;
    final Folder folder;
    final Console console = new Console();
    final Unit unit;
    private final Servers servers;
    private final Path log;
    private final Definition definition;
    private Thread installing;
    private volatile Process installer;
    /** Null while it is not known, and out of an installation. */
    private volatile Progress progress;
    /** What is being done to its files, null for nothing. Nobody turns it on meanwhile. */
    private String busy;
    private boolean gone;
    /** What it was started with, to know if something changed since. */
    private volatile String started = "";
    /** If something in its files changed since it was started, which it only reads at the next one. */
    private volatile boolean touched;
    private volatile int missing;
    private volatile int updates;
    /** What it is telling in the chat that will happen, null for nothing. */
    private Countdown leaving;
    /** What the program found in the first start with new files of a repository, until it is known how it left them. Null in the others. */
    private volatile Map<String, String> found;

    Server(Servers servers, Definition definition, Folder folder, Path log) {
        this.servers = servers;
        this.definition = definition;
        this.folder = folder;
        this.log = log;
        id = definition.id;
        String stop = servers.software(definition.software).stop(); //never changes, and asking for it later could wait for whoever waits for the program
        unit = new Unit(id, console, new Unit.Launch() {
            @Override
            public ProcessBuilder prepare() throws IOException {
                return Server.this.prepare();
            }

            @Override
            public String stop() {
                return stop;
            }

            @Override
            public int probe() {
                return read(one -> one.software.equals("custom") ? one.port : 0);
            }

            @Override
            public boolean again() {
                return read(one -> one.again);
            }

            @Override
            public void ready() {
                Map<String, String> untouched = found;
                if (untouched != null) Thread.startVirtualThread(() -> {
                    try {
                        Thread.sleep(SETTLING);
                    } catch (InterruptedException e) {
                        return;
                    }
                    if (unit.state() == Unit.State.ON && found == untouched) settle();
                });
            }

            @Override
            public void ended() {
                if (unit.problem() != null) servers.notices().crashed(name(), unit.problem());
                try {
                    change(one -> one.wanted = false);
                } catch (IOException e) {
                    System.err.println("O servidor " + id + " não foi salvo: " + e.getMessage());
                }
            }
        });
    }

    synchronized <T> T read(Function<Definition, T> reader) {
        return reader.apply(definition);
    }

    /** Changes something and keeps it. What throws changes nothing if it throws first. */
    synchronized void change(Consumer<Definition> change) throws IOException {
        if (gone) return;
        change.accept(definition);
        servers.save(definition);
    }

    String name() {
        return read(one -> one.name);
    }

    synchronized String busy() {
        return busy;
    }

    boolean isRunning() {
        return unit.state() != Unit.State.OFF || unit.isWanted();
    }

    /** What it takes at most, in megabytes: Java uses more than what is given to the game. */
    int reserve() {
        return read(one -> reserve(one.memory, one.needs));
    }

    static int reserve(int memory, int java) {
        return memory + Math.max(memory / 4, java >= 17 ? 512 : 256);
    }

    boolean isOutdated() {
        return unit.state() != Unit.State.OFF && (touched || !started.isEmpty() && !started.equals(read(Server::fingerprint)));
    }

    /** Where it is asked who is on. */
    int query() {
        return servers.ports().hidden(read(one -> one.user) - Identity.FIRST);
    }

    private static String fingerprint(Definition one) {
        return one.memory + "|" + one.java + "|" + one.port + "|" + one.internal + "|" + one.flags + "|" + one.environment;
    }

    // ---- on and off

    void turn(String action) throws IOException {
        switch (action) {
            case "start", "restart" -> {
                check();
                if (action.equals("restart")) hush();
                if (!isRunning()) servers.checkRoom(this);
                change(one -> one.wanted = true);
                if (action.equals("start")) unit.start();
                else unit.restart();
            }
            case "stop" -> {
                hush();
                change(one -> one.wanted = false);
                unit.stop();
            }
            case "kill" -> {
                hush();
                change(one -> one.wanted = false);
                unit.kill();
            }
            default -> throw new IllegalArgumentException("Ação desconhecida.");
        }
    }

    /** Stops or restarts it only after telling who is playing. @param after in seconds */
    synchronized Countdown warn(String action, int after) {
        Countdown.check(action, after);
        check();
        if (unit.state() != Unit.State.ON) throw new IllegalArgumentException("O servidor não está ligado.");
        if (leaving != null) throw new IllegalArgumentException("Ele já está avisando que vai " + (leaving.action.equals("stop") ? "desligar" : "reiniciar") + ". Cancele antes.");
        return leaving = new Countdown(this, action, after, servers.software(definition.software).isProxy());
    }

    /** Null if it isn't going to stop. */
    synchronized Countdown leaving() {
        return leaving;
    }

    void cancel() {
        Countdown one = leaving();
        if (one == null) throw new IllegalArgumentException("Não tem mais o que cancelar.");
        one.cancel();
    }

    /** The time is over. */
    void leave(Countdown one) throws IOException {
        if (leaving() != one) return;
        forget(one);
        turn(one.action);
        one.finish(true);
    }

    synchronized void forget(Countdown one) {
        if (leaving == one) leaving = null;
    }

    /** Somebody does it now, and there is nothing else to tell. */
    private void hush() {
        Countdown one = leaving();
        if (one != null) one.finish(false);
    }

    private synchronized void check() {
        if (gone) throw new IllegalArgumentException("Este servidor foi apagado.");
        if (definition.install == Definition.Install.INSTALLING) throw new IllegalArgumentException("Espere a instalação acabar.");
        if (definition.install == Definition.Install.FAILED) throw new IllegalArgumentException("A instalação falhou: tente de novo.");
        if (busy != null) throw new IllegalArgumentException(busy + ". Espere acabar.");
    }

    /** Holds the server off while its files are changed as a whole. Whoever holds it calls release. */
    synchronized void hold(String why) {
        if (gone) throw new IllegalArgumentException("Este servidor foi apagado.");
        if (busy != null) throw new IllegalArgumentException(busy + ". Espere acabar.");
        if (definition.install == Definition.Install.INSTALLING) throw new IllegalArgumentException("Espere a instalação acabar.");
        if (isRunning()) throw new IllegalArgumentException("Desligue o servidor primeiro.");
        busy = why;
    }

    synchronized void release() {
        busy = null;
    }

    private ProcessBuilder prepare() throws IOException {
        Definition one;
        synchronized (this) {
            check();
            one = definition;
        }
        Software software = servers.software(one.software);
        int port = one.port;
        if (one.launch.contains("-jar") && !folder.has(one.launch.get(one.launch.indexOf("-jar") + 1))) {
            if (one.software.equals("custom")) throw new IllegalArgumentException("Falta o programa: envie o server.jar em Arquivos.");
            throw new Refused("O programa do servidor não está mais na pasta: reinstale em Configurações, Programa.", Causes.Fix.PROGRAM);
        }
        try (ServerSocket socket = new ServerSocket()) {
            socket.bind(one.internal ? new InetSocketAddress(InetAddress.getLoopbackAddress(), port) : new InetSocketAddress(port));
        } catch (IOException e) {
            throw new Refused("A porta " + port + " já está em uso por outro programa.", Causes.Fix.PORT);
        }
        touched = false; //before it reads anything: what changes from here on may be late
        if (!read(definition -> definition.options).isEmpty()) {
            Options.write(folder, read(definition -> Map.copyOf(definition.options)));
            change(definition -> definition.options.clear());
        }
        Properties.listen(folder, software.isProxy(), port, one.internal, query());
        if (one.eulaAt > 0 && !folder.has("eula.txt")) Properties.acceptEula(folder);
        begin();
        Path java = servers.javas().program(one.java > 0 ? one.java : servers.javas().pick(one.needs));
        List<String> command = new ArrayList<>(List.of(java.toString(), "-Xms128M", "-Xmx" + one.memory + "M", "-Dlog4j2.formatMsgNoLookups=true", "-Dterminal.jline=false", "-Dfile.encoding=UTF-8", "-Dstdout.encoding=UTF-8", "-Dstdin.encoding=UTF-8"));
        String reader = Ticks.isTold(software, one.version) ? Ticks.option(servers.ticks()) : null;
        if (reader != null) command.add(reader);
        if (!one.flags.isBlank()) command.addAll(List.of(one.flags.strip().split("\\s+")));
        command.addAll(one.launch);
        started = read(Server::fingerprint);
        return builder(command, java, one.environment);
    }

    /** With nothing of what the daemon knows in the environment. */
    ProcessBuilder builder(List<String> command, Path java, Map<String, String> more) {
        ProcessBuilder builder = new ProcessBuilder(Identity.as(read(one -> one.user), command)).directory(folder.root.toFile());
        Map<String, String> environment = builder.environment();
        String zone = environment.get("TZ");
        environment.clear();
        environment.put("PATH", java.getParent() + ":/usr/bin:/bin");
        environment.put("HOME", folder.root.toString());
        environment.put("LANG", "C.UTF-8");
        if (zone != null) environment.put("TZ", zone);
        environment.putAll(more);
        return builder;
    }

    /** Its files changed, and it only sees it when it starts again. */
    void touch() {
        if (unit.state() != Unit.State.OFF) touched = true;
    }

    /** Somebody read it and agreed. */
    synchronized void acceptEula(String who) throws IOException {
        if (busy != null) throw new IllegalArgumentException(busy + ". Espere acabar.");
        Properties.acceptEula(folder);
        change(one -> {
            one.eulaBy = who;
            one.eulaAt = System.currentTimeMillis();
        });
    }

    // ---- the options of the game

    Map<String, String> options() throws IOException {
        return Options.read(folder, read(one -> Map.copyOf(one.options)));
    }

    /** What can change with the server on, changes now. The rest waits for the next start. */
    synchronized void setOptions(Map<String, String> given) throws IOException {
        if (gone) throw new IllegalArgumentException("Este servidor foi apagado.");
        if (busy != null) throw new IllegalArgumentException(busy + ". Espere acabar.");
        Map<String, String> values = Options.check(given), now = options();
        values.entrySet().removeIf(entry -> entry.getValue().equals(now.get(entry.getKey())));
        if (values.isEmpty()) return;
        Options.write(folder, values);
        Unit.State state = unit.state();
        if (state == Unit.State.OFF) return;
        change(one -> one.options.putAll(values));
        values.forEach((key, value) -> {
            String command = Options.command(key, value);
            if (command == null || state != Unit.State.ON || !unit.command(command)) touched = true;
        });
    }

    /** The file was edited by hand, and what is in it is what counts. */
    void rewritten(String text) throws IOException {
        if (read(one -> one.options.isEmpty())) return;
        change(one -> one.options = Options.again(text, one.options));
    }

    void forgetOptions() throws IOException {
        if (!read(one -> one.options.isEmpty())) change(one -> one.options.clear());
    }

    // ---- installing

    /** @param start if it turns on when it is ready */
    synchronized void install(boolean start) throws IOException {
        if (busy != null) throw new IllegalArgumentException(busy + ". Espere acabar.");
        if (installing != null) throw new IllegalArgumentException("Já está instalando.");
        if (isRunning()) throw new IllegalArgumentException("Desligue o servidor primeiro.");
        change(one -> {
            one.install = Definition.Install.INSTALLING;
            one.error = "";
        });
        Files.deleteIfExists(log);
        installing = Thread.ofVirtual().name("instala-" + id).start(() -> {
            boolean copied = read(one -> one.copy) != null;
            String error = install();
            synchronized (this) {
                installing = null;
                if (gone || servers.isClosing()) return; //what was cut in the middle is told by who reads it back
                try {
                    change(one -> {
                        one.install = error == null ? Definition.Install.READY : Definition.Install.FAILED;
                        one.error = error == null ? "" : error;
                    });
                } catch (IOException e) {
                    System.err.println("O servidor " + id + " não foi salvo: " + e.getMessage());
                }
            }
            say((copied ? error == null ? "Copiado" : "A cópia falhou" : error == null ? "Instalado" : "A instalação falhou") + (error == null ? "." : ": " + error));
            servers.usage().recount(this);
            if (error != null || !start) return;
            try {
                turn("start");
            } catch (IOException | IllegalArgumentException e) {
                say("Não ligou: " + e.getMessage());
            }
        });
    }

    Software.Workshop workshop() {
        return new Software.Workshop() {
            @Override
            public Folder folder() {
                return folder;
            }

            @Override
            public Downloads downloads() {
                return servers.downloads();
            }

            @Override
            public Path sent(Definition.Pack pack) {
                return servers.packs().file(pack.file().url());
            }

            @Override
            public void say(String text) {
                Server.this.say(text);
            }

            @Override
            public void downloading(long done, long total) {
                progress = new Progress(done, total, false);
            }

            @Override
            public void run(int java, String jar, String... arguments) throws IOException {
                progress = new Progress(0, 0, true);
                runInstaller(java, jar, arguments);
            }
        };
    }

    /** For who only looks: it says nothing on the console of a server that may be on, and can run nothing. */
    Software.Workshop quiet() {
        Software.Workshop workshop = workshop();
        return new Software.Workshop() {
            @Override
            public Folder folder() {
                return workshop.folder();
            }

            @Override
            public Downloads downloads() {
                return workshop.downloads();
            }

            @Override
            public Path sent(Definition.Pack pack) {
                return workshop.sent(pack);
            }

            @Override
            public void say(String text) {
            }

            @Override
            public void downloading(long done, long total) {
            }

            @Override
            public void run(int java, String jar, String... arguments) {
                throw new IllegalStateException();
            }
        };
    }

    /** @return what went wrong, null if nothing */
    private String install() {
        Software.Workshop workshop = workshop();
        try {
            Definition.Copy copy = read(one -> one.copy);
            if (copy != null) {
                say("Copiando os arquivos" + (copy.backup().isEmpty() ? "" : " do backup de " + copy.backup().replace('_', ' ')) + ".");
                servers.backups().copy(this, copy, workshop::downloading);
                return null;
            }
            Definition.Brought came = read(one -> one.brought);
            if (came != null) {
                say("Importando os arquivos do servidor que você enviou.");
                servers.imports().place(this, came, workshop);
            }
            Definition.Pack pack = read(one -> one.pack);
            if (pack != null && pack.build().isEmpty()) {
                say("Instalando o modpack " + pack.title() + " " + pack.version() + ".");
                Modpack.Done brought = Modpack.install(pack, workshop, new Modrinth(servers.downloads()));
                Modpack.Index index = brought.index();
                missing = brought.missing();
                change(one -> { //it knows better than the catalogue
                    one.software = index.software();
                    one.version = index.version();
                    one.pack = new Definition.Pack(pack.project(), pack.slug(), pack.title(), pack.version(), pack.file(), pack.needed(), index.build());
                });
            }
            if (read(one -> one.origin != null && !one.origin.placed())) servers.projects().install(this, workshop);
            progress = null;
            Software software = servers.software(read(one -> one.software));
            String version = read(one -> one.version), build = read(one -> one.pack != null ? one.pack.build() : one.pinned.isEmpty() ? null : one.pinned);
            say("Instalando " + software.name() + (version.isEmpty() ? "" : " " + version) + ".");
            Software.Installed done = build == null ? software.install(version, workshop) : software.install(version, build, workshop);
            if (read(one -> one.eulaAt) > 0) Properties.acceptEula(folder);
            change(one -> {
                one.build = done.build();
                one.needs = done.needs();
                one.launch = new ArrayList<>(done.launch());
            });
            if (done.needs() > 0 && read(one -> one.java) == 0) servers.javas().pick(done.needs()); //tells now if there is no Java for it
            return null;
        } catch (IOException | RuntimeException e) {
            if (!(e instanceof IOException) && !(e instanceof IllegalArgumentException)) e.printStackTrace();
            String message = String.valueOf(e.getMessage());
            return message.endsWith(".") ? message : message + ".";
        } finally {
            progress = null;
        }
    }

    /** What the repository it came from put in its folder. */
    Placed placed() throws IOException {
        Path file = servers.placed(id);
        return Files.exists(file) ? GSON.fromJson(Files.readString(file), Placed.class) : Placed.NOTHING;
    }

    synchronized void placed(Placed placed) throws IOException {
        if (gone) return;
        Path file = servers.placed(id), fresh = file.resolveSibling(id + ".novo");
        Files.writeString(fresh, GSON.toJson(placed));
        Files.move(fresh, file, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
    }

    /** What is in the files of a repository, before the program sees them for the first time. */
    void begin() throws IOException {
        Placed placed = placed();
        found = read(one -> one.origin) == null || placed.settled() ? null : placed.untouched(folder);
    }

    /**
     * What is different in the files of a repository since the first start with them was written by the program. Whoever is going to change
     * something of the server calls it before, so that their change is never taken for one of the program.
     */
    synchronized void settle() {
        Map<String, String> untouched = found;
        if (untouched == null) return;
        found = null;
        try {
            Placed placed = placed();
            if (!placed.settled()) placed(placed.settle(folder, untouched));
        } catch (IOException e) {
            System.err.println("Não deu para ver o que o programa de " + id + " escreveu: " + e.getMessage());
        }
    }

    /** Null if nothing is being installed, or it is still looking for what to download. */
    Progress progress() {
        return progress;
    }

    /** What is being done now has nothing to count. */
    void forgetProgress() {
        progress = null;
    }

    /** How many mods that others ask for aren't here, as of the last time somebody looked. */
    int missing() {
        return missing;
    }

    void missing(int count) {
        missing = count;
    }

    /** How many plugins or mods have a newer version, as of the last time somebody looked. */
    int updates() {
        return updates;
    }

    void updates(int count) {
        updates = count;
    }

    private void runInstaller(int needs, String jar, String... arguments) throws IOException {
        Path java = servers.javas().program(servers.javas().pick(needs));
        List<String> command = new ArrayList<>(List.of(java.toString(), "-Xmx1G", "-Djava.awt.headless=true", "-jar", jar));
        command.addAll(List.of(arguments));
        Process process = builder(command, java, Map.of()).redirectErrorStream(true).start();
        installer = process;
        process.getOutputStream().close();
        Thread.startVirtualThread(() -> {
            try {
                if (!process.waitFor(LONGEST_INSTALL)) process.destroyForcibly();
            } catch (InterruptedException ignored) {
            }
        });
        try (BufferedReader reader = new BufferedReader(new InputStreamReader(process.getInputStream(), StandardCharsets.UTF_8))) {
            for (String line; (line = reader.readLine()) != null; ) tell(line);
            int code = process.waitFor();
            if (code != 0) throw new IOException("o instalador acabou com o erro " + code);
        } catch (InterruptedException e) {
            process.destroyForcibly();
            Thread.currentThread().interrupt();
            throw new IOException("parou no meio");
        } finally {
            installer = null;
        }
    }

    void say(String text) {
        tell("[yukirito] " + text);
    }

    /** On the console, and in a file, because an installation that failed is looked at later. */
    private void tell(String line) {
        console.add(line);
        try {
            Files.writeString(log, line + "\n", StandardOpenOption.CREATE, StandardOpenOption.APPEND);
        } catch (IOException ignored) {
        }
    }

    /** After the daemon starts again, the console has what the installation said, if it did not end well. */
    void recall() throws IOException {
        if (read(one -> one.install) != Definition.Install.FAILED || !Files.exists(log)) return;
        try (var lines = Files.lines(log)) {
            lines.limit(1000).forEach(console::add);
        }
    }

    /** Ends everything of it for good, at once. Its files are erased by who asked. */
    void vanish() throws InterruptedException {
        Thread install;
        synchronized (this) {
            gone = true;
            install = installing;
        }
        Process process = installer;
        if (process != null) process.destroyForcibly();
        if (install != null) {
            install.interrupt();
            install.join(Duration.ofSeconds(20));
        }
        unit.kill();
        unit.awaitEnd();
        unit.close();
    }
}
