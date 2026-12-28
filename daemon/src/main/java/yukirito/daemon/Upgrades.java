package yukirito.daemon;

import com.google.gson.JsonObject;

import java.io.IOException;
import java.nio.file.FileSystemException;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/** Takes a server to a newer version of its modpack. It has a backup of just before, and goes back to it by itself if anything fails. */
final class Upgrades {

    private static final String DOING = "Atualizando o modpack";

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

    private static Definition.Pack pack(Server server) {
        Definition.Pack pack = server.read(one -> one.pack);
        if (pack == null) throw new IllegalArgumentException("Este servidor não tem um modpack.");
        return pack;
    }

    JsonObject list(Server server) throws IOException {
        JsonObject answer = modpacks.newer(pack(server), server.read(one -> one.software), server.read(one -> one.version));
        if (errors.containsKey(server.id)) answer.addProperty("error", errors.get(server.id));
        return answer;
    }

    /** Begins and answers at once. @return the name of what comes */
    String begin(Server server, Modpacks.Choice choice) {
        Definition.Pack now = pack(server), next = choice.pack();
        if (!next.project().equals(now.project())) throw new IllegalArgumentException("Este servidor é de outro modpack.");
        if (next.file().url().equals(now.file().url())) throw new IllegalArgumentException("O servidor já está nesta versão.");
        if (server.read(one -> one.install) != Definition.Install.READY) throw new IllegalArgumentException("O servidor não está instalado.");
        server.hold(DOING);
        if (addons.isWorking(server) || backups.isMaking(server)) {
            server.release();
            throw new IllegalArgumentException(backups.isMaking(server) ? "Espere o backup que está sendo feito." : "Espere a instalação que está sendo feita.");
        }
        errors.remove(server.id);
        Thread.ofVirtual().name("atualiza-" + server.id).start(() -> {
            try {
                upgrade(server, now, next);
            } finally {
                server.forgetProgress();
                server.release();
                servers.usage().recount(server);
            }
        });
        return next.title() + " " + next.version();
    }

    private void upgrade(Server server, Definition.Pack now, Definition.Pack next) {
        Software.Workshop workshop = server.workshop();
        Path opened = server.folder.temporary();
        String backup = null;
        try {
            server.say("Atualizando o modpack " + now.title() + ", da versão " + now.version() + " para a " + next.version() + ".");
            Modpack.Update update = Modpack.prepare(now, next, server.read(one -> one.software), server.read(one -> one.version), opened, workshop, modrinth);
            server.forgetProgress();
            server.say("Fazendo um backup de como está agora.");
            backups.stamp(server);
            backup = backups.makeHeld(server, "Antes do modpack " + next.version());
            String undo = backup;
            server.change(one -> one.undo = undo);
            Modpack.place(update, workshop);
            Modpack.Index index = update.index();
            Software software = servers.software(index.software());
            server.say("Instalando " + software.name() + " " + index.version() + ".");
            if (server.folder.has("libraries")) server.folder.delete("libraries"); //of the program from before, which would only take space
            Software.Installed done = software.install(index.version(), index.build(), workshop);
            if (done.needs() > 0) servers.javas().pick(done.needs()); //tells now if there is no Java for it
            server.change(one -> {
                one.version = index.version();
                one.build = done.build();
                one.needs = done.needs();
                one.launch = new ArrayList<>(done.launch());
                if (one.java > 0 && one.java < done.needs()) one.java = 0; //the chosen one no longer serves
                one.pack = new Definition.Pack(next.project(), next.slug(), next.title(), next.version(), next.file(), next.needed(), index.build());
                one.undo = "";
            });
            server.missing(update.missing());
            server.say("Modpack atualizado. Se algo não ficou bom, volte ao backup em Backups.");
        } catch (IOException | RuntimeException e) {
            if (servers.isClosing()) return; //the next daemon goes back to the backup
            if (!(e instanceof IOException) && !(e instanceof IllegalArgumentException)) e.printStackTrace();
            String why = e instanceof FileSystemException file ? "não deu para mexer em " + Path.of(String.valueOf(file.getOtherFile() == null ? file.getFile() : file.getOtherFile())).getFileName() : String.valueOf(e.getMessage());
            if (!why.endsWith(".")) why += ".";
            if (backup == null || goBack(server, backup)) why = "O modpack não foi atualizado, e nada mudou: " + why;
            else why = "O modpack não foi atualizado, e não deu para voltar sozinho. Restaure em Backups o que se chama “Antes do modpack " + next.version() + "”. O motivo: " + why;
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
            if (server.read(one -> one.undo.isEmpty())) return true; //it had not touched anything yet
            backups.bring(server, backup);
            return true;
        } catch (IOException | RuntimeException e) {
            server.say("O backup não voltou: " + e.getMessage());
            return false;
        }
    }
}
