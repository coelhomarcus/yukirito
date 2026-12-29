package yukirito.daemon;

import java.io.IOException;
import java.nio.file.Path;

/** Takes care of the servers of this machine. The panel tells it what to do, and may be off: what was on stays on. */
public final class Main {

    private Main() {
    }

    public static void main(String[] args) throws IOException {
        int port = Integer.parseInt(env("DAEMON_PORT", "8090"));
        Ports ports = new Ports(env("PORTS", "25565-25600"), port);
        Javas javas = Javas.ofMachine();
        Downloads downloads = new Downloads(env("CONTACT", ""));
        String token = env("DAEMON_TOKEN", null);
        if (token.length() < 32) {
            System.err.println("O DAEMON_TOKEN precisa ter pelo menos 32 letras.");
            System.exit(1);
        }
        Address address = address(env("ADDRESS", ""));
        Servers servers = new Servers(Path.of(env("DATA", "data")), ports, javas, downloads, Software.all(downloads), Memory.all());
        Backups backups = new Backups(servers);
        Agenda agenda = new Agenda(servers, backups);
        Modrinth modrinth = new Modrinth(downloads);
        Addons addons = new Addons(servers, modrinth);
        Modpacks modpacks = new Modpacks(modrinth);
        backups.recover();
        Upgrades upgrades = new Upgrades(servers, backups, addons, modpacks, modrinth);
        GitHub github = new GitHub(servers.data());
        Projects projects = new Projects(servers, backups, upgrades, github);
        Api api = new Api(servers, backups, agenda, addons, modpacks, upgrades, new PlayerPack(servers, addons, modrinth), projects, github, address, env("DAEMON_HOST", "127.0.0.1"), port, token);
        servers.start();
        agenda.start();
        projects.start();
        addons.start();
        address.start();
        Runtime.getRuntime().addShutdownHook(new Thread(() -> {
            System.out.println("Desligando os servidores...");
            api.stop();
            try {
                servers.close();
            } catch (InterruptedException ignored) {
            }
        }));
        System.out.println("Daemon na porta " + port + ", com " + servers.all().size() + " servidores, as portas " + ports + " e os Javas " + String.join(", ", java.util.stream.StreamSupport.stream(javas.all().spliterator(), false).map(String::valueOf).toList()) + ".");
        if (!Identity.ACTIVE) System.out.println("Aqui os servidores não ficam isolados uns dos outros: isso só existe na imagem do daemon, em Linux.");
    }

    private static Address address(String chosen) {
        try {
            return new Address(chosen);
        } catch (IllegalArgumentException e) {
            System.err.println(e.getMessage());
            System.exit(1);
            return null;
        }
    }

    private static String env(String name, String normal) {
        String value = System.getenv(name);
        if (value != null && !value.isBlank()) return value.strip();
        if (normal == null) {
            System.err.println("Falta a variável " + name + ".");
            System.exit(1);
        }
        return normal;
    }
}
