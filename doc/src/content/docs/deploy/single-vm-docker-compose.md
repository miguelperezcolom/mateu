---
title: "One VM with docker compose and Caddy"
description: "Run a Mateu backend on a single Hetzner VM: docker compose, Caddy in front with automatic HTTPS, ufw, key-only SSH, unattended upgrades and per-container memory limits."
---

The smallest production setup for a Mateu app that needs a server: **one virtual machine**, the app in
a container, and [Caddy](https://caddyserver.com) in front of it getting and renewing the HTTPS
certificate by itself. No cluster, no load balancer, no certificate manager to install. The project's
own public demos run this way — a dozen containers on one Hetzner VM — after moving off a Kubernetes
cluster that cost more than they needed (see
[when to choose a VM or Kubernetes](/deploy/kubernetes-hetzner-cloudfleet/#a-vm-or-kubernetes)).

The files are in the repository, ready to copy:
[`deploy/single-vm/`](https://github.com/miguelperezcolom/mateu/tree/master/deploy/single-vm).

```
                 ┌──────────────── one VM (Ubuntu 24.04) ────────────────┐
 browser ──443──▶│ caddy  (automatic HTTPS, HTTP/2 + HTTP/3, compression) │
                 │   └─ reverse_proxy ─▶ app:8080  (your Mateu backend)   │
                 │ ufw: 22, 80, 443 only · SSH keys only · auto updates   │
                 └────────────────────────────────────────────────────────┘
```

:::tip[No server needed?]
A UI exported as a [static bundle](/deploy/static-bundle/) needs no VM at all: put the folder on a
static host such as [Netlify](/deploy/netlify/).
:::

The examples use a Spring Boot app; any Mateu backend that answers HTTP in a container works the same
way (Quarkus, Micronaut, .NET, Python): only the image and its port change. Before going live, also
go through the [production checklist](/deploy/production-checklist/).

## 1. Create the VM

In the Hetzner Cloud console (any provider with Ubuntu VMs works the same):

- **Image:** Ubuntu 24.04.
- **Type:** a small shared-vCPU type is enough for one or two JVM apps (4 GB of memory); give it 8 or
  16 GB for more. Hetzner's x86 types (`cx`, `cpx`, `ccx`) run `linux/amd64` images, the Arm types
  (`cax`) `linux/arm64` ones — build your image for the one you pick (step 4).
- **SSH key:** add your public key. With a key, Hetzner sets no root password.
- **Networking:** a public IPv4 and IPv6.

Then point your host name at it: an **A** record (and an **AAAA** for the IPv6) for `app.example.com`
with the VM's addresses. A short TTL (300 s) makes a later move painless.

## 2. Harden it

Log in as root with your key and run:

```bash
apt-get update && apt-get -y upgrade
apt-get install -y ufw fail2ban unattended-upgrades

# SSH: keys only
printf 'PasswordAuthentication no\nKbdInteractiveAuthentication no\nPermitRootLogin prohibit-password\n' \
  > /etc/ssh/sshd_config.d/00-hardening.conf
systemctl reload ssh

# firewall: SSH, HTTP and HTTPS (443/udp is HTTP/3)
ufw default deny incoming
ufw allow 22/tcp; ufw allow 80/tcp; ufw allow 443/tcp; ufw allow 443/udp
ufw --force enable

# ban addresses that keep failing SSH logins
printf '[sshd]\nenabled = true\nbackend = systemd\nmaxretry = 5\nbantime = 1h\n' > /etc/fail2ban/jail.local
systemctl enable --now fail2ban unattended-upgrades

# a 4 GB swap file: head-room, not a substitute for memory
fallocate -l 4G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
echo '/swapfile none swap sw 0 0' >> /etc/fstab
```

Keep a second terminal logged in while you change SSH settings, and check that a fresh login still
works before closing it.

:::caution[Docker's published ports bypass ufw]
Docker writes its own firewall rules: a container port published with `ports:` is reachable from
the internet **whatever ufw says**. In the compose file below only Caddy publishes ports (80 and 443)
and the app is reachable only from Caddy, on an internal network. Keep it that way — never publish
`8080`, a database or an admin port. For a second, independent layer, also attach a firewall outside
the VM (Hetzner's Cloud Firewall) allowing 22, 80 and 443 only.
:::

## 3. Install Docker

Docker Engine and the compose plugin from Docker's own apt repository
([Docker's guide](https://docs.docker.com/engine/install/ubuntu/)):

```bash
install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
chmod a+r /etc/apt/keyrings/docker.asc
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] \
https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" \
  > /etc/apt/sources.list.d/docker.list
apt-get update
apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin

# cap every container's logs (the compose file caps its own too)
printf '{ "log-driver": "json-file", "log-opts": { "max-size": "10m", "max-file": "3" } }\n' \
  > /etc/docker/daemon.json
systemctl restart docker
```

`unattended-upgrades` installs Ubuntu's security updates every day. It does not restart your
containers or upgrade the images in them: that is what step 7 is for.

## 4. Build the image

On your machine (or in CI), build the jar and an image from it. The repository's
[`Dockerfile`](https://github.com/miguelperezcolom/mateu/blob/master/deploy/single-vm/Dockerfile) is a
non-root JVM image for any runnable jar:

```dockerfile
FROM eclipse-temurin:21-jre-alpine
RUN addgroup -S app && adduser -S -G app -u 10001 app
WORKDIR /opt/app
ARG JAR=target/*.jar
COPY --chown=app:app ${JAR} app.jar
ENV SERVER_PORT=8080
USER app
EXPOSE 8080
ENTRYPOINT ["java", "-jar", "app.jar"]
```

```bash
mvn -B -ntp clean package -DskipTests
TAG=$(date +%Y.%m.%d)
docker buildx build --platform linux/amd64 -f Dockerfile \
  -t registry.example.com/acme/my-mateu-app:$TAG --push .
```

`--platform linux/amd64` matters on an Apple Silicon Mac: a plain `docker build` there makes an
`arm64` image, which an x86 VM cannot run (`exec format error`). For an Arm VM use `linux/arm64`.
Pin a dated tag rather than `latest`: an update is then "this exact image", and a rollback is
changing one line.

A private registry? Log the VM in once (`docker login registry.example.com`) with a read-only token.
Or skip the registry: copy the image over SSH with `docker save … | ssh root@app.example.com docker load`.

For a smaller, faster-starting app, the same folder has a
[`Dockerfile.native`](https://github.com/miguelperezcolom/mateu/blob/master/deploy/single-vm/Dockerfile.native)
that builds a GraalVM native executable in the container — see [Native image](/deploy/native-image/).

## 5. The files on the VM

Create a folder (say `/opt/mateu`) with three files from
[`deploy/single-vm/`](https://github.com/miguelperezcolom/mateu/tree/master/deploy/single-vm):
`compose.yml`, `caddy/Caddyfile` and a `.env` made from `.env.example`.

`compose.yml` — Caddy publishes 80 and 443; the app is capped in memory and CPU, runs with a
read-only filesystem and no Linux capabilities, and is reachable only on the `web` network:

```yaml
name: mateu

services:
  caddy:
    image: caddy:2.10-alpine
    restart: unless-stopped
    ports:
      - "80:80"
      - "443:443"
      - "443:443/udp"   # HTTP/3
    environment:
      APP_HOST: ${APP_HOST:?set APP_HOST in .env}
    volumes:
      - ./caddy:/etc/caddy:ro
      - caddy-data:/data      # certificates and the ACME account: keep this volume
      - caddy-config:/config
    networks: [web]
    mem_limit: 128m
    cpus: 0.5
    logging: &logs
      driver: json-file
      options: { max-size: "10m", max-file: "3" }

  app:
    image: ${APP_IMAGE:?set APP_IMAGE in .env}
    restart: unless-stopped
    environment:
      SERVER_PORT: "8080"
      JAVA_TOOL_OPTIONS: "-Djava.io.tmpdir=/tmp -XX:MaxRAMPercentage=75 -XX:+ExitOnOutOfMemoryError"
      # MATEU_SECRET_API_KEY: ${API_KEY:?set in .env}
    networks: [web]
    mem_limit: ${APP_MEMORY:-512m}
    cpus: 1.0
    read_only: true
    tmpfs: [/tmp]
    cap_drop: [ALL]
    security_opt: [no-new-privileges:true]
    logging: *logs

networks:
  web: {}

volumes:
  caddy-data: {}
  caddy-config: {}
```

`caddy/Caddyfile` — one site block per host. Caddy sees a public host name and gets a Let's Encrypt
certificate for it, renews it, redirects HTTP to HTTPS and serves HTTP/2 and HTTP/3. Two details are
Mateu-specific: long-running actions stream **server-sent events**, so the proxy must not buffer them
(`flush_interval -1`) nor compress them (the `encode` block compresses JSON and the renderer's files
only), and its reads must outlast the longest silent stretch of a task:

```
{
	servers {
		protocols h1 h2 h3
	}
}

{$APP_HOST} {
	encode zstd gzip {
		match {
			header Content-Type application/json*
			header Content-Type application/javascript*
			header Content-Type text/javascript*
			header Content-Type text/css*
			header Content-Type text/html*
			header Content-Type image/svg+xml*
		}
	}
	reverse_proxy app:8080 {
		flush_interval -1
		transport http {
			read_timeout 1h
		}
	}
}
```

`.env` — the values that change per installation, and any secret. `chmod 600 .env`; never commit it:

```bash
APP_HOST=app.example.com
APP_IMAGE=registry.example.com/acme/my-mateu-app:2026.12.22
APP_MEMORY=512m
```

Copy them up:

```bash
ssh root@app.example.com mkdir -p /opt/mateu/caddy
scp compose.yml .env root@app.example.com:/opt/mateu/
scp caddy/Caddyfile root@app.example.com:/opt/mateu/caddy/
```

## 6. Start it

```bash
ssh root@app.example.com
cd /opt/mateu
docker compose up -d
docker compose ps
docker compose logs -f caddy     # "certificate obtained successfully" for app.example.com
```

Open `https://app.example.com`. The certificate is issued as soon as the host's DNS points at the VM
and ports 80/443 are open; until then Caddy retries by itself, with back-off. `restart: unless-stopped`
brings both containers back after a reboot.

:::tip[Try it on your laptop first]
The same three files run locally with Docker Desktop: set `APP_HOST=app.localhost` and an image you
built locally in `.env`, `docker compose up -d`, and open `https://app.localhost`. For a `localhost`
name Caddy signs the certificate with its own local CA instead of Let's Encrypt, so the browser warns
unless you trust that CA (`curl -k` skips the check).
:::

## 7. Update and roll back

Change the tag in `.env`, then:

```bash
docker compose pull app && docker compose up -d app
```

Compose replaces the container: the app is unavailable for its start-up time (seconds for a JVM,
well under one for a [native executable](/deploy/native-image/)). Rolling back is the same command
with the previous tag. Upgrade Caddy the same way, by bumping its image in `compose.yml`.

Mateu keeps no UI state on the server, so a restart loses nothing but the requests in flight — your
app's own data lives in its database, not in the app container.

## More than one app

Add a service per app to `compose.yml` and a site block per host to the `Caddyfile`:

```
admin.example.com {
	reverse_proxy admin:8080 {
		flush_interval -1
	}
}
```

Point the new host's DNS at the VM and reload Caddy without restarting it:

```bash
docker compose up -d
docker compose exec caddy caddy reload --config /etc/caddy/Caddyfile
```

A database belongs in the same file, as a service with a named volume and **no** `ports:` — only the
apps on its network reach it. Back that volume up off the VM (a nightly dump copied elsewhere);
Hetzner's server backups and snapshots are a second safety net, not the only one.

## Memory

Give every container `mem_limit` and `cpus`, so one app that misbehaves cannot starve the others or
Caddy. A small Spring Boot + Mateu app runs comfortably at `512m` with `-XX:MaxRAMPercentage=75`
(measured: about 180 MiB in use after loading its screens). To fit many JVMs on one VM, cap the heap
explicitly and drop the C2 compiler — the flags the project's demos use:

```
-XX:+UseSerialGC -Xms32m -Xmx160m -XX:MinHeapFreeRatio=10 -XX:MaxHeapFreeRatio=30
-XX:TieredStopAtLevel=1 -XX:ReservedCodeCacheSize=48m -XX:MaxMetaspaceSize=224m -Xss512k
```

A [native executable](/deploy/native-image/) of the same app used under 50 MiB and starts in well
under a second, so `APP_MEMORY=128m` is enough for it.

`docker stats` shows what each container uses against its limit.

## Related

- [Kubernetes on Hetzner](/deploy/kubernetes-hetzner-cloudfleet/) — and when a cluster is worth it
- [Native image](/deploy/native-image/) — the same app in a fraction of the memory
- [Production checklist](/deploy/production-checklist/) and [Observability](/deploy/observability/)
- [Under a path prefix](/deploy/under-a-path-prefix/) — serving the app at `/crm/` behind the proxy
