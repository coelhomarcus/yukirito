package yukirito.daemon;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;

import java.io.IOException;
import java.nio.file.FileSystemException;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Consumer;

/** Takes a server to another version of its program, or of its modpack. It has a backup of just before, and goes back to it by itself if anything fails. */
final class Upgrades {

    /**
     * How one is told to people.
     *
     * @param doing what shows while it happens
     * @param backup the name of the backup of before
     * @param failed what didn't happen
     */
    record Words(String doing, String begun, String backup, String done, String failed) {
    }

    interface Work {
        /** Downloads what it can, before the backup. Nothing of the server changes here. @param opened a new folder of the daemon, erased in the end */
        void prepare(Path opened, Software.Workshop workshop) throws IOException;

        /** Changes the files and the definition. If it throws, everything goes back. */
        void place(Software.Workshop workshop) throws IOException;
    }

    private final Servers servers;
    private final Backups backups;
    private final Addons addons;
    private final Modpacks modpacks;
    private final Modrinth modrinth;
    /** Why the last one failed, by the server. */
    private final Map<String, String> errors = new ConcurrentHashMap<>();

    Upgrades(Servers servers, Backups backups, Addons addons, Modpacks modpacks, Modrinth modrinth) {
        this.servers = servers;
        this.backups = backups;
        this.addons = addons;
        this.modpacks = modpacks;
        this.modrinth = modrinth;
    }

    // ---- the version of the program

    private Software movable(Server server) {
        if (server.read(one -> one.pack) != null) throw new IllegalArgumentException("A versão vem do modpack: atualize o modpack em Mods.");
        if (server.read(one -> one.origin) != null) throw new IllegalArgumentException("A versão vem do repositório: mude lá, e atualize em Administração, GitHub.");
        if (server.read(one -> one.software).equals("custom")) throw new IllegalArgumentException("O programa deste servidor é seu: envie outro server.jar em Arquivos.");
        return servers.software(server.read(one -> one.software));
    }

    static boolean hasWorld(Server server) throws IOException {
        for (Folder.Entry one : server.folder.list("")) if (one.folder() && !one.link() && server.folder.has(one.name() + "/level.dat")) return true;
        return false;
    }

    /** Those it can go to. Minecraft doesn't open a world in an older version, so who has one only goes ahead. */
    private List<String> versions(Server server, Software.Catalog catalog, boolean world) {
        String now = server.read(one -> one.version);
        return catalog.versions().stream().filter(version -> !version.equals(now) && (!world || Versions.ORDER.compare(version, now) > 0)).toList();
    }

    private static Software.Catalog catalog(Software software) {
        try {
            return software.catalog();
        } catch (IOException e) {
            throw new IllegalArgumentException("Não deu para ver as versões do " + software.name() + ": " + e.getMessage() + ".");
        }
    }

    JsonObject versions(Server server) throws IOException {
        Software software = movable(server);
        Software.Catalog catalog = catalog(software);
        boolean world = hasWorld(server);
        JsonArray list = new JsonArray();
        List<String> versions = versions(server, catalog, world);
        versions.forEach(list::add);
        JsonObject answer = new JsonObject();
        answer.add("versions", list);
        if (catalog.recommended() != null) {
            answer.addProperty("recommended", catalog.recommended());
            List<String> newer = catalog.versions().subList(0, Math.max(0, catalog.versions().indexOf(catalog.recommended())));
            answer.addProperty("early", versions.stream().filter(newer::contains).count());
        }
        answer.addProperty("world", world);
        if (errors.containsKey(server.id)) answer.addProperty("error", errors.get(server.id));
        return answer;
    }

    JsonObject fates(Server server, String version) throws IOException {
        movable(server);
        return addons.fates(server, version);
    }

    /** Begins and answers at once. @param off the plugins or mods to turn off, by their files @return the name of what comes */
    String move(Server server, String version, Set<String> off) throws IOException {
        Software software = movable(server);
        if (!versions(server, catalog(software), hasWorld(server)).contains(version)) throw new IllegalArgumentException("O servidor não pode ir para a versão " + version + ".");
        String now = server.read(one -> one.version), name = (software.isProxy() ? software.name() : "Minecraft") + " " + version;
        Addons.Move[] move = {null};
        begin(server, new Words("Trocando a versão", "Trocando a versão, da " + now + " para a " + version + ".", "Antes do " + name, "Versão trocada. Se algo não ficou bom, volte ao backup em Backups.", "A versão não foi trocada"), new Work() {
            @Override
            public void prepare(Path opened, Software.Workshop workshop) throws IOException {
                try {
                    move[0] = addons.bring(server, version, off, opened, workshop);
                } catch (IOException e) {
                    throw new IOException("não deu para ver ou baixar do Modrinth: " + e.getMessage(), e);
                }
            }

            @Override
            public void place(Software.Workshop workshop) throws IOException {
                move[0].place(server);
                install(server, software, version, null, workshop, one -> {
                    one.pack = null;
                    one.pinned = "";
                });
                try {
                    addons.recount(server);
                } catch (IOException e) { //only a number on the page
                    System.err.println("Não deu para contar os mods que faltam: " + e.getMessage());
                }
            }
        });
        return name;
    }

    // ---- the modpack

    private static Definition.Pack pack(Server server) {
        Definition.Pack pack = server.read(one -> one.pack);
        if (pack == null) throw new IllegalArgumentException("Este servidor não tem um modpack.");
        return pack;
    }

