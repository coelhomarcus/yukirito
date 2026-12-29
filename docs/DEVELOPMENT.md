# Development

It takes [Bun](https://bun.sh) 1.4.5 or newer, Java 25 or newer and a PostgreSQL.

| Folder | What it is |
| --- | --- |
| `daemon` | Java. Installs, starts and watches the servers |
| `panel` | Java. The accounts, the activity and who serves the page |
| `panel/web` | The page: React, React Router and Tailwind CSS, built by Vite |
| `examples/network` | A small network to copy: what a repository with servers looks like |

## Build

The page goes inside the jar of the panel, so it is built first:

```bash
(cd panel/web && bun install && bun run check) && ./mvnw package
```

## Run

The daemon, which keeps the servers in `data` and only listens on this computer:

```bash
DAEMON_TOKEN=any-text-with-32-characters-or-more java -jar daemon/target/daemon.jar
```

The panel, in another terminal, at http://127.0.0.1:8080. The code to create the account is in what it prints:

```bash
DAEMON_TOKEN=any-text-with-32-characters-or-more DATABASE_URL=postgresql://user:password@localhost:5432/yukirito PANEL_MIGRATIONS=panel/migrations java -jar panel/target/panel.jar
```

The daemon uses the Javas it finds installed on the computer. A version of Minecraft that needs one that isn't there is refused.

## The page

```bash
cd panel/web
bun run dev      # reloads as you edit, and asks the panel at http://127.0.0.1:8080, or at the one in PANEL
bun test         # the tests
bun run check    # the tests, the types and the build
bun run preview  # the built page, with the same security policy as the panel
```

- **Addresses** are in `src/address.ts`, and the routes in `src/shell/Shell.tsx`, `src/servers/ServerPage.tsx` and `src/config/Config.tsx`. A new first part of an address also goes in `Assets.java`, which answers it with the page.
- **Styles** are Tailwind classes, next to what they paint. The colors, sizes and movements are in `src/styles.css`, and what more than one piece uses is in `src/ui`.
- **Requests** have their types in `src/api/types.ts`, which follow the routes of `Web.java`.
