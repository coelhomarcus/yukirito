# yukirito

A manager of Minecraft servers, like Pterodactyl: the panel creates servers, installs their program, and takes care of their console, files, backups and schedules.
Always answer in Brazilian Portuguese. Read README.md before changing anything.

## Parts

- `daemon` (Java, package `yukirito.daemon`): owns the servers. Installs, starts, watches and stops them, and has their files, backups and schedules.
  It keeps everything in its `data` folder and has no database: it brings the servers up even with the panel off.
- `panel` (Java, package `yukirito.panel`): the accounts, the activity and who serves the page. PostgreSQL is only its own. It never touches a server directly:
  it asks the daemon, with the `DAEMON_TOKEN`.
- `panel/web`: the page, in React and TypeScript.

## Commits

- Semantic commits: `feat:`, `fix:`, `refactor:`, `docs:`, `test:`, `build:` or `chore:`, with an optional scope, as in `feat(daemon): instala o Paper`.
  The description is in Portuguese, short, in lowercase and without a period. One subject per commit.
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
- No containers per server and no access to the Docker socket: it runs beside Dokploy.

## The page

- The layout is that of Pterodactyl (github.com/pterodactyl/panel), 1 to 1, with our own parts and colors: before placing something new, see where Pterodactyl puts it. What is of one server goes in it, the rest in **Administração**,
  and nothing is changed in two places. When in doubt, less on the page.
- There is a single kind of account, without permissions or sub-users.
- Text of the page in Portuguese, short. This file and the README are in English.
- Almost black, with line icons (lucide). The colors are the variables of `src/styles/base.css`, and the buttons, rows and windows are those of `src/ui`. Flat colors, never a gradient.
- Each subject is a `Block`: a round surface without an outline, a step lighter than the page. A `Block` never goes inside another. Inside it everything starts and ends on the same column, `--pad` from the edge.
- What opens to change one thing is a `Modal`: name on top, buttons at the bottom, closes on the X, on Esc and by clicking outside, and on the phone it comes up from the bottom. Its button says exactly what will happen.
- What is clicked is a pill, and the main one (`look="main"`), one per page, is white. What stops or erases something is `look="risky"`. Turning on is green. Erasing a server asks to type its name.
- A number that matters is big, with its name and what explains it. What stands out does so by size and by the three grays of the text, never by bold: no `font-weight` above 500.
- A button with only an icon always has a `title`. Class names are shared by the whole page: before creating one, search the other `.css` files.
