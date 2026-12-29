# How the servers work

| Part | What it does | What it keeps |
| --- | --- | --- |
| `daemon` | installs, starts, watches and stops the servers | everything in its `data` folder. No database |
| `panel` | the accounts, the activity and the page | a PostgreSQL |

They are separate on purpose. The panel asks the daemon for everything, with a password only the two know (`DAEMON_TOKEN`), and the servers stay on with the panel off. Updating the panel disconnects nobody, and updating the daemon restarts the servers.

## Programs

| Program | From | Checked with |
| --- | --- | --- |
| Paper, Velocity | PaperMC | SHA-256 |
| Purpur | PurpurMC | MD5, the only one it publishes |
| Vanilla | Mojang | SHA-1 |
| Fabric | FabricMC | size and if the file opens, since it publishes no hash |
| Forge, NeoForge | their own installers | SHA-1 or SHA-256 |
| Jar próprio | you, sending a `server.jar` in **Arquivos** | |

The version of Minecraft decides the Java, among 8, 17, 21 and 25. Another one can be chosen in **Configurações**, in **Programa**.

### Another version

**Configurações**, **Programa**, **Trocar a versão** takes the server to another version of the same program. The server has to be off. The window says what happens to each plugin or mod, by what its author says on Modrinth:

- **Works there already**: stays as it is.
- **Has another version for it**: is updated together, with what it needs. One that is still being tested says so.
- **Has no version for it**: is turned off, unless you choose to leave it on. It stays in the folder with `.disabled` at the end of its name, and its settings stay too. To turn it on again, use its switch in **Plugins** or **Mods**.
- **Isn't from Modrinth**: nobody can tell, so it stays on, unless you choose to turn it off.

Everything is downloaded first, and then a backup is made. If anything fails, or the daemon stops in the middle, the server goes back to that backup by itself.

- **The world** is converted when the server starts in the new version, and only goes back by the backup, in **Backups**. Minecraft doesn't open a world in an older version, so a server that has one only goes to newer ones.
- **With a modpack**, it is the modpack that chooses the version: see below. **With your own jar**, send another `server.jar` in **Arquivos**.
- **Velocity** has versions of its own, and Modrinth doesn't say in which of them a plugin works, so the plugins stay as they are.

## Modpacks

