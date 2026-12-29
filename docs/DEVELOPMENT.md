# Development

It takes [Bun](https://bun.sh) 1.4.5 or newer, Java 25 or newer and a PostgreSQL.

| Folder | What it is |
| --- | --- |
| `daemon` | Java. Installs, starts and watches the servers |
| `panel/src` | TypeScript, on Bun. The accounts, the activity and who serves the page |
| `panel/web` | The page: React, React Router and Tailwind CSS, built by Vite |
| `examples/network` | A small network to copy: what a repository with servers looks like |

## Build

The daemon, with its tests:

```bash
./mvnw package
```

`yukirito/ticks` is compiled apart, for Java 8, because it runs inside the servers and not in the daemon: it can't use anything of `yukirito.daemon`.

The panel and its page, with their types and tests:

```bash
cd panel
bun install
bun run check
```

## Run

The daemon, which keeps the servers in `data` and only listens on this computer:

```bash
DAEMON_TOKEN=any-text-with-32-characters-or-more java -jar daemon/target/daemon.jar
```

The panel, in another terminal, at http://127.0.0.1:8080. It needs the page built, and starts again as you edit it. The code to create the account is in what it prints:

```bash
cd panel
DAEMON_TOKEN=any-text-with-32-characters-or-more DATABASE_URL=postgresql://user:password@localhost:5432/yukirito bun run panel
```

The daemon uses the Javas it finds installed on the computer. A version of Minecraft that needs one that isn't there is refused.

## The page

```bash
cd panel
bun run dev      # reloads as you edit, and asks the panel at http://127.0.0.1:8080, or at the one in PANEL
bun test         # the tests, some of them of the built page
bun run check    # the types, the build and the tests
bun run preview  # the built page, with the same security policy as the panel
```

The files below are in `panel/web`.

- **Addresses** are in `src/address.ts`, and the routes in `src/shell/Shell.tsx`, `src/servers/ServerPage.tsx` and `src/config/Config.tsx`. A new first part of an address also goes in `panel/src/page.ts`, which answers it with the page.
- **Styles** are Tailwind classes, next to what they paint. The colors, sizes and movements are in `src/styles.css`, and what more than one piece uses is in `src/ui`.
- **Requests** have their types in `src/api/types.ts`, which the panel uses too: a route that is missing in `panel/src/routes.ts` doesn't compile.

## The panel

| File in `panel/src` | What is in it |
| --- | --- |
| `main.ts` | The variables, and what starts |
| `web.ts` | The HTTP: who can ask, the files that pass through and the page |
| `routes.ts` | What each request does, and what is written in the activity |
| `accounts.ts` | The first account, the login and the sessions, with `passwords.ts`, `totp.ts` and `attempts.ts` |
| `store.ts` | The tables, with `database.ts` and `migrations.ts` |
| `daemon.ts` | Asks the daemon |
| `page.ts` | The built page and its security policy |
