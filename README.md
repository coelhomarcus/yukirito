<p align="center">
  <img src="panel/web/src/assets/icon.svg" alt="Yukirito" width="96">
</p>

<h1 align="center">Yukirito</h1>

<p align="center"><b>Your Minecraft servers, in one panel</b></p>

<p align="center">
  <a href="#-features">Features</a> •
  <a href="#-installation">Installation</a> •
  <a href="docs/DEVELOPMENT.md">Development</a> •
  <a href="https://github.com/coelhomarcus/yukirito/issues">Issues</a>
</p>

Yukirito is an open-source, self-hosted project for learning, with no commercial goals. Run your own instance to create Minecraft servers on your machine and take care of them from the browser.

The name is a tribute to Yukirito, a Minecraft YouTuber I followed as a child.

## 🌟 Features

- **Servers** with Paper, Purpur, Vanilla, Fabric, Forge, NeoForge, Velocity or your own jar, installed from the official source with the right Java.
- **Modpacks** from Modrinth, or a `.mrpack` of your own: the server is created with its mods, its settings and the exact program it asks for. Later it goes to a newer version of the modpack, with a backup made just before.
- **Bring a server you already have**: send its `.zip` and follow the steps. Its world, plugins, mods and settings come, and the RAM, who can join and the ports are for you to choose.
- **Take a server away**: one `.zip` with its files, databases, schedules and extra ports, which another Yukirito opens.
- **A pack for the players** of a server with mods: one file with the same mods in the same versions, which each friend opens in their launcher.
- **Another version of Minecraft** in one click: it says before which plugins and mods work there, updates the ones that need it, and makes a backup first.
- **From GitHub**: a repository with a `yukirito.json` becomes a whole network of servers, and each new version of it arrives with one button. See [servers from GitHub](docs/GITHUB.md).
- **Console** live, with colors, search, warnings and errors apart, and the RAM, processor and disk each server uses, with its TPS, which shows the lag. Tab completes the commands, also those of your plugins.
- **History** of the RAM, the processor, the TPS and the players, for the last 7 days.
- **A warning in the chat** before a server stops or restarts, with a countdown that you can cancel.
- **The reason of a crash** in plain words, with a button that solves it, such as changing the Java or giving more RAM.
- **Notices on Discord** when a server crashes and doesn't come back, a backup fails, the disk is filling or GitHub has a new version.
- **Players** online with the head of their skin, which opens in 3D, and the whitelist, operators and bans.
- **Server list** drawn as the game does it: edit the message with its colors and send any picture as the icon.
- **Resource pack**: paste the link, and the panel checks the file and fills in the hash that the game asks for.
- **Plugins and mods** from Modrinth, in a search with filters by category, with the page, versions and pictures of each one. They are installed with what they need, turned on and off with a switch, and updated after showing what changed since your version. Their settings open in the editor. **Datapacks** too, even in Vanilla.
- **Files** in a code editor: the folders on the side, each file in a tab, what is left to save in sight, drag and drop, large uploads, and zip and unzip.
- **Copies**: duplicate a server, or create one from a backup, to try something without touching the original.
- **Extra ports**, in TCP and UDP, for voice chat, players of Bedrock or a map in the browser.
- **Backups** of the whole server or only of the world, to download, lock and restore, and **schedules** that run commands, restarts and backups by themselves. A new server already has a daily backup.
- **Safe by default**, with two-factor sign-in, the open sessions in sight and, on Linux, a separate system user for each server.

It is made for one person: a single account, with no sub-users. The interface is in Portuguese.

The panel and the servers are separate, so updating the panel disconnects nobody. See [how the servers work](docs/SERVERS.md) for the details.

## ⚡ Installation

1. Set the variables of [.env.example](.env.example).
2. Start `docker-compose.daemon.yml`, which runs the servers, and then `docker-compose.panel.yml`, which is the page.
3. Open your domain and create your account with the code that is in the panel's logs.

The [deploy guide](docs/DEPLOY.md) has each step, with Dokploy or only with Docker. You need a Linux machine, a PostgreSQL and a domain with HTTPS for the panel. The players join by the IP of the machine.

## 🧰 Development

See the [development guide](docs/DEVELOPMENT.md). With everything set up:

```bash
cd panel
bun run dev    # the page, reloading as you edit
bun run check  # the types, the build and the tests
```

The panel is TypeScript on Bun, with PostgreSQL, and its page uses React, React Router, Vite and Tailwind CSS. The daemon, which runs the servers, is Java.

## 📄 License

[MIT](LICENSE).

## 🤝 Contributing and credits

Found a bug or have an idea? [Open an issue](https://github.com/coelhomarcus/yukirito/issues). See the [repository conventions](CLAUDE.md) before contributing.

The preview of the server list uses [macsMinecraft](https://github.com/macimas-fonts/macsMinecraft), by macimas, and the page uses [DM Sans](https://github.com/googlefonts/dm-fonts), both under the [SIL Open Font License 1.1](panel/web/src/listing/letters/OFL.txt). The icons are from [Lucide](https://lucide.dev), and those of the files from [Material Icon Theme](https://github.com/material-extensions/vscode-material-icon-theme), by Material Extensions, under the [MIT License](panel/web/src/files/material-icons-LICENSE.txt). The editor is [CodeMirror](https://codemirror.net).

This project isn't affiliated with Mojang or Microsoft. Starting a server requires accepting the [Minecraft EULA](https://aka.ms/MinecraftEULA).
