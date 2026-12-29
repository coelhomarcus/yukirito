# Servers from GitHub

A repository with a file called `yukirito.json` becomes servers in Yukirito. When you publish a new version, the panel shows it, and one button updates the servers that changed.

- [Start from the example](#start-from-the-example)
- [Create the servers](#create-the-servers)
- [yukirito.json](#yukiritojson)
- [Passwords and ports](#passwords-and-ports)
- [Publish a version](#publish-a-version)
- [Build your plugins with an Action](#build-your-plugins-with-an-action)
- [What an update does](#what-an-update-does)
- [Private repositories](#private-repositories)

## Start from the example

[examples/network](../examples/network) is a Velocity proxy with a lobby and a survival server.

1. Copy what is in that folder to the root of a repository of yours. `yukirito.json` has to be in the root.
2. Change the versions, the RAM and the settings, and put your plugins in `servers/lobby/plugins`.
3. Publish a release: on the page of the repository, **Releases**, **Draft a new release**, with a new tag such as `v1.0.0`.

```
yukirito.json
servers/
  proxy/       the files of the proxy
  lobby/       the files of the lobby
  survival/    the files of the survival server
```

Yukirito downloads the programs from their official sources, so the repository doesn't need the jar of Paper or Velocity.

## Create the servers

1. **Criar servidor**, **Do GitHub**, and paste the address of the repository. For a private one, [connect GitHub](#private-repositories) first.
2. Choose which versions to follow: **As publicadas**, which are the releases, or a branch, where each commit is a version.
3. Check the name, the RAM and the port of each server, answer what the repository asks, and create them.

Name, RAM and port are only suggestions in the file. After the servers exist, the ones in the panel count.

## yukirito.json

```json
{
  "$schema": "https://raw.githubusercontent.com/coelhomarcus/yukirito/main/docs/yukirito.schema.json",
  "name": "My network",
  "variables": {
    "FORWARDING_SECRET": { "generate": 32 }
  },
  "servers": {
    "proxy": {
      "program": "velocity",
      "version": "4.4.1",
      "memory": 512,
      "port": 25565,
      "files": "servers/proxy",
      "fill": ["velocity.toml", "forwarding.secret"]
    },
    "lobby": {
      "program": "paper",
      "version": "26.1.2",
      "memory": 1024,
      "port": 25601,
      "access": "proxy",
      "files": "servers/lobby",
      "fill": "config/paper-global.yml"
    }
  }
}
```

With `$schema`, editors such as VS Code complete the fields and mark the mistakes.

| Field | What it is |
| --- | --- |
| `name` | what the network is called in the panel. Without it, the name of the repository |
| `variables` | environment variables of all the servers. See [Passwords and ports](#passwords-and-ports) |
| `servers` | the servers, up to 30, by a key in lowercase, such as `lobby`. They are updated in this order. **Never change a key**: to Yukirito, another key is another server |

Each server has:

| Field | | What it is |
| --- | --- | --- |
| `program` | required | `paper`, `purpur`, `vanilla`, `fabric`, `forge`, `neoforge`, `velocity`, or `custom`, which runs the `server.jar` that comes in its files |
| `version` | required, except in `custom` | the exact version of the program, such as `26.1.2` |
| `memory` | required | the suggested RAM, in MB |
| `files` | required | where its files come from: a folder of the repository, or `release:lobby.zip` for a `.zip` of the release. It can be a list, and then the last ones go over the others |
| `fill` | | which of its files have `${...}` to be replaced |
| `name` | | the suggested name. Without it, the key |
| `port` | | the suggested port. Without it, or if it is taken, the first free one |
| `access` | | `players`, the default, or `proxy`, for a server that only a proxy in the same machine reaches |
| `variables` | | environment variables only of this server |
| `java` | | another Java, among 8, 17, 21 and 25. Without it, the one that the version asks for |
| `flags` | | more options of Java |
| `restart` | | `on-failure`, the default, or `always`, which also turns it on again when it ends by itself, as a minigame does after each match |

A field that doesn't exist is refused, since it is almost always one that was typed wrong.

## Passwords and ports

Never write a password in the repository. A variable has one of three kinds of value:

```json
"variables": {
  "LANGUAGE": "en",
  "FORWARDING_SECRET": { "generate": 32 },
  "DISCORD_TOKEN": { "ask": "The token of the Discord bot" }
}
```

- **A text** is always the same, and anyone who reads the repository sees it.
- **`generate`** makes Yukirito create a password with that many letters, from 16 to 256, only once. All the servers of the repository share it, unless it is in the `variables` of a single one.
- **`ask`** is asked of whoever creates the servers.

Each server gets them as environment variables. A plugin reads one with `System.getenv("DISCORD_TOKEN")`.

For a file that needs a value, write `${NAME}` in it and put the file in `fill`. `${port.lobby}` is the port that the server `lobby` got:

```toml
[servers]
lobby = "127.0.0.1:${port.lobby}"
```

Only the files in `fill` change, and in them a name that doesn't exist is refused. To keep a `${NAME}` as it is, write `$${NAME}`.

The port of the server itself doesn't need this: Yukirito writes it in `server.properties` and in `velocity.toml`.

## Publish a version

- **Following the releases**, a version is each release you publish. What you write in it shows in the panel, before updating. A draft doesn't show, and one marked as pre-release isn't suggested.
- **Following a branch**, a version is each commit. There is no `.zip` there, so `release:` only works with the releases.

Yukirito looks every 15 minutes, or right away with **Procurar versão nova**, in **Administração**, **GitHub**. Nothing changes until you press **Ver e atualizar**.

The files have to be in the repository or in a `.zip` of the release: Git LFS and submodules don't come along.

## Build your plugins with an Action

If the repository has the code of your plugins, don't commit the jars. GitHub can build them on each new tag and publish the release with them. The settings stay in the folder of each server, and the jars come in a `.zip`:

```json
"files": ["servers/lobby", "release:lobby.zip"]
```

Put this in `.github/workflows/release.yml`. It is for Maven and a plugin in the folder `my-plugin`: change the lines with a comment.

```yaml
name: Release

on:
  push:
    tags: ["v*"]

permissions:
  contents: write # to publish the release

jobs:
  release:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7

      - uses: actions/setup-java@v6
        with:
          distribution: temurin
          java-version: 25
          cache: maven

      - name: Build and test
        run: mvn -B -ntp package # with Gradle: ./gradlew build, and "cache: gradle" above

      - name: Make the .zip of each server
        run: |
          mkdir -p dist/lobby/plugins
          cp my-plugin/target/my-plugin.jar dist/lobby/plugins/ # repeat for each plugin and server
          for server in dist/*/; do
            (cd "$server" && zip -qr "../$(basename "$server").zip" .)
          done

      - name: Publish the release
        env:
          GH_TOKEN: ${{ github.token }}
        run: gh release create "$GITHUB_REF_NAME" dist/*.zip --verify-tag --generate-notes
```

Then a new version is only a tag:

```bash
git tag v1.0.0
git push origin v1.0.0
```

The first release of a repository that already has `release:` in its `yukirito.json` has to come from the Action, because the `.zip` has to be in it.

### Jars that only change when the code does

Yukirito compares each file, and only stops the servers whose files changed. By default, Maven writes the time of the build in the jar, so every jar would change in every version, and all the servers would restart. Fix the time, in the `pom.xml`:

```xml
<properties>
    <project.build.outputTimestamp>2026-01-01T00:00:00Z</project.build.outputTimestamp>
</properties>
```

In Gradle, before version 9:

```groovy
tasks.withType(AbstractArchiveTask).configureEach {
    preserveFileTimestamps = false
    reproducibleFileOrder = true
}
```

Give the jars a name without the version too, with `<finalName>` or `archiveVersion`. The `.zip` itself can change: only what is inside of it is compared.

## What an update does

**Ver e atualizar** downloads the new version, compares it with what is in the servers and shows what would change. Then:

1. Only the servers that change are stopped, one at a time, in the order of the file. Each one gets a backup, is updated, and turns on again if it was on.
2. **What stays**: the worlds, the databases, the plugins you added and the files that you changed in the server. If a file changed there and in the repository too, the window asks which one counts, and the one of the server is already chosen.
3. If one fails, it goes back to its backup by itself, and the ones after it aren't touched.

| In the new version | What happens |
| --- | --- |
| a new server | the panel offers to create it |
| a server that left the file | it isn't erased: it stays as it is, and no longer gets new versions |
| a new variable with `ask` | it is asked before updating |
| an older Minecraft | refused, if the server already has a world |
| another `program` in the same server | refused: use another key |

Name, RAM and port never change in an update. What the new version says of `java`, `flags`, `restart` and `variables` goes to the server, except what you changed in it.

**Deixar de seguir** lets go of the repository. The servers stay, with all they have, and only stop getting new versions.

## Private repositories

A public repository needs no account. For a private one, use **Conectar o GitHub**, in **Administração**, **GitHub**:

1. GitHub opens with everything filled in, and creates an App in your own account. It can only read, and is only yours.
2. There, choose which repositories it reads. To change them later, use **Escolher repositórios**.

If the repositories are of an organization, open **Os repositórios são de uma organização** first and write its name.

The key of the App stays in `github.json`, in the `data` folder of the daemon. The page never receives it, nor do the servers. **Desconectar** erases it from Yukirito. To erase the App too, go to **Settings**, **Developer settings**, **GitHub Apps**, on GitHub.
