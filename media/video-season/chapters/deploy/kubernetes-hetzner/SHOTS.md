# Deploy Mateu · 3/4 · Kubernetes on Hetzner — shots for the owner

**Status (2026-12-22):** both recorded in the owner's browser (`cloudfleet-console.mp4`, `hetzner.mp4`). Cloudfleet's
create flow has no fleet / CPU-limit step and shows no fee (fleets come after a cluster exists; fees are on
cloudfleet.ai/pricing), so the `console` narration describes the cluster types on screen.

Two scenes are the owner's screen recordings of their own consoles; the rest is the real guide and rendered
cards. **Nothing is created**: both flows are stopped before the final button (our cluster was deleted on
2026-12-22 — a short-lived cluster just for the video is the owner's call, not needed for this script).

Record a **1600×900** browser window (16:9), light theme, zoom 100 %, only the window in frame, each take a few
seconds longer than the scene. No voice needed.

## Never on screen (whole episode)

- account e-mail, avatar/profile menu, organisation name if personal
- **the project switcher and every project name other than a throwaway one — every client project**
- billing, invoices, usage, payment methods
- any existing server, load balancer, IP address (v4 or v6), SSH key name, API token, kubeconfig
- Cloudfleet: the stored Hetzner API token field, other clusters' names

**Before recording:** in Hetzner Cloud create an empty project named e.g. `demo` and record only inside it;
in Cloudfleet, an organisation with no clusters (or cut any list that shows one).

## Scene `console` (≈ 10 s) — Cloudfleet

| | |
|---|---|
| Where | console.cloudfleet.ai → Clusters → **Create cluster** |
| Do | 2 s on the plan choice (Basic / Pro, with the fee); next to the fleet step: Hetzner as provider, the **CPU limit** field (type e.g. 4, don't submit); **Cancel** |
| Must show | a managed control plane has a monthly fee; the fleet adds Hetzner servers up to a CPU limit |
| Narration over it | "Cloudfleet runs the control plane, for a monthly fee. Its fleet adds Hetzner servers when pods do not fit, up to the CPU limit you set." |
| Off-screen | the Hetzner API token input (leave empty; if the flow asks for it, stop the take before it), org name, avatar |

## Scene `hetzner` (≈ 11 s) — Hetzner Cloud

| | |
|---|---|
| Where | console.hetzner.com → project `demo` → Servers → **Add server**; then Load Balancers → **Create Load Balancer** |
| Do | pick a location (Helsinki or Nuremberg); scroll slowly through the shared x86 types with their monthly prices (cost-optimised, then regular); 1 s; open Load Balancers → Create: the LB11 line with its monthly price; **cancel both** |
| Must show | server types and the load balancer, each with its monthly price |
| Narration over it | "The nodes are Hetzner servers, billed like any other. And the load balancer in front of the ingress is billed too, even when the cluster is scaled to zero." |
| Off-screen | the project switcher (it lists every project), SSH keys section of the create form (scroll past it or stop before), the avatar menu, any "limits"/billing banner |

Note: on 2026-12-22 Hetzner's public pages marked many server types "currently unavailable". If the console
shows that too, it is fine on camera (the guide says availability varies) — just don't click a type.

## After recording

`scripts/import-clip.sh deploy/kubernetes-hetzner console <file> [start]`, same for `hetzner`, then
`SKIP_RECORD=1 KEEP=1 NO_EXPLORER=1 ./render.sh deploy/kubernetes-hetzner en`.