    JsonObject list(Server server) throws IOException {
        Definition.Pack pack = pack(server);
        JsonObject answer = OwnPacks.isOwn(pack) ? new JsonObject() : modpacks.newer(pack, server.read(one -> one.software), server.read(one -> one.version));
        if (!answer.has("releases")) answer.add("releases", new JsonArray()); //the next one is sent by a person
        if (errors.containsKey(server.id)) answer.addProperty("error", errors.get(server.id));
        return answer;
    }

    JsonObject changes(Server server, String release) throws IOException {
        return modpacks.changes(pack(server), server.read(one -> one.software), release);
    }

    /** Begins and answers at once. @return the name of what comes */
    String begin(Server server, Modpacks.Choice choice) {
        Definition.Pack now = pack(server), next = choice.pack();
        if (!next.project().equals(now.project()) || OwnPacks.isOwn(next) != OwnPacks.isOwn(now)) throw new IllegalArgumentException("Este servidor é de outro modpack.");
        if (next.file().url().equals(now.file().url())) throw new IllegalArgumentException("O servidor já está nesta versão.");
        Modpack.Update[] update = {null};
        begin(server, new Words("Atualizando o modpack", "Atualizando o modpack " + now.title() + ", da versão " + now.version() + " para a " + next.version() + ".", "Antes do modpack " + next.version(),
                "Modpack atualizado. Se algo não ficou bom, volte ao backup em Backups.", "O modpack não foi atualizado"), new Work() {
            @Override
            public void prepare(Path opened, Software.Workshop workshop) throws IOException {
                update[0] = Modpack.prepare(now, next, server.read(one -> one.software), server.read(one -> one.version), opened, workshop, modrinth);
            }

            @Override
            public void place(Software.Workshop workshop) throws IOException {
                Modpack.place(update[0], workshop);
                Modpack.Index index = update[0].index();
                install(server, servers.software(index.software()), index.version(), index.build(), workshop, one -> one.pack = new Definition.Pack(next.project(), next.slug(), next.title(), next.version(), next.file(), next.needed(), index.build()));
                server.missing(update[0].missing());
            }
        });
        return next.title() + " " + next.version();
    }

    // ---- what both do

    /** @param build null for the newest @param more what else changes with it, together */
    void install(Server server, Software software, String version, String build, Software.Workshop workshop, Consumer<Definition> more) throws IOException {
        server.forgetProgress();
        server.say("Instalando " + software.name() + " " + version + ".");
        for (String old : List.of("libraries", "versions")) if (server.folder.has(old)) server.folder.delete(old); //of the program from before, which would only take space
        Software.Installed done = build == null ? software.install(version, workshop) : software.install(version, build, workshop);
        if (done.needs() > 0) servers.javas().pick(done.needs()); //tells now if there is no Java for it
        server.change(one -> {
            one.version = version;
            one.build = done.build();
            one.needs = done.needs();
            one.launch = new ArrayList<>(done.launch());
            more.accept(one);
            if (one.java > 0 && one.java < done.needs()) one.java = 0; //the chosen one no longer serves
            one.undo = "";
        });
    }

    /** Begins and answers at once. */
    private void begin(Server server, Words words, Work work) {
        take(server, words);
        Thread.ofVirtual().name("atualiza-" + server.id).start(() -> work(server, words, work));
    }

    /** Does it before answering. @return why it failed, null if it didn't */
    String now(Server server, Words words, Work work) {
        take(server, words);
        work(server, words, work);
        return errors.get(server.id);
    }

    private void work(Server server, Words words, Work work) {
        try {
            change(server, words, work);
        } finally {
            server.forgetProgress();
            server.release();
            servers.usage().recount(server);
        }
    }

    private void take(Server server, Words words) {
        if (server.read(one -> one.install) != Definition.Install.READY) throw new IllegalArgumentException("O servidor não está instalado.");
        server.hold(words.doing);
        if (addons.isWorking(server) || backups.isMaking(server)) {
            server.release();
            throw new IllegalArgumentException(backups.isMaking(server) ? "Espere o backup que está sendo feito." : "Espere a instalação que está sendo feita.");
        }
        errors.remove(server.id);
    }

    private void change(Server server, Words words, Work work) {
        Software.Workshop workshop = server.workshop();
        Path opened = server.folder.temporary();
        String backup = null;
        try {
            server.say(words.begun);
            work.prepare(opened, workshop);
            server.forgetProgress();
            server.say("Fazendo um backup de como está agora.");
            backups.stamp(server);
            backup = backups.makeHeld(server, words.backup);
            String undo = backup;
            server.change(one -> one.undo = undo);
            work.place(workshop);
            server.say(words.done);
        } catch (IOException | RuntimeException e) {
            if (servers.isClosing()) return; //the next daemon goes back to the backup
            if (!(e instanceof IOException) && !(e instanceof IllegalArgumentException)) e.printStackTrace();
            String why = e instanceof FileSystemException file ? "não deu para mexer em " + Path.of(String.valueOf(file.getOtherFile() == null ? file.getFile() : file.getOtherFile())).getFileName() : String.valueOf(e.getMessage());
            if (!why.endsWith(".")) why += ".";
            if (backup == null || goBack(server, backup)) why = words.failed + ", e nada mudou: " + why;
            else why = words.failed + ", e não deu para voltar sozinho. Restaure em Backups o que se chama “" + words.backup + "”. O motivo: " + why;
            errors.put(server.id, why);
            server.say(why);
        } finally {
            try {
                Folder.erase(opened);
            } catch (IOException e) {
                System.err.println("Sobrou uma pasta temporária: " + e.getMessage());
            }
        }
    }

    private boolean goBack(Server server, String backup) {
        server.forgetProgress();
        try {
            backups.bring(server, backup);
            return true;
        } catch (IOException | RuntimeException e) {
            server.say("O backup não voltou: " + e.getMessage());
            return false;
        }
    }
}
