# Yukirito

A manager of Minecraft servers: the panel creates servers, installs their program, and takes care of their console, files, backups and schedules.
Always answer in Brazilian Portuguese. Read README.md and docs/SERVERS.md before changing anything.

## Parts

- `daemon` (Java, package `yukirito.daemon`): owns the servers. Installs, starts, watches and stops them, and has their files, backups and schedules.
  It keeps everything in its `data` folder and has no database: it brings the servers up even with the panel off.
- `panel/src` (TypeScript, on Bun): the accounts, the activity and who serves the page. PostgreSQL is only its own. It never touches a server directly:
  it asks the daemon, with the `DAEMON_TOKEN`. It has no packages, only what comes with Bun: those of `panel/package.json` are of the page, and don't go in its image.
- `panel/web`: the page, in React, TypeScript, React Router and Tailwind CSS. Node isn't used.
- `examples/network`: a network that people copy to create servers from a repository. A test reads it, so it always follows the format.

## Language

- Everything that is only for who works on the project is in English: this file, the README, the guides in `docs` and any other documentation, the commits and pull requests, the comments, and the names of files, folders,
  classes, functions, variables, tests and services of Docker.
- Portuguese is only for who uses the panel: the texts of the page, the errors and the messages of the daemon and of the panel, and the addresses of the page. In the documentation, a button, tab or message is quoted as it appears there.
- A migration already applied never changes, not even a comment: `0001_accounts.sql` keeps its two lines in Portuguese, because the panel refuses to start if the file differs from the one it applied.

- The README is short: what the project is, what it does and where to go next. The details are in the guides: `docs/SERVERS.md` (how the servers work), `docs/GITHUB.md` (servers from a repository), `docs/DEPLOY.md` and `docs/DEVELOPMENT.md`. A new variable also goes in `.env.example`.
- The documentation speaks of this project by itself: never compare it with other panels, nor say what inspired it.

## Commits

- Semantic commits: `feat:`, `fix:`, `refactor:`, `docs:`, `test:`, `build:` or `chore:`, with an optional scope, as in `feat(daemon): install Paper`.
  The description is in English, short, in lowercase and without a period. One subject per commit.
- Never a co-author, nor a line of the tool that wrote it, in commits or pull requests.
- Commit and push only when asked, or when a plan that the user approved says so. Never force a push.
- This repository is **public**. Never commit secrets, `.env`, IPs, domains, data of players, jars, nor files of the game (textures, fonts, sounds, maps).

## How to work

- Before any change: `git pull --ff-only`. If it refuses, never discard or force anything: tell the user.
- Ask before adding a package, of the page or of Maven, or downloading a program for the project.
- Tests: `./mvnw package` for the daemon and, in `panel`, `bun run check`. Check the page on the computer and at 375 px wide.
- Each request is in `Calls`, in `panel/web/src/api/types.ts`, and in `routes`, in `panel/src/routes.ts`: with one of them missing it doesn't compile. The types don't check what arrives: what the panel itself reads from a request goes through `Asked`. No script or style written in the page: the security policy refuses it.
- Every change to the database is a new file in `panel/migrations`. Never edit one that was already applied.
- A file that passes through the panel is never kept in its memory, and its answer always says the size, or a download that was cut looks whole: that is why `web.ts` uses `node:http` and not `Bun.serve`, which leaves the size out.
- The passwords, the sessions and the codes in the database came from before the panel was in TypeScript: another way of keeping them has to accept the ones that are there.
- Stop only the programs you started, by their id. Never `pkill -f`.
- At the end, say what changed, what was tested and what wasn't.

## Servers

- The id of a server has 8 letters or digits, never changes and is never used again. Folders, schedules and activity use the id, and the name is only what people read.
- The folder of a server belongs to it: the daemon never deletes or rewrites what is there when it starts, except the port and what the program needs to start.
- A program is always downloaded from its official source and checked against its hash. A version that doesn't exist is refused, never replaced by another.
- A server never receives the `DAEMON_TOKEN` or anything else of the daemon's environment.
- Every path of a file goes through `Folder`, which refuses `..` and symbolic links. Something new that touches files comes with a test that tries to get out of the folder.
- The console only shows. Nothing is decided by what a server prints, except if it is ready. The reason of a crash (`Causes`) is read from there, but it only suggests: what solves it (`Fix`) is done when the person presses the button.
- The TPS comes from `yukirito.ticks.Reader`, which runs inside the server as a `-javaagent`, only reads, and is compiled for Java 8. Its line begins with `Ticks.MARK` and `Unit` takes it out before the console: a plugin can print the same, so it is only a number to show, and nothing is decided by it. The daemon writes `enable-jmx-monitoring` in `server.properties` for this.
- Stopping or restarting with a warning is `Countdown`, for the button and for the agenda. It ends when the server stops by any other way, and until then it can be cancelled.
- Who is on comes from `Query`, and the lists of players from the files of the game, which only the game writes: the daemon types the command and waits for the file to change.
  A name or a reason that goes in a command is always checked first: it can't become another command.