**Um modpack**, in **Criar servidor**, searches the modpacks of [Modrinth](https://modrinth.com) that work in a server. The modpack decides the program, the version of Minecraft and the exact build, so none of them is asked.

- **What is installed**: its mods, each one checked with the SHA-512 in its list, and the settings that come inside it. The program always comes from its official source, never from the modpack.
- **What is left out**: what only works for who plays, such as shaders, resource packs, and the mods whose page on Modrinth says they don't work in a server. One that another mod says it needs stays. The console says which ones were left out, and which came inside the modpack without Modrinth knowing them.
- **Who plays** almost always has to install the same modpack, in the same version. The last step says it, with the link.
- **Reinstalar** keeps the build that the modpack asked for, and doesn't touch the mods.
- **What it doesn't do**: Quilt, and going to an older version of the modpack, except by a backup.

### A modpack of your own

**Enviar um .mrpack meu**, in the same page, takes a modpack that isn't on Modrinth, such as one exported by a launcher. It goes through the same checks as the others, and the program and the version come from it.

- **The file is kept** in the daemon while a server or a backup has it, since **Reinstalar** and a restored backup need it.
- **Another version** is sent by you, in **Mods**, **Enviar outra versão**. What changes and what stays is the same as below.
- **The limit** is 2 GB. A modpack from CurseForge, which is a `.zip` with a `manifest.json`, isn't read.

### A newer version of the modpack

**Mods** shows the modpack of the server and, when there is a newer version for the same program, **Atualizar o modpack**. The server has to be off. It suggests the newest one for the same Minecraft, and says so when the Minecraft changes too: the world is converted when the server starts, and only goes back by the backup. **O que mudou** has what the author wrote about each version between yours and the new one.

- **Before anything changes**, everything is downloaded and a backup is made. If something fails, or the daemon stops in the middle, the server goes back to it by itself.
- **What changes**: the mods of the modpack, and its files that are still as it brought them. What the new version no longer has is erased.
- **What stays**: the world, the mods you added, and the files that changed here. Mods rewrite their own settings, so some of those stay too: the console lists every one that the new version wanted to change.
- **What stays out**: the mods of the modpack that you had removed, unless another one needs them.

### The pack for the players

**Pacote para quem joga**, in **Mods**, makes a `.mrpack` with the program, the version of Minecraft and the mods that the server has now. Whoever will play opens it in a launcher that reads this format, such as the Modrinth App or Prism Launcher, and it downloads the rest.

- **What goes**: the mods whose page on Modrinth says that the players need them, or doesn't say, and those that another one that goes asks for. One that isn't on Modrinth goes inside the file. The optional ones and those that only work in the server stay out. The window lists them all with the reason, and you change what you want.
- **With a modpack**, it begins with everything the modpack has for the players, such as shaders and settings, without the mods that you removed or turned off, and with those you updated in the version the server has.
- **It is a picture of now**: after changing the mods, download it and send it again.

### Mods that are missing

Some modpacks don't bring all their mods, because the author sends each person to download the rest from another site. **Mods** lists the ones that others ask for and aren't there, with who asks for each, and the console page warns about it. Look for them with **Buscar**, or download them from the site of the author and send them in **Arquivos**, to the `mods` folder. This is read from the mods themselves, so it works for any server with mods, not only for those of a modpack. It doesn't check versions.

## A server that you already have

**Criar servidor**, **Importar .zip**, brings a server from another place, from a `.zip` of its whole folder, the one with the `server.properties`. Turn it off before you make the `.zip`, so its world comes complete.

It works with one server of Paper, Purpur, Vanilla, Fabric, Forge or NeoForge. A Spigot or a CraftBukkit comes as a Paper, which runs the same plugins and converts its world: keep your `.zip`. A proxy, a Quilt, a hybrid such as Mohist and a `.zip` with several servers are refused, and the window says why. A Velocity and a server with your own jar only come from a `.zip` that another Yukirito exported: see below.

The program, its version and its build are recognized by the files that they leave, and nothing of the `.zip` is run to find out. When it isn't certain, you choose. The world never goes to an older version of Minecraft than the one that last saved it.

**What came in it only suggests.** Nothing of this counts until you choose it, and the daemon refuses to create the server if a choice is missing:

- the RAM, which has to fit in the machine, whatever the server used before;
- the options of Java, which stay out unless you turn them on;
- which accounts can join. If it changes, the game sees each player as another person, who comes back without their items and at the start of the world;
- the operators: only those you mark stay;
- the ports, of the game and of the voice chat, when it has Simple Voice Chat.

The remote control of the game (RCON) is always turned off. The server starts by itself only if you ask.

What comes is the worlds, the plugins or mods, also those that are off, and the settings. The program, its libraries, the scripts that started it, the logs and the crash reports stay out: the program is downloaded again from its official source, in the same build if you want, which **Reinstalar** also keeps.

The `.zip` goes in pieces of 8 MB, below the limit of what may be in front of the panel, such as Cloudflare. If the connection drops, it goes on by itself from what already arrived. If you close the page, choose the same file again within 6 hours and it goes on too. The `.zip` is erased from the machine when the server has its files, or after 6 hours without being used. Until then, the disk needs room for the `.zip` and for what is in it.

### Taking a server away

**Configurações**, **Geral**, **Exportar** puts the whole server in one `.zip`, to take it to another Yukirito or to keep it out of the machine. It can be on, and nobody falls. In the other panel, it is the same **Criar servidor**, **Importar .zip**.

| | A backup | An exported `.zip` |
| --- | --- | --- |
| The world, the plugins or mods and the settings | yes | yes |
| The SQLite databases, copied whole | yes | yes |
| The program and its version | yes, to restore it here | yes, and its build |
| The RAM, the Java and its options, the schedules and the extra ports | no | yes, to suggest them |
| A modpack that you sent | stays in this machine | goes inside |
| The variables | no | only if you ask, since they may have passwords |

- **What came in it still only suggests**: the RAM, the accounts, the operators, the options of Java, the schedules, the extra ports and the variables are asked one by one, as with any other `.zip`. An extra port that is taken becomes the next free one, and the console says which.
- **What doesn't go**: the backups that are here, the activity, the link with a repository, and a database that runs out of the folder, such as a MySQL, which the panel doesn't take care of.
- **It has everything of the server**, and the settings of plugins may have passwords: only send it to whom you trust.
- **It stays here for 24 hours**, taking as much of the disk as a backup, and then leaves by itself.

## From GitHub

**Do GitHub**, in **Criar servidor**, creates all the servers of a repository at once, and updates them when it has a new version. The [GitHub guide](GITHUB.md) has the format of `yukirito.json`, an example to copy, an Action that builds plugins, and what an update does.

- **The repository chooses** the program, its version and the files. So **Trocar a versão** isn't there for these servers: the new version comes from the repository.
- **You choose** the name, the RAM and the port, and anything you change in the files stays after an update.
- **Nothing updates by itself.** The daemon looks for a new version every 15 minutes, and only shows that there is one.

## Networks

In the list, a proxy and the servers behind it are a single card, with how many are on, the address where the players enter and the RAM of all of them. A click on it shows each server, and its menu turns on, restarts or turns off all of them at once. The panel recognizes a network by itself:

- **From GitHub**: a proxy and everything that came from the same repository, with the name in its `yukirito.json`.
- **Made by hand**: a proxy and the servers in `[servers]`, in its `velocity.toml`, with an address of this machine, like `127.0.0.1:25601`. It has the name of the proxy.

A proxy with nobody behind it, and servers without a proxy, stay in the list like any other.

## Each server

- **Address.** Each one has a port, the first free one in `PORTS`. With **Só o proxy** it only listens inside the daemon, to stay behind a proxy such as Velocity.
- **Portas extras**, in **Endereço**, are for what a plugin or mod opens besides the game: voice chat, players of Bedrock, a map in the browser. Up to 10 for each server, among those of `PORTS`, open in TCP and UDP. The panel only keeps them for this server: write the same number in the settings of the plugin or mod.
- **Memory.** Java uses more than its `-Xmx`, so each server reserves 25% more (at least 512 MB, or 256 MB on Java 8). One that doesn't fit in what is left isn't started.
- **Configurações** has everything that is changed in a server, in parts: its name, the options of the game, how it appears in the game's list, the RAM, the program, the address and what was done with it in the panel.
- **Who is playing** is in the list, on the top of the server and in the card of a network, which adds up those of its servers. It is asked to the game itself, by the same way as in **Jogadores**.
- **Turning off and restarting** ask first when somebody is playing, or when the server didn't say if there is. It can be now, or in 1, 5 or 10 minutes: the chat of the game tells it at once and again when little is left, and until then it can be cancelled. In **Agenda**, **Avisar no chat** does the same before a restart or a stop, counting from the time of the schedule. A proxy has no chat, so it isn't told there.
- **The TPS**, in the **Console**, is how many times in each second the game moves: 20 without lag. It is there from Minecraft 1.16 on, and appears some time after the server starts. For this, the daemon turns `enable-jmx-monitoring` on in `server.properties` and starts the server with a small reader of its own, which only reads that number: it changes nothing in the game and opens no port.
- **The game**, in **Jogo** and in **Mensagem e ícone**, are lines of its `server.properties`. The icon can be any picture, and is converted to the PNG of 64 by 64 that the game asks for. Difficulty, game mode and whitelist count right away, and the others at the next start. The rest of the file is edited in **Arquivos**.
- **The resource pack**, in **Pacote de texturas**, is a link to a `.zip`, which the players download when they enter. The daemon downloads it once, checks that it is a resource pack of up to 250 MB, and writes its SHA-1, which is how the game knows that it is the right one. The file isn't kept nor served by the panel, so the link has to be direct, in HTTPS and open to everyone. If the file changes at the same link, press **Conferir de novo**. From Minecraft 1.17 on, it can be mandatory and have a message.
- **Jogadores** shows who is on, by the query protocol of the game, and changes the operators, the whitelist and the banned by its commands, so the server has to be on. The skin is that of the Mojang account with the name. The daemon turns `enable-query` on for this, and moves it to a port from 40000 on that isn't published, since anyone could ask it who is on. Running the daemon by hand, only open `PORTS` in the firewall.
- **Plugins** (Paper, Purpur, Velocity) or **Mods** (Fabric, Forge, NeoForge) searches [Modrinth](https://modrinth.com) for what works on that version, and checks each file with the SHA-512 it publishes. The filters and the page of the search are in the address, so a search can be kept. The switch of each one turns it off without erasing it nor its settings, which is how to find out the one that brings the server down: it gets `.disabled` at the end of its name, and counts from the next start. The number next to the name of the tab is how many have a new version, looked for every 6 hours. Before an update, the window shows what changed in all the versions between yours and the new one. **Configurar** opens the settings of a plugin, which only exist after the server starts with it for the first time. What isn't there is sent in **Arquivos**, to the `plugins` or `mods` folder. The pictures come straight from Modrinth to your browser, and the skins from Mojang.
- **Datapacks** (Minecraft 1.13 or newer, in any program with a world, even Vanilla) are searched, installed, updated and turned off the same way. They go to the `datapacks` folder of the world, so a backup of the world has them, and another world doesn't. What the author asks for and isn't a datapack, such as a resource pack, isn't installed: the panel says its name.
- **The console** completes what is typed with Tab: the commands of the game in that version, those of the plugins, by what is written inside each one, and the names of who is on. What a plugin accepts after its command isn't known.
- **If it crashes**, it starts again up to three times, waiting longer each time, and then stops and says why. When it does come back, the top of the server says how many times it crashed in the last 24 hours and the reason of the last one. When the reason is one that the panel knows how to solve, a button is next to it: change the Java, give more RAM, use another port, accept the EULA, install the program again or take out the options of Java. It only does it when it is pressed, and then starts the server. One stopped on purpose, even by `stop` in the console, stays off. A minigame that turns itself off after each match can come back by itself: **Configurações**, **Programa**, **Avançado**, **Quando ele desliga sozinho**, **Liga de novo**. Then only the buttons and the schedules of the panel leave it off, and one that ends less than a minute after starting counts as a crash.
- **Duplicar**, in **Configurações**, **Geral**, makes another server with the same files, program and RAM, in another port and turned off. The original can be on. **Criar servidor com ele**, in the menu of a backup, does it with the files of that day. The schedules and the extra ports don't go, and a copy doesn't follow the repository that the original came from.
- **Backups** are a zip of the whole folder, made with the server on. **Backup todo dia**, already on when a server is created, puts one in its **Agenda**, from 05:00 on, at a time that no other server uses. Restoring one also brings back the version of the program, and of the modpack, that the server had. SQLite databases, which many plugins use, are copied whole even while the server writes to them; one of more than 1 GB goes as a common file, and the console says so. The oldest one leaves when there are more than 10, except the locked ones. They are on the same machine: download one from time to time.
- **Só o mundo**, in a new backup or in **Agenda**, copies only the world, with the Nether, the End and what the players have. Restoring it leaves the plugins, the mods and the settings as they are now. One made in a newer version of Minecraft is refused, and 10 of them are kept besides the 10 of the whole server.
- **Erasing** a server erases its files and its backups, and asks to type its name.

## Notices and history

**Administração**, **Avisos** writes in a channel of your Discord when a server crashed and won't come back, a backup failed, less than 10% of the disk is free, or a repository has a new version. Each one can be turned off, and the disk is told once, until there is room again. The daemon sends them, so they arrive with the panel off too, but not with the machine off. Whoever has the address of the webhook can write in the channel, so it is only kept in the daemon and is never shown again.

The RAM, the processor, the TPS and the players of the last 7 days are in **Administração**, for all together, and in the chart button of the **Console**, for each server. They are kept in files, so they go on after the daemon restarts. A stretch without a line is when the daemon was off.

## Safety

In the daemon's image, each server runs as its own user of the system, without any privilege, and its folder is closed to the others: a plugin can't read the files of another server, nor the daemon's password. **This only exists on Linux, in the image.** On a Mac or running by hand, all the servers run as you.

It isn't as strong as a container for each server: they share the network, the processor and the daemon's memory limit. Only install plugins and mods you trust.

## Data

```
data/servers/<id>.json   the name, the program, the memory, the port and the schedules
data/files/<id>/         the folder of the server
data/projects/<id>.json  a repository that has servers here, with the passwords made for them
data/origins/<id>.json   what the repository put in a server, to know what changed since
data/github.json         the key of the GitHub App, only if you connected GitHub
data/backups/<id>/       its backups
data/notices.json        the webhook of Discord and what is told there
data/usage/<id>.txt      the RAM, the processor, the TPS and the players of the last 7 days
data/packs/<id>.mrpack   a modpack that you sent, while a server or a backup has it
data/imports/<id>.zip    a server that you sent, until it is created
data/exports/<id>.zip    a server that you exported, for 24 hours
data/copies/             the databases being copied, only while a backup is made
data/ticks/ticks.jar     what reads the TPS inside each server
data/logs/<id>.log       the last lines of its console
```

The tables of the panel are in `panel/migrations`, and are applied when it starts. It only has the accounts, their sessions and the activity: with the database lost, create the account again and the servers are all there.
