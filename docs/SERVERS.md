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

## Modpacks

**Com um modpack**, in **Criar servidor**, searches the modpacks of [Modrinth](https://modrinth.com) that work in a server. The modpack decides the program, the version of Minecraft and the exact build, so none of them is asked.

- **What is installed**: its mods, each one checked with the SHA-512 in its list, and the settings that come inside it. The program always comes from its official source, never from the modpack.
- **What is left out**: what only works for who plays, such as shaders, resource packs, and the mods whose page on Modrinth says they don't work in a server. One that another mod says it needs stays. The console says which ones were left out, and which came inside the modpack without Modrinth knowing them.
- **Who plays** almost always has to install the same modpack, in the same version. The last step says it, with the link.
- **Reinstalar** keeps the build that the modpack asked for, and doesn't touch the mods.
- **What it doesn't do**: Quilt, and changing a server to a newer version of its modpack. Create another server for that.

Some modpacks don't bring all their mods, because the author sends each person to download the rest from another site. Such a server stops when starting, and the console says which mods are missing: send them in **Arquivos**, to the `mods` folder.

## Each server

- **Address.** Each one has a port, the first free one in `PORTS`. With **Só o proxy** it only listens inside the daemon, to stay behind a proxy such as Velocity.
- **Memory.** Java uses more than its `-Xmx`, so each server reserves 25% more (at least 512 MB, or 256 MB on Java 8). One that doesn't fit in what is left isn't started.
- **Configurações** has everything that is changed in a server, in parts: its name, the options of the game, how it appears in the game's list, the RAM, the program, the address and what was done with it in the panel.
- **The game**, in **Jogo** and in **Mensagem e ícone**, are lines of its `server.properties`. The icon can be any picture, and is converted to the PNG of 64 by 64 that the game asks for. Difficulty, game mode and whitelist count right away, and the others at the next start. The rest of the file is edited in **Arquivos**.
- **Jogadores** shows who is on, by the query protocol of the game, and changes the operators, the whitelist and the banned by its commands, so the server has to be on. The skin is that of the Mojang account with the name. The daemon turns `enable-query` on for this. It answers in UDP, which the compose doesn't publish: running the daemon by hand, close the UDP of `PORTS` in the firewall.
- **Plugins** (Paper, Purpur, Velocity) or **Mods** (Fabric, Forge, NeoForge) searches [Modrinth](https://modrinth.com) for what works on that version, and checks each file with the SHA-512 it publishes. The filters and the page of the search are in the address, so a search can be kept. **Configurar** opens the settings of a plugin, which only exist after the server starts with it for the first time. What isn't there is sent in **Arquivos**, to the `plugins` or `mods` folder. The pictures come straight from Modrinth to your browser, and the skins from Mojang.
- **If it crashes**, it starts again up to three times, waiting longer each time, and then stops and says why. One stopped on purpose, even by `stop` in the console, stays off.
- **Backups** are a zip of the whole folder, made with the server on. The oldest one leaves when there are more than 10, except the locked ones. They are on the same machine: download one from time to time.
- **Erasing** a server erases its files and its backups, and asks to type its name.

## Safety

In the daemon's image, each server runs as its own user of the system, without any privilege, and its folder is closed to the others: a plugin can't read the files of another server, nor the daemon's password. **This only exists on Linux, in the image.** On a Mac or running by hand, all the servers run as you.

It isn't as strong as a container for each server: they share the network, the processor and the daemon's memory limit. Only install plugins and mods you trust.

## Data

```
data/servers/<id>.json   the name, the program, the memory, the port and the schedules
data/files/<id>/         the folder of the server
data/backups/<id>/       its backups
data/logs/<id>.log       the last lines of its console
```

The tables of the panel are in `panel/migrations`, and are applied when it starts. It only has the accounts and the activity: with the database lost, create the account again and the servers are all there.