- An option of the game (`Options`) is written in `server.properties` and kept in `Definition.options` until the next start, because the server writes its old values over the file. A new option goes in `Options.RULES` in `config/Game.tsx` and in the `has` of its part, in `servers/tabs.ts`.
- **Configurar**, in a plugin, opens what `Descriptor` found by the name written inside its .jar, which is somebody else's text: it is only compared with the folders that exist, never used as a path.
- Plugins, mods and datapacks come only from Modrinth, checked against the SHA-512, and nothing goes to the folder before everything needed has arrived. One the catalogue doesn't know is never replaced.
- A modpack (`Modpack`) is a list written by anyone: a path that leaves the folder, a site out of `HOSTS` or a file without a SHA-512 refuses it whole. Only the sum decides if a file is right, since the sizes in the lists are often wrong.
- Another version of the program, or of a modpack (`Upgrades`), only touches the server after everything came and a backup was made, whose name stays in `undo` until it ends: a daemon that starts and finds one goes back to it. What isn't as the modpack brought it belongs to the person, and stays. A world is never touched, except its `datapacks`.
- What becomes of a plugin or mod in another version (`Addons.fates`) is only what its author says on Modrinth. One that doesn't work there is turned off, with `.disabled` at the end of its name, never erased, and one that nobody knows stays on: the person decides both before it begins. A server with a world never goes to an older version.
- The datapacks are the same `Addons` with another `Modrinth.Place`, inside the main world (`Worlds.main`), asked with `data` in the request.
- A UDP port of `PORTS` is open to everyone. The query of the game says who is on, so it is always in one of `Ports.hidden`.
- The webhook of Discord (`Notices`) never goes to the page, to a log nor to a server. A notice is only for what needs the person: never for what went well or solved itself.
- A plugin or mod is off by the `.disabled` at the end of its name, and nowhere else (`Addons.isOff`). One that is off stays that way when it is updated, and doesn't count for what is missing.
- A modpack that somebody sent (`OwnPacks`) is one like the others, whose address is `own:<id>` instead of a site: it goes through the same `Modpack.read`, and its file only leaves when no server and no backup has it.
- What who plays has to install (`PlayerPack`) is made when asked and never kept. It is always the exact file that the server has, by its SHA-1. What the author of the modpack put for the players goes whole, and the person decides about the rest.
- The resource pack (`Textures`) is only a link: the daemon never serves it. An address that the players can't reach is refused before anything is asked to it.
- What a mod is and needs is read from its .jar, in `Needs`, for the program that will run it. When in doubt it is taken as nothing: a warning that isn't true is worse than a missing one.
  Everything arrives in a temporary folder first, and the program goes in after it, from its official source, in the build that the list asks for (`Definition.Pack.build`).
  The authors say that almost everything goes to the server: what the page of each mod says doesn't work there is left out, except what another mod needs (`Needs`), and the console says what was left out.
- What comes in a server from another place (`Imports`) only suggests: the RAM, the options of Java, the accounts, the operators and the ports never count without the person choosing them, and both the page (`home/steps.ts`) and the daemon refuse when one is missing.
  Its program is only recognized by its files (`Detected`), which are read and never run, and what isn't certain is asked. The program itself never comes: it is downloaded again, in the same build if the person wants (`Definition.pinned`).
- An exported server (`Exports`) is the whole folder and `yukirito-server.json`, which anyone may have written: `Exports.read` checks everything in it, and it only suggests, as the rest of an import. What is new in `Definition` and should go with a server goes in `tell`, in `read` and in a choice of the page. The variables only go if the person asks, because they may have passwords. A Velocity and a jar of one's own are only imported from one of these.
- An upload goes on from what already arrived, which only the daemon knows (`Transfers.arrived`). No request of the page may be bigger than a piece or wait for a long job, because of what may be in front of the panel.
- A repository (`Projects`) is written by anyone: `Manifest` refuses a field it doesn't know, and nothing in it leads out of the folder of the server. A new field goes in `Manifest`, `docs/yukirito.schema.json` and `docs/GITHUB.md` together.
  The daemon only reads GitHub, never writes there, and its key and tokens never go to the page, to a server, nor to where a download is redirected.
