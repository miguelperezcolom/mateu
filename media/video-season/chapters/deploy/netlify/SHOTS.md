# Deploy Mateu · 1/4 · Netlify — shots for the owner

**Status (2026-12-22):** `deploys` recorded in the owner's browser (`netlify-deploys-crop.mp4`); `deploy` was
filmed by the recorder with the logged-in netlify-cli instead (no owner take needed); `site` filmed by the recorder.
The throwaway site used for `deploy` and `site` (mateu-deploy-demo) has since been **deleted**: a re-render that
re-runs those two scenes needs a fresh throwaway site (set `NETLIFY_SITE_ID_FILE` and `SITE_URL` to it). A
`SKIP_RECORD=1` render reuses the recorded frames and needs no site.

Two scenes are recorded by the owner in their own terminal/browser; the rest is local or rendered. Record a
**1600×900** window (16:9; macOS: Screenshot app → Record Selected Portion, or OBS), light theme, browser zoom
100 %, nothing but the window in frame, each take a few seconds **longer** than the scene (lengths below are
from the narration; the importer cuts from a start time you choose). No voice needed — the narration is added.

**Before recording:** a throwaway Netlify site just for this (e.g. `mateu-deploy-demo`), in a team that has no
client sites; `npx netlify-cli login` done off camera; `mvn package -Dmateu.version=3.3.0` done in
`starters/static`. Close every other tab and notification.

## Never on screen (whole episode)

- the account e-mail, avatar menu, team switcher, team name if it is personal
- billing, plan, credit usage
- any other site of the account: mateu.io itself and any client's site
- tokens: the personal access token, `NETLIFY_AUTH_TOKEN`; the **Site ID** value (Site configuration)
- `.netlify/state.json` contents; the terminal's prompt if it shows the user or machine name
  (use `PS1='$ '`)

## Scene `deploy` (≈ 10 s) — terminal

| | |
|---|---|
| Where | the owner's terminal, `cd starters/static`, prompt `$ `, font ≥ 18 pt, window 1600×900 |
| Do | `npx netlify-cli deploy --dir=target/mateu-bundle` → pick the throwaway site → wait for the **draft** URL; then `npx netlify-cli deploy --dir=target/mateu-bundle --prod` → wait for **Deploy is live!** |
| Must show | both commands and their output down to the URLs |
| Narration over it | "By hand, it is two commands with Netlify's command line. The first gives a draft address to check. With prod, the same folder is published." |
| Off-screen | the site picker must list only the throwaway site (or use `--site <name>`); no e-mail in the output (if `netlify status` style info appears, cut it) |

## Scene `site` (≈ 9 s) — recorded by the recorder, not the owner

The owner only gives the public URL of the throwaway site. Playwright films the home page, Products, and a
deep link (`/products`). Nothing account-related appears on a public site.

## Scene `deploys` (≈ 13 s) — browser, logged in

| | |
|---|---|
| Where | app.netlify.com → the throwaway site → **Deploys** |
| Do | let the list settle 2 s; hover the latest **Published** deploy (if it came from CI its message is the commit SHA); open it: the summary/log ends with "Site is live" ✨; 2 s still |
| Must show | the deploy list of that one site, one deploy's summary |
| Narration over it | "On Netlify, every deploy is listed. Open one: its summary shows the bundle's redirect rule, processed without errors. Production deploys cost credits on Netlify's plans, so deploy daily or from tags if you push often." (as recorded: the take deploys from the CLI, so no commit message) |
| Off-screen | the top-right avatar menu (keep the window narrow enough or crop it), the team switcher, Site configuration, billing banners/credit meters — if a credits banner shows, cut that take |

Optional (only if the owner wants the CI part shown live): GitHub → the repository → Settings → Secrets and
variables → Actions, showing the two secret **names** only (values are never visible there, but the page lists
every other secret name of the repo: use a demo repo).
