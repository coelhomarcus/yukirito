# yukirito

A manager of Minecraft servers. In the panel you create a server, choose the program and the version, and it installs, starts and watches it, with the console, the players,
the options of the game, the plugins and mods, the files, the backups and the schedules of each one. The layout follows [Pterodactyl](https://github.com/pterodactyl/panel); the code is its own.

It is made for one person: a single kind of account, no sub-users, and the servers are ordinary processes, without a container for each one.

## How it works

| Part | What it does | What it keeps |
| --- | --- | --- |
| `daemon` | installs, starts, watches and stops the servers | everything in its `data` folder. No database |
| `panel` | the accounts, the activity and the page | a PostgreSQL |

They are separate on purpose. The panel asks the daemon for everything, with a password only the two know (`DAEMON_TOKEN`), and the servers stay on with the panel off.
Updating the panel disconnects nobody; updating the daemon restarts the servers.

### Programs

| Program | From | Checked with |
| --- | --- | --- |
| Paper, Velocity | PaperMC | SHA-256 |
| Purpur | PurpurMC | MD5, the only one it publishes |
| Vanilla | Mojang | SHA-1 |
| Fabric | FabricMC | size and if the file opens, since it publishes no hash |
| Forge, NeoForge | their own installers | SHA-1 or SHA-256 |
| Jar próprio | you, sending a `server.jar` in **Arquivos** | |

The version of Minecraft decides the Java, among 8, 17, 21 and 25. Another one can be chosen in **Inicialização**.

### Each server

- **Address.** Each one has a port, the first free one in `PORTS`. Players use the IP of the machine, which the daemon finds out by itself, and not the domain of the panel: one that goes through Cloudflare
  only lets pages in. To use a name, point another one at the IP, with the cloud off, and put it in `ADDRESS`. With **Só o proxy** it only listens inside the daemon, to stay behind a proxy such as Velocity.
- **Memory.** Java uses more than its `-Xmx`, so each server reserves 25% more (at least 512 MB, or 256 MB on Java 8). One that doesn't fit in what is left isn't started.
- **Minecraft** has how the server appears in the game's list, drawn as the game does it: the message with its colors and the icon, which can be any picture and is converted to the PNG of 64 by 64
  that the game asks for. Below it, the options of the game (most players, difficulty, whitelist and so on), which are lines of its `server.properties`. Difficulty, game mode and whitelist
  count right away, the others at the next start. The rest of the file is edited in **Arquivos**.
- **Jogadores** shows who is on, by the query protocol of the game, and changes the operators, the whitelist and the banned by its commands, so the server has to be on.
  Each one has the head of their skin, and the name opens it in 3D. The skin is that of the Mojang account with the name.
  The daemon turns `enable-query` on for this. It answers in UDP, which the compose doesn't publish: running the daemon by hand, close the UDP of `PORTS` in the firewall.
- **Plugins** (Paper, Purpur, Velocity) or **Mods** (Fabric, Forge, NeoForge) searches [Modrinth](https://modrinth.com) for what works on that version, installs it with what it needs, updates and removes it.
  Each file is checked with the SHA-512 it publishes. What isn't there is sent in **Arquivos**, to the `plugins` or `mods` folder. The pictures come straight from Modrinth to your browser, and the skins from Mojang.
- **If it crashes**, it starts again up to three times, waiting longer each time, and then stops and says why. One stopped on purpose, even by `stop` in the console, stays off.
- **Backups** are a zip of the whole folder, made with the server on. The oldest one leaves when there are more than 10, except the locked ones. They are on the same
  machine: download one from time to time.
- **Erasing** a server erases its files and its backups, and asks to type its name.

### Safety

In the daemon's image, each server runs as its own user of the system, without any privilege, and its folder is closed to the others: a plugin can't read
the files of another server, nor the daemon's password. **This only exists on Linux, in the image.** On a Mac or running by hand, all the servers run as you.

It isn't as strong as a container for each server: they share the network, the processor and the daemon's memory limit. Only install plugins and mods you trust.

## On a VPS, with Dokploy

Two **Docker Compose** services from this repository. To Dokploy they are like any other: nothing is created outside of it, and there is no access to the Docker socket.

### 1. The daemon

1. Create a **Docker Compose** service (not Stack) with this repository and the file `docker-compose.daemon.yml`.
2. In Environment:

   | Variable | What it is |
   | --- | --- |
   | `DAEMON_TOKEN` | the password between the two, with 32 characters or more: `openssl rand -hex 32` |
   | `MEMORY` | the most all the servers can use together, like `6g`. Leave at least 2 GB for the system, Dokploy and your other projects: see what is free with `free -h` |
   | `PORTS` | optional, `25565-25600`. None of them can be in use by something else |
   | `CONTACT` | optional, the address of the panel. It is how the daemon says who it is when downloading, which PaperMC asks for |
   | `ADDRESS` | optional, what the players type instead of the IP, like `play.example.com`. Without it, the daemon asks Cloudflare or Amazon for the IP that the machine shows to the internet |
   | `DATA_FOLDER` | optional, `/opt/yukirito`. The folder of the VPS with the servers, their worlds and backups |

3. Turn **Auto Deploy off**: a deploy of the daemon restarts the servers, so choose when. They have 90 seconds to save the worlds.
4. Open the ports of `PORTS` (TCP) in the VPS firewall, and deploy.

Erasing the service in Dokploy doesn't erase the worlds: they are in `DATA_FOLDER`. Put this folder in the backup of your VPS.

### 2. The panel

1. Create another **Docker Compose** service, with the file `docker-compose.panel.yml`. The daemon has to be up first, since it creates the network between the two.
2. In Environment, set the same `DAEMON_TOKEN` and `DATABASE_URL`, like `postgresql://user:password@server:5432/yukirito`. It can be a PostgreSQL created in Dokploy.
   Symbols in the password are encoded: `@` becomes `%40`.
3. In Domains, point your domain to the `panel` service, port 8080, with HTTPS. Without HTTPS it doesn't open.
4. Deploy, open the domain and create your account right away, with the code that is in the service's logs. This one can have Auto Deploy, with `panel/**` and
   `docker-compose.panel.yml` in Watch Paths.

Lost the password or the phone? In the terminal of the panel's container: `java -jar panel.jar redefinir`. It erases the accounts, and the logs show a new code.

Without Dokploy the same files work with `docker compose -f docker-compose.daemon.yml up -d`: create the network with `docker network create dokploy-network`, and put a
proxy with HTTPS in front of the panel.

## On your computer

It takes Java 25 or newer, Node 24 and a PostgreSQL.

```bash
(cd panel/web && npm ci && npm run build) && ./mvnw package
```

The daemon, which keeps the servers in `data` and only listens on this computer:

```bash
DAEMON_TOKEN=any-text-with-32-characters-or-more java -jar daemon/target/daemon.jar
```

The panel, in another terminal, at http://127.0.0.1:8080:

```bash
DAEMON_TOKEN=any-text-with-32-characters-or-more DATABASE_URL=postgresql://user:password@localhost:5432/yukirito PANEL_MIGRATIONS=panel/migrations java -jar panel/target/panel.jar
```

The daemon uses the Javas it finds installed on the computer. A version of Minecraft that needs one that isn't there is refused.

## Data

```
data/servers/<id>.json   the name, the program, the memory, the port and the schedules
data/files/<id>/         the folder of the server
data/backups/<id>/       its backups
data/logs/<id>.log       the last lines of its console
```

The tables of the panel are in `panel/migrations`, and are applied when it starts. It only has the accounts and the activity: with the database lost, create the account
again and the servers are all there.

Minecraft is of Mojang. Turning a server on takes accepting [its EULA](https://aka.ms/MinecraftEULA), and this project has nothing to do with Mojang or Microsoft.

## Credits

- The letters of the preview of the server list are [macsMinecraft](https://github.com/macimas-fonts/macsMinecraft), by macimas, a recreation of the game's font under the
  [SIL Open Font License 1.1](panel/web/src/listing/letters/OFL.txt). The font of the game itself isn't here, since Mojang doesn't allow it to be distributed.
- The rest of the page uses [DM Sans](https://github.com/googlefonts/dm-fonts), under the same license, and the icons of [Lucide](https://lucide.dev).