- An update from a repository only happens when the person presses the button, and only stops the servers that change. What isn't as the repository brought it (`Placed`, `Merge`) belongs to the person: it stays, or the window asks. A server that left the file is never erased.
- Whatever changes a file of a server for a person calls `Server.settle` before (`HANDS`, in `Api`), or their change is taken for one of the program.
- A new server has a daily backup in its schedules, unless the person turns it off.
- No containers per server and no access to the Docker socket: it runs beside Dokploy.

## The page

- What is of one server goes in it, the rest in **Administração**,
  and nothing is changed in two places. When in doubt, less on the page.
- A server has the same header on all of its tabs (`servers/Header.tsx`): its mark, its name, how it is, who is playing, its address and the buttons that turn it on and off. Only the buttons that work now are there: never a disabled **Ligar**. Nothing in the header is repeated below it.
- The tabs are what one does with a server: **Console**, **Jogadores**, **Plugins**, **Datapacks**, **Arquivos**, **Backups**, **Agenda** and **Configurações**. What is configured is never a tab of its own: it is a part of **Configurações** (`src/config`, `servers/tabs.ts`), in the menu
  on the side (`SideLink`, which the groups of **Jogadores** use too), with a line that says what is in it and its settings in `has`, which its search finds. A part is a single column of blocks.
- Whatever stops a server with people in it asks first, by `askLeave` (`servers/Leave.tsx`). How many are playing comes from `servers/playing.ts`, and one that didn't answer is never said to be empty.
- The list of servers is in groups: the networks, and then the others, those that are on first. A row only has what is needed to choose: the name, the program, the address, who is playing and the RAM of one that is on, and the button of one that is off.
- A network (`home/networks.ts`) is a proxy with what came from the same repository and with the servers of this machine that its `velocity.toml` leads to (`Properties.behind`). Nobody says that it is one: it is only what is seen in the files, and nothing is kept.
  It is a single card in the list (`NetworkCard`), which opens to show each server in a line, and the browser remembers if it was open. The card says who isn't well by its name, and its buttons are for all of them.
- What comes from GitHub (`src/github`) is created in `/github`, and followed in **Administração**, **GitHub**. The list of servers says that there is a new version and, in the card of a network, opens the same window (`Update`).
- Creating a server goes in steps, from what the person wants (`home/kinds.ts`) to the address to give to the players. Nobody has to know the name of a program to choose: a new program goes in one of the kinds, which are in groups (`GROUPS`): one that begins empty, or one that somebody already made. Choosing one already goes on. A kind with `to` leads to a page of its own instead, as the modpacks do, which opens the same window with `openPack`, or `openSentPack` for one of the person's own.
- The catalogue of plugins and mods (`src/addons`) has its filters on the side, on the phone in a window, and everything chosen is in the address (`filters.ts`). Its categories have their names in Portuguese there: a new one of Modrinth only shows after it goes in `CATEGORIES`. Each one that is found opens a page of its own, with its description, versions and pictures.
  A description is Markdown with HTML, written by anyone: `markdown.ts` turns it into data that React draws, and nothing of it is ever put in the page as HTML. Its links only lead to sites, and its pictures only come from Modrinth.
  The search and the page of a project are the same for a server and for the modpacks (`/modpacks`, in `src/modpacks`): what they share is in `Catalogue.tsx` and `Sheet.tsx`. The categories of the modpacks are in `PACKS`.
- Nothing is updated without showing what changed first (`addons/Update.tsx`): the news of every version between the one that is here and the new one, as the author wrote them.
- **Jogadores** shows each person once, with everything they are: who is in a list has a tag, and the lists are groups on the side (`players/groups.ts`).
- A time of the agenda is always in words (`said`, in `agenda/plan.ts`), and the cron itself only when there are no short words for it.
- In the top bar each place has its name written, and on the phone only the icon. What is of the account is behind its letter.
- Addresses are paths, never with a `#`, and in Portuguese: `/servidor/<id>/arquivos`. They are made by `serverPath` and the names in `src/address.ts`, read by React Router's `Routes`, and opened by `Link` or `useNavigate`.
  Every one opens by itself when reloaded: a new first part also goes in `nameOf`, in `panel/src/page.ts`. An address that changes keeps leading to the new one.
