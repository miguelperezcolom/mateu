# Deploy Mateu — a four-part mini series

| # | Chapter | Guide | Local recording | Owner shots |
|---|---|---|---|---|
| 1/4 | `netlify` | [deploy/netlify](../../../../doc/src/content/docs/deploy/netlify.md) | the bundle build, the real `netlify deploy` (draft + `--prod`) to a throwaway site, the deployed site (Playwright) | `deploys` — recorded 2026-12-22 ([SHOTS.md](netlify/SHOTS.md)) |
| 2/4 | `single-vm` | [deploy/single-vm-docker-compose](../../../../doc/src/content/docs/deploy/single-vm-docker-compose.md) | **all of it**: the compose stack on Docker Desktop with `APP_HOST=app.localhost` | none |
| 3/4 | `kubernetes-hetzner` | [deploy/kubernetes-hetzner-cloudfleet](../../../../doc/src/content/docs/deploy/kubernetes-hetzner-cloudfleet.md) | nothing to film (code views and cards) | `console`, `hetzner` — recorded 2026-12-22 ([SHOTS.md](kubernetes-hetzner/SHOTS.md)) |
| 4/4 | `native-image` | [deploy/native-image](../../../../doc/src/content/docs/deploy/native-image.md) | **all of it**: the JVM and native images of the starter on Docker Desktop | none |

A scene the recorder cannot film (it needs a logged-in cloud console) has an `owner` field in `script.json`:
where it is recorded, what to do, what it must show and what must stay **off-screen**. The owner records it
in their own browser; nothing is faked or mocked up.

## Rendering

```bash
TOOLS=<a Kokoro venv dir> NO_EXPLORER=1 ./render.sh deploy/single-vm en      # needs mateu-starter:3.3.0 (below), ports 80/443 free
TOOLS=<…> NO_EXPLORER=1 ./render.sh deploy/native-image en                   # needs mateu-starter:3.3.0 and :3.3.0-native
```

The images: `starters/spring-mvc` built with `-Dmateu.version=3.3.0`, then
`docker build -f deploy/single-vm/Dockerfile -t mateu-starter:3.3.0 .` and
`docker build -f deploy/single-vm/Dockerfile.native --build-arg APP=mateu-starter-spring-mvc -t mateu-starter:3.3.0-native .`
from that folder.

Episodes with owner shots (1 and 3):

1. `NO_EXPLORER=1 KEEP=1 ./render.sh deploy/<ep> en` — narration, timeline and the local scenes; it stops at
   the render step because the owner scenes have no frames yet. The timeline gives each owner scene its length.
2. The owner records each scene (see the episode's SHOTS.md), a little longer than the scene.
3. `scripts/import-clip.sh deploy/<ep> <scene> <recording> [start-seconds]` for each.
4. `SKIP_RECORD=1 KEEP=1 NO_EXPLORER=1 ./render.sh deploy/<ep> en` — then frame-check as always.

Episode 1 films the real deploy and the deployed site itself: `NETLIFY_SITE_ID_FILE=<file with the throwaway
site's id> SITE_URL=https://<site>.netlify.app` (netlify-cli logged in on the recording machine).
