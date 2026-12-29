# Example network

A Velocity proxy, a lobby and a survival server that Yukirito creates and updates from a repository.

`yukirito.json` says what the servers are, and each folder of `servers/` has the files of one of them. Yukirito downloads the programs from their official sources, so there is no `.jar` here.

## Using it

1. Copy what is in this folder to the root of a repository of yours: `yukirito.json` has to be there.
2. Change what you want: the versions, the RAM, the settings, and add your plugins in `servers/lobby/plugins`.
3. In Yukirito, create the servers from your repository.

To send a new version, publish a release in your repository. Yukirito shows that there is a new one, and updates only the servers that changed when you press the button.

Every field, the private repositories and an Action that builds your plugins are in the [guide](https://github.com/coelhomarcus/yukirito/blob/main/docs/GITHUB.md).

## The secret between the servers

Velocity and the servers behind it share a secret. It isn't here: `yukirito.json` asks Yukirito to generate one, and `${FORWARDING_SECRET}` becomes it in the files listed in `fill`. The ports are filled in the same way, with `${port.lobby}`.