- Styles are Tailwind classes, written where they are used. What more than one place uses is a piece of `src/ui` or a name in `src/ui/looks.ts`, never a new class in CSS. `src/styles.css` only has the theme, the base of the page and what classes can't reach: the
  list of a `select` and the elements that CodeMirror writes. Colors, corners and sizes of text come from the theme, and `max-md` is the phone.
- There is a single kind of account, without permissions or sub-users. Its sessions are shown in **Conta** by a number of their own: neither the token nor its hash goes to the page.
- Text of the page in Portuguese, short.
- An effect that calls `scrollIntoView` goes in braces: new browsers answer a promise, and React takes what an effect returns for what undoes it.
- The commands that Tab completes are written in `servers/commands.ts`, with the version each one came in.
- Almost black, with line icons (lucide). The colors are those of the theme, in `src/styles.css`, and the buttons, rows and windows are those of `src/ui`. Flat colors, never a gradient.
- Each subject is a `Block`: a round surface without an outline, a step lighter than the page. A `Block` never goes inside another. Inside it everything starts and ends on the same column, `pad` from the edge.
- What opens to change one thing is a `Modal`: name on top, buttons at the bottom, closes on the X, on Esc and by clicking outside, and on the phone it comes up from the bottom. Its button says exactly what will happen.
- What is clicked is a pill, and the main one (`look="main"`), one per page, is white. What stops or erases something is `look="risky"`. Turning on is green. Erasing a server asks to type its name.
- A number that matters is big, with its name and what explains it. What stands out does so by size and by the three grays of the text, never by bold: no `font-weight` above 500.
- Each program has its mark, in `src/marks/Mark.tsx`, and a server always shows it next to its name. The marks are our own drawings that recall each brand: never copy the official files, which have other licenses. A new program needs a mark of its own.
  Only they and the files have icons with color. An action or a part of a server has a line icon that tells it apart (`log/entries.ts`, `servers/tabs.ts`).
- The icon of a file or a folder is always `FileIcon`, from Material Icon Theme (MIT): keep `files/material-icons-LICENSE.txt` and the credit in the README. Which one each name has is in `files/icons.ts`, and a new one also goes in the list of `FileIcon.tsx`: only those go to the page.
- **Arquivos** is a code editor, with the width and margins of every page, down to the end of the screen: the page doesn't roll, only the list and the text do. The list and the tabs are `card`, like a `Block`, and the text is `back`. It has the tree on the side (`Tree.tsx`), the open files in tabs (`Tabs.tsx`) and the one in front (`Opened.tsx`), and on the phone the tree or the file, one at a time. What is open is in `work.ts` and what was typed in `drafts.ts`, which nothing loses without asking.
  What isn't saved has a yellow dot everywhere it shows: in its tab, in the tree, also through a closed folder, and at the bottom, in words. What can be done with a file is in its menu, the same from the right button and from its three dots.
- Nothing ambiguous: whoever never saw the panel has to know what each thing is without guessing. It is always **RAM** or **Memória RAM**, never only "memória", and **Disco** or **Espaço em disco**. A number has its name written next to it, never only an icon, and a field says its unit.
- The scrollbar of the page lies over its margin: it never pushes the page nor keeps an empty place on the side. That is the `width` of the `body`, in `src/styles.css`: no `scrollbar-gutter`.
- No bar, stripe or underline glued to the edge of something round: it never fits the corner. What is open or chosen has a light round background, and the state of a server is its dot and its words, in the color of the state. The mark of a server that is off is dimmed.
- How the server appears in the game's list (`src/listing`) is a copy of the game, in its measures: there `--spacing` is one dot of the game and is always a whole number of pixels, or the letters blur.
  Its font is `macsMinecraft`, under the OFL, never the game's own: keep `letters/OFL.txt` next to it and the credit in the README. It is only for what shows the game, and is where bold is allowed.
- A tab that doesn't serve for a program isn't shown (`tabsOf`, in `servers/tabs.ts`). All the tabs of a Paper fit in one row, with their icons, at 1366 px. On the phone they are a button with the open one.
- The page takes nothing from outside, except the pictures of Modrinth and the skins of Mojang.
- The address of a server is always `useAddress`, never the domain of the panel: behind Cloudflare the game doesn't get through it.
- A player always shows as `Player`, with the head and the name that open the skin (`src/skin`). The 3D is our own WebGL, without a library. The game's standard skins aren't here, since they are Mojang's.
- In the console, what the daemon says comes from **YUKIRITO**, in capital letters and bold: it is one of the few places where bold is allowed.
- A button with only an icon always has a `title`.
