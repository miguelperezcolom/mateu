# A Mateu app on one VM: docker compose + Caddy

The files of the guide [One VM with docker compose and Caddy](https://mateu.io/deploy/single-vm-docker-compose/)
(source: `doc/src/content/docs/deploy/single-vm-docker-compose.md`).

| File | |
|---|---|
| `compose.yml` | Caddy (the only container with published ports) + your app, with memory/CPU caps and log rotation |
| `caddy/Caddyfile` | `{$APP_HOST}` → `app:8080`, automatic HTTPS, compression that leaves event streams alone |
| `.env.example` | host name, image, memory cap — copy to `.env` |
| `Dockerfile` | a JVM image for any runnable jar, non-root |
| `Dockerfile.native` | a GraalVM native image built in the container, on a distroless base |

Try it on a laptop: build your image, set `APP_HOST=app.localhost` in `.env`, `docker compose up -d`, open
https://app.localhost (Caddy's local CA signs it: the browser warns unless you trust that CA).
