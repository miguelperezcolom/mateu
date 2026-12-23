# Render farm

This runs `../render.sh` on Linux servers, in a container, to render many videos of the season in parallel. A typical
use is every component on every renderer.

| File | What it is |
|---|---|
| `Dockerfile` | Image `video-farm:1`. Base is Playwright 1.65 + Chromium, which must match `../package.json`. Adds Node, ffmpeg, Java 21 + Maven, espeak-ng, and the Kokoro-82M TTS venv with its weights from `hexgrad/Kokoro-82M` at the pinned revision. Fonts: Roboto, Noto, Liberation, Inter, DejaVu. TTS runs locally and offline: no cloud service, no credentials. |
| `farm.sh` | Host side. Commands: `image`, `sync [branch]`, `explorer <version> <renderer…>`, `job <version> <renderer> <chapter>`, `queue <file> [2]`. |
| `job.sh` | Runs inside one container. Starts the Explorer jar for the renderer on the container's own `:8640` (so jobs never share a port), runs `render.sh`, copies the frame-check sheets next to the video, and stops the Explorer. |

All state lives under `/opt/video-farm` on the host:

| Path | Contents |
|---|---|
| `mateu/` | The repository clone |
| `src/v<version>/` | Worktree of the release tag; the Explorer is built from the tag's own sources |
| `jars/explorer-<version>-<renderer>.jar` | One Explorer jar per renderer |
| `out/<version>/<renderer>/` | Videos, plus `<key>-check/` sheets |
| `logs/` | One log per job, plus `queue.log` |
| `tts-cache/<chapter>/` | Narration WAVs shared by all renderers. `tts.py` names a WAV by the hash of its text, so only the sentences that name the renderer are voiced again. |
| `m2/` | Maven cache |

```bash
# once per server (root; git and docker installed)
git clone -b master https://github.com/miguelperezcolom/mateu.git /opt/video-farm/mateu
ln -sf /opt/video-farm/mateu/media/video-season/farm/farm.sh /usr/local/bin/video-farm
video-farm image && video-farm sync master
# per release: one Explorer jar per renderer, built on the released jars from Maven Central
video-farm explorer 3.3.1 lumo aura redwood primer ui5 slds
# one video, or a queue of "<version> <renderer> <chapter>" lines (skips videos already in out/)
video-farm job 3.3.1 aura components/badge
nohup video-farm queue /opt/video-farm/q-aura.txt 2 &
```

**Load rules.** The servers this was built for also host CI runners, so:
- run **at most 2 jobs per server**;
- each container gets `--memory 6g --cpus 4` and `OMP_NUM_THREADS=4`. Without the thread cap, torch spawns one thread
  per host core inside a 4-CPU quota, and Kokoro gets about 20× slower;
- everything runs under `nice -n 10`.

Afterwards, pull `out/` back and **look at every `<key>-check/sheet-*.jpg`** before any upload, as in the season rules.
Renderer gaps (which scripts film on which renderer) are listed in the season README.
