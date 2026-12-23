# Mateu video season — the pipeline

Renders the videos of the season planned in [`design/video-season/README.md`](../../design/video-season/README.md):
every component, page template and feature, per renderer. It is the pipeline of the Mateu deep dives
(`mateu-native-demo/video`, itself a copy of the EventConductor video pipeline) moved into this repository and
generalised: one script per video, the renderer is a parameter.

```bash
./setup.sh                                   # once: Playwright + Chromium, fonts, the Kokoro TTS venv (build/tools)
cd ../../demo/demo-explorer && mvn package -DskipTests && java -jar target/demo-explorer-1.0-SNAPSHOT.jar   # :8640
RENDERER=lumo ./render.sh components/text-fields en
#  → build/out/components-text-fields-lumo-en.mp4         master (1920×1080, 30 fps, H.264 CRF 18, AAC, no music)
#    build/out/components-text-fields-lumo-en-upload.mp4  ≤ 10 MB copy for the Chrome-extension upload (two-pass x264)
#    build/out/components-text-fields-lumo-en.srt         subtitles (sidecar, never burned in)
#    build/out/components-text-fields-lumo-thumb.png      thumbnail 1280×720
#    build/out/components-text-fields-lumo-youtube.md     title, description, chapters, notes — for review, nothing is uploaded
#    build/components-text-fields-lumo/en/check/sheet-*.jpg   a frame every 3 s: LOOK at them before any upload
```

| Piece | What it does |
|---|---|
| `chapters/<family>/<slug>/script.json` | scenes + narration (renderer-neutral: `%RENDERER%` is replaced by the renderer's name, spoken and written) |
| `chapters/<family>/<slug>/strings.en.json` | on-screen text of the title/close cards and the pills |
| `chapters/<family>/<slug>/live.mjs` | what is filmed in the running Explorer (Playwright, paused clock, frame by frame) |
| `scripts/explorer.mjs` | helpers for the Explorer: the viewport, scrolling its container, waiting, the window title |
| `scenes/renderers.json` | the renderers: written name, spoken name, the Maven artifact |
| `scripts/tts.py` | Kokoro `af_heart` (EN), one WAV per sentence, cached |
| `scripts/record-live.mjs` → `scripts/render-video.mjs` → `scripts/mix.py`, `srt.mjs`, `assemble.sh` | record, composite, mix, mux |
| `scripts/upload-size.sh` | the ≤ 10 MB upload copy |
| `scripts/check-frames.sh` | the frame-check sheets |
| `scripts/import-clip.sh` | a hand-made screen recording (a cloud console the recorder cannot log in to) as the frames of one live scene — see `chapters/deploy/README.md` |

Env: `RENDERER` (lumo), `PORT` (8640), `NO_EXPLORER=1` (a video that films no Explorer, e.g. the deploy series), `OUT`, `TOOLS` (the Kokoro venv; any existing one works, e.g. the
EventConductor pipeline's), `SKIP_RECORD=1` + `KEEP=1` (re-render without re-filming), `ONLY=scene,…`,
`COLOR_SCHEME` (light). By default the intermediate frames and WAVs are deleted after each video (disk).

Rules (see the season README): real product only, claims match the product, frame-check every video, a defect
that cannot be recorded around is a product bug (note it, fix it, re-record — never paint over it).
Scripts that press a button running a server action are filmed on 3.2.0 or later (the busy button: a spinner in the button instead of the 3.1.x page-wide veil).

Another renderer: start the Explorer with it (`mvn clean spring-boot:run -Dmateu.renderer=<artifact>`) and run
`RENDERER=<id> ./render.sh …`. Not every script films every renderer yet: 44 of the
112 component scripts use only accessible roles and text and film any web renderer, but 68 locate their subject by a
`vaadin-*` or `mateu-*` tag, which exists only on Lumo and Aura (Redwood draws `oj-*`, Primer/UI5/SLDS the shared React
views). Where a renderer differs, the difference goes in the script with a comment, or the gap is named in the video.
`%OTHER_RENDERERS%` in a narration is every other renderer's spoken name ("A, B, C or D"), for the closing line.

Many videos at once, on Linux servers: [`farm/`](farm/README.md) (a container with everything above, one Explorer per
job, two jobs per server).
