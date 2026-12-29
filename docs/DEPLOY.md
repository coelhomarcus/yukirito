# Deploy

Yukirito is two services from this repository, and each one has its own compose file:

| Service | File | What it needs |
| --- | --- | --- |
| The daemon, with the servers | `docker-compose.daemon.yml` | `DAEMON_TOKEN` and `MEMORY` |
| The panel | `docker-compose.panel.yml` | the same `DAEMON_TOKEN`, and `DATABASE_URL` |

All the variables are explained in [.env.example](../.env.example). Nothing is created outside of the two services, and neither of them has access to the Docker socket.

## With Dokploy

### 1. The daemon

1. Create a **Docker Compose** service (not Stack) with this repository and the file `docker-compose.daemon.yml`.
2. In Environment, set `DAEMON_TOKEN` and `MEMORY`, and the optional ones you want to change.
3. Turn **Auto Deploy off**: a deploy of the daemon restarts the servers, so choose when. They have 90 seconds to save the worlds.
4. Open the ports of `PORTS` (TCP and UDP) in the firewall of the machine, and deploy.

Erasing the service in Dokploy doesn't erase the worlds: they are in `DATA_FOLDER`. Include this folder in the backup of your machine.

### 2. The panel

1. Create another **Docker Compose** service, with the file `docker-compose.panel.yml`. The daemon has to be up first, since it creates the network between the two.
2. In Environment, set the same `DAEMON_TOKEN`, and `DATABASE_URL`. It can be a PostgreSQL created in Dokploy.
3. In Domains, point your domain to the `panel` service, port 8080, with HTTPS. Without HTTPS it doesn't open.
4. Deploy, open the domain and create your account right away, with the code that is in the logs of the service.

The panel can have Auto Deploy, with `panel/**` and `docker-compose.panel.yml` in Watch Paths.

## Only with Docker

```bash
cp .env.example .env                                    # and fill it in
docker network create dokploy-network                   # the network of the panel and of whoever serves its domain
docker compose -p yukirito-daemon -f docker-compose.daemon.yml up -d --build
docker compose -p yukirito-panel -f docker-compose.panel.yml up -d --build
docker compose -p yukirito-panel -f docker-compose.panel.yml logs panel
```

Put a proxy with HTTPS in front of the panel, in the same network, pointing to the port 8080 of the `panel` service.

## The address of the servers

Each server has a port, and the players use the IP of the machine, which the daemon finds out by asking Cloudflare or Amazon. The domain of the panel doesn't work for them when it goes through Cloudflare, which only lets pages in.

To use a name, point another one at the IP, with the cloud off, and set it in `ADDRESS`.

## Lost the password or the phone?

If you are still signed in somewhere, **Conta**, **Trocar o aplicativo** puts the authenticator in another phone with only your password, and **Sessões abertas** ends the session of the one you lost.

If you can't sign in any more, in the terminal of the panel's container:

```bash
bun src/main.ts redefinir
```

It erases the accounts, and the logs show a new code. The servers don't change.
