package yukirito.panel;

import org.postgresql.ds.PGSimpleDataSource;

import java.nio.file.Path;

/** The panel, a web page. Runs apart from the daemon, so that updating it turns no server off. */
public final class Main {

    private Main() {
    }

    /** @param args "redefinir" removes the accounts, for whoever lost the password or the phone */
    public static void main(String[] args) throws Exception {
        System.setProperty("slf4j.internal.verbosity", "ERROR");
        Assets assets = Assets.load(); //before anything that keeps the program open: without the page, it ends here
        String url = env("DATABASE_URL", null);
        if (!Migrations.update(url, Path.of(env("PANEL_MIGRATIONS", "migrations")), "migrations")) System.exit(1);
        Store store = new Store(source(url));
        if (args.length > 0 && args[0].equals("redefinir")) {
            store.removeAccounts();
            store.log(new Store.Entry(0, 0, "console", "acesso", "Apagou as contas do painel", "", "", "", "local"));
            store.close();
            System.out.println("As contas foram apagadas. Abra o painel: o código para criar outra vai aparecer no log dele.");
            return;
        }
        Accounts accounts = new Accounts(store);
        Daemon daemon = new Daemon(env("DAEMON_URL", "http://127.0.0.1:8090"), env("DAEMON_TOKEN", null));
        int port = Integer.parseInt(env("PANEL_PORT", "8080"));
        Web web = new Web(assets, accounts, store, daemon, env("PANEL_HOST", "127.0.0.1"), port);
        Runtime.getRuntime().addShutdownHook(new Thread(() -> {
            web.stop();
            store.close();
        }));
        System.out.println("Painel aberto na porta " + port + ".");
        accounts.needsSetup();
    }

    private static PGSimpleDataSource source(String url) {
        PGSimpleDataSource source = DatabaseUrl.parse(url);
        source.setApplicationName("yukirito");
        return source;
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
