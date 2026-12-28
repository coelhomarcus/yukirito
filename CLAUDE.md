# yukirito

A manager of Minecraft servers, like Pterodactyl: the panel creates servers, installs their program, and takes care of their console, files, backups and schedules.
Always answer in Brazilian Portuguese. Read README.md before changing anything.

## Parts

- `daemon` (Java, package `yukirito.daemon`): owns the servers. Installs, starts, watches and stops them, and has their files, backups and schedules.
  It keeps everything in its `data` folder and has no database: it brings the servers up even with the panel off.
- `panel` (Java, package `yukirito.panel`): the accounts, the activity and who serves the page. PostgreSQL is only its own. It never touches a server directly:
  it asks the daemon, with the `DAEMON_TOKEN`.
- `panel/web`: the page, in React and TypeScript.

## Language

- Everything that is only for who works on the project is in English: this file, the README and any other documentation, the commits and pull requests, the comments, and the names of files, folders,
  classes, functions, variables, tests and services of Docker.
- Portuguese is only for who uses the panel: the texts of the page, the errors and the messages of the daemon and of the panel, and the addresses of the page. In the documentation, a button, tab or message is quoted as it appears there.
- A migration already applied never changes, not even a comment: `0001_accounts.sql` keeps its two lines in Portuguese, because the panel refuses to start if the file differs from the one it applied.

## Commits

- Semantic commits: `feat:`, `fix:`, `refactor:`, `docs:`, `test:`, `build:` or `chore:`, with an optional scope, as in `feat(daemon): install Paper`.
  The description is in English, short, in lowercase and without a period. One subject per commit.
- Never a co-author, nor a line of the tool that wrote it, in commits or pull requests.
- Commit and push only when asked, or when a plan that the user approved says so. Never force a push.
- This repository is **public**. Never commit secrets, `.env`, IPs, domains, data of players, jars, nor files of the game (textures, fonts, sounds, maps).

## How to work

- Before any change: `git pull --ff-only`. If it refuses, never discard or force anything: tell the user.
- Ask before adding a package, of npm or Maven, or downloading a program for the project.
- Tests: `./mvnw package` for the Java and, in `panel/web`, `npm test` and `npm run build`. Check the page on the computer and at 375 px wide.
- When a request changes in `Web.java`, change `panel/web/src/api/types.ts` with it. No script or style written in the page: the security policy refuses it.
- Every change to the database is a new file in `panel/migrations`. Never edit one that was already applied.
- Stop only the programs you started, by their id. Never `pkill -f`.
- At the end, say what changed, what was tested and what wasn't.

## Servers

- The id of a server has 8 letters or digits, never changes and is never used again. Folders, schedules and activity use the id, and the name is only what people read.
- The folder of a server belongs to it: the daemon never deletes or rewrites what is there when it starts, except the port and what the program needs to start.
- A program is always downloaded from its official source and checked against its hash. A version that doesn't exist is refused, never replaced by another.
- A server never receives the `DAEMON_TOKEN` or anything else of the daemon's environment.
- Every path of a file goes through `Folder`, which refuses `..` and symbolic links. Something new that touches files comes with a test that tries to get out of the folder.
- The console only shows. Nothing is decided by what a server prints, except if it is ready.
- Who is on comes from `Query`, and the lists of players from the files of the game, which only the game writes: the daemon types the command and waits for the file to change.
  A name or a reason that goes in a command is always checked first: it can't become another command.
- An option of the game (`Options`) is written in `server.properties` and kept in `Definition.options` until the next start, because the server writes its old values over the file. A new option goes in `Options.RULES` and in `servers/Game.tsx`.
- Plugins and mods come only from Modrinth, checked against the SHA-512, and nothing goes to the folder before everything needed has arrived. One the catalogue doesn't know is never replaced.
- No containers per server and no access to the Docker socket: it runs beside Dokploy.

## The page

- The layout is that of Pterodactyl (github.com/pterodactyl/panel), 1 to 1, with our own parts and colors: before placing something new, see where Pterodactyl puts it. What is of one server goes in it, the rest in **Administração**,
  and nothing is changed in two places. When in doubt, less on the page.
- There is a single kind of account, without permissions or sub-users.
- Text of the page in Portuguese, short.
- Almost black, with line icons (lucide). The colors are the variables of `src/styles/base.css`, and the buttons, rows and windows are those of `src/ui`. Flat colors, never a gradient.
- Each subject is a `Block`: a round surface without an outline, a step lighter than the page. A `Block` never goes inside another. Inside it everything starts and ends on the same column, `--pad` from the edge.
- What opens to change one thing is a `Modal`: name on top, buttons at the bottom, closes on the X, on Esc and by clicking outside, and on the phone it comes up from the bottom. Its button says exactly what will happen.
- What is clicked is a pill, and the main one (`look="main"`), one per page, is white. What stops or erases something is `look="risky"`. Turning on is green. Erasing a server asks to type its name.
- A number that matters is big, with its name and what explains it. What stands out does so by size and by the three grays of the text, never by bold: no `font-weight` above 500.
- Each program has its mark, in `src/marks/Mark.tsx`, and a server always shows it next to its name. The marks are our own drawings that recall each brand: never copy the official files, which have other licenses. A new program needs a mark of its own.
  They are the only icons with color. What is a file, an action or a part of a server has a line icon that tells it apart (`files/icons.ts`, `log/entries.ts`, `servers/tabs.ts`).
- Nothing ambiguous: whoever never saw the panel has to know what each thing is without guessing. It is always **RAM** or **Memória RAM**, never only "memória", and **Disco** or **Espaço em disco**. A number has its name written next to it, never only an icon, and a field says its unit.
- No bar, stripe or underline glued to the edge of something round: it never fits the corner. What is open or chosen has a light round background, and the state of a server is its dot and its words, in the color of the state. The mark of a server that is off is dimmed.
- How the server appears in the game's list (`src/listing`) is a copy of the game, in its measures: `--dot` is one dot of the game and is always a whole number of pixels, or the letters blur.
  Its font is `macsMinecraft`, under the OFL, never the game's own: keep `letters/OFL.txt` next to it and the credit in the README. It is only for what shows the game, and is where bold is allowed.
- A tab that doesn't serve for a program isn't shown (`tabsOf`, in `servers/tabs.ts`). All the tabs of a Paper fit in one row at 1366 px: one more has to fit too.
- The page takes nothing from outside, except the pictures of Modrinth and the skins of Mojang.
- The address of a server is always `useAddress`, never the domain of the panel: behind Cloudflare the game doesn't get through it.
- A player always shows as `Player`, with the head and the name that open the skin (`src/skin`). The 3D is our own WebGL, without a library. The game's standard skins aren't here, since they are Mojang's.
- In the console, what the daemon says comes from **YUKIRITO**, in capital letters and bold: it is one of the few places where bold is allowed.
- A button with only an icon always has a `title`. Class names are shared by the whole page: before creating one, search the other `.css` files.
