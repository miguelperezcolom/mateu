#!/usr/bin/env bash
# The plugin in a real IntelliJ IDEA Community, driven with a real mouse and keyboard, in a container: nothing shows
# on your desktop. The harness comes from Modux (miguelperezcolom/modux, intellij-plugin/e2e): Xvfb + openbox, xdotool
# for the input, ImageMagick `import` for the screenshots, and the embedded pages read over JCEF's DevTools port.
#
# Needs Docker (about 5 GB of memory for the container), curl, Node 22 and python3. One run takes a couple of minutes.
#
#   e2e/run.sh                 build the plugin, run every scenario
#   SKIP_BUILD=1 e2e/run.sh    reuse build/distributions
#   KEEP=1 e2e/run.sh          leave the IDE running afterwards (DevTools at http://127.0.0.1:9333/json)
#   E2E_DEVTOOLS_PORT=0        DevTools on a free port instead of 9333 (CI: runners share the host); E2E_DEVTOOLS_HOST
#                              the host address it is published on (default 127.0.0.1; a runner in a network namespace
#                              of its own reaches the host's published ports at another address); E2E_NAME names
#                              the container (default mateu-ide-e2e)
#   E2E_MAX_SECONDS=1200       the IDE (and so the container) ends by itself after that long, even if this script
#                              is killed before it can remove it (a cancelled CI job)
#   IDE_HOME=/path e2e/run.sh  a Linux IntelliJ of your own instead of the one this plugin is built against
#
# Screenshots end up in build/e2e/shots, the IDE's log in build/e2e/home/log/idea.log.
set -euo pipefail
cd "$(dirname "$0")/.."
NAME=${E2E_NAME:-mateu-ide-e2e}
export E2E_DEVTOOLS_PORT=${E2E_DEVTOOLS_PORT:-9333} E2E_DEVTOOLS_HOST=${E2E_DEVTOOLS_HOST:-127.0.0.1}
W=$PWD/build/e2e; P=$W/project; PAGE=$P/specs/ui/orders.yaml

gradle() { ./gradlew -q --no-daemon ${E2E_GRADLE_ARGS:-} "$@"; }
[ -n "${SKIP_BUILD:-}" ] || gradle buildPlugin
info=$([ -n "${IDE_HOME:-}" ] || gradle idePath)
GRADLE_IDE=$(sed -n 's/^ide=//p' <<< "$info"); VERSION=$(sed -n 's/^version=//p' <<< "$info")

# The IDE runs inside a Linux container: the one Gradle downloaded when that is a Linux build (CI), else the Linux
# build of the same version, downloaded once (checked against its published SHA-256) into ~/.cache/ide-e2e.
linux_ide() {
  if [ -n "${IDE_HOME:-}" ]; then echo "$IDE_HOME"; return; fi
  if [ "$(uname -s)" = Linux ] && [ -x "$GRADLE_IDE/bin/idea.sh" ] && [ -d "$GRADLE_IDE/jbr" ]; then echo "$GRADLE_IDE"; return; fi
  local suffix=""; [ "$(docker info --format '{{.Architecture}}')" = aarch64 ] && suffix=-aarch64
  local cache=${XDG_CACHE_HOME:-$HOME/.cache}/ide-e2e base="ideaIC-$VERSION$suffix"
  local dir=$cache/$base tgz=$cache/$base.tar.gz url="https://download.jetbrains.com/idea/$base.tar.gz"
  if [ ! -x "$dir/bin/idea.sh" ]; then
    mkdir -p "$cache"
    [ -f "$tgz" ] || { curl -fsSL --retry 3 -o "$tgz.part" "$url" && mv "$tgz.part" "$tgz"; }
    local want got; want=$(curl -fsSL --retry 3 "$url.sha256" | cut -d' ' -f1)
    got=$( (command -v sha256sum > /dev/null && sha256sum "$tgz" || shasum -a 256 "$tgz") | cut -d' ' -f1)
    [ "$want" = "$got" ] || { echo "SHA-256 of $tgz is $got, JetBrains publishes $want" >&2; rm -f "$tgz"; exit 1; }
    rm -rf "$dir.tmp"; mkdir -p "$dir.tmp"; tar -xzf "$tgz" -C "$dir.tmp" --strip-components 1; mv "$dir.tmp" "$dir"
  fi
  echo "$dir"
}
IDE=$(linux_ide)

docker build -q -t ide-e2e e2e > /dev/null
docker rm -f $NAME > /dev/null 2>&1 || true
rm -rf "$W"; mkdir -p "$W"/{home,plugins,project,shots}
cp -r e2e/project/. "$P/"; cp e2e/start.sh "$W/"
python3 -m zipfile -e "$(ls build/distributions/*.zip | head -1)" "$W/plugins"
[ -n "${KEEP:-}" ] || trap 'docker rm -f $NAME > /dev/null' EXIT
docker run -d --name $NAME --user "$(id -u):$(id -g)" --memory "${E2E_MEMORY:-5g}" --cpus "${E2E_CPUS:-2}" --shm-size 1g \
  --security-opt seccomp=unconfined -e E2E_VM_OPTIONS="${E2E_VM_OPTIONS:-}" -e E2E_MAX_SECONDS="${E2E_MAX_SECONDS:-}" -v "$IDE:/idea:ro" -v "$W:/work" \
  -p "$E2E_DEVTOOLS_HOST:$([ "$E2E_DEVTOOLS_PORT" = 0 ] || echo "$E2E_DEVTOOLS_PORT"):9333" \
  ide-e2e bash /work/start.sh /work/project /work/project/specs/ui/orders.yaml > /dev/null
# E2E_DEVTOOLS_PORT=0: a free port (CI, where several runners share a host)
[ "$E2E_DEVTOOLS_PORT" != 0 ] || E2E_DEVTOOLS_PORT=$(docker port $NAME 9333/tcp | head -1 | sed 's/.*://')

x() { docker exec -e DISPLAY=:99 $NAME "$@"; }
shot() { x import -window root "/work/shots/$1.png"; }
cdp() { node e2e/cdp.mjs $NAME "$@"; }
ve() { cdp mateu-visual-editor "$@"; }
text() { tr -d '"'; }
click() { x xdotool mousemove "$1" "$2" click 1; }
# the painted nodes of the canvas (every component it paints carries its node id)
painted() { ve eval "[...new Set(\$all('[data-node-id]').map((e) => e.getAttribute('data-node-id')))].filter((i) => i !== 've-root').sort().join(' ')" | text; }
# all the text of the canvas, through its shadow roots
canvas_text() { ve eval "(() => { const t = (r) => [...r.childNodes].map((n) => n.nodeType === 3 ? n.data : (n.shadowRoot ? t(n.shadowRoot) : '') + (n.childNodes ? t(n) : '')).join(' ');
  const c = \$one('editor-canvas'); return c ? t(c.shadowRoot ?? c) : ''; })()"; }
has_text() { canvas_text | grep -q "$1" && echo yes || echo no; }
# whether the visual editor's tab is the one shown: a page in a hidden tab sees no mouse (its visibilityState stays
# "visible", JCEF's off-screen browser is never told)
visible() { ve where '[10, 10]' > /dev/null 2>&1 && echo visible || echo hidden; }
# polls "$@" until it prints $1 or $2 seconds pass; prints what it printed last
poll() { local want=$1 secs=$2 got=""; shift 2
  for _ in $(seq 1 "$secs"); do got=$("$@" 2> /dev/null || true); [ "$got" = "$want" ] && break; sleep 1; done; echo "$got"; }
failed=0
trap 'echo "FAIL  the harness stopped at line $LINENO (see build/e2e/shots)"; shot stopped || true' ERR
check() { if [ "$2" = "$3" ]; then echo "ok    $1"; else echo "FAIL  $1: expected '$3', got '$2'"; failed=1; fi; }
# the text editor of the page: the left part of the editor area, below the tabs
TEXT_X=900; TEXT_Y=300

# 1. A specs/ui page opened while the IDE indexes (the project's first start). The text editor comes first and the
#    visual editor is the tab after it (PLACE_AFTER_DEFAULT_EDITOR); Alt+Shift+Right switches to it.
for _ in $(seq 1 120); do x xdotool search --onlyvisible --name '^project' > /dev/null 2>&1 && break; sleep 1; done
sleep 25   # until the indexing ends: a provider that is not DumbAware adds a second editor then (seen in Modux)
shot 1-open
click $TEXT_X $TEXT_Y; x xdotool key alt+shift+Right
check "the visual editor opens" "$(poll 1 60 ve count)" 1
check "and shows the page's components on its canvas" "$(poll 've-0 ve-1' 30 painted)" "ve-0 ve-1"
check "the canvas renders the page's text" "$(poll yes 10 has_text 'Hello from the harness')" yes
shot 2-visual-editor
# one visual editor, not two: the next tab is the text editor again (the page hides), and no second page appears
x xdotool key alt+shift+Right
check "the next editor tab is the text again" "$(poll hidden 10 visible)" hidden
check "still one visual editor once indexing ends" "$(ve count)" 1
x xdotool key alt+shift+Right
check "and back to the visual editor" "$(poll visible 10 visible)" visible

# 2. Canvas -> YAML: a Button added from the palette (searched by typing, then clicked) is a new component in the
#    file once saved with the IDE's own Ctrl+S, pressed while the visual editor has the focus.
read -r X Y < <(ve where "\$all('*').find((e) => !e.children.length && e.textContent.trim() === 'Insert')"); click "$X" "$Y"; sleep 1
read -r X Y < <(ve where "\$all('input').find((i) => (i.placeholder || '').startsWith('Search'))"); click "$X" "$Y"
x xdotool type --delay 40 Button; sleep 1
read -r X Y < <(ve where "\$all('button').find((b) => b.title === 'Button')"); click "$X" "$Y"
check "the palette's Button is painted on the canvas" "$(poll 've-0 ve-1 ve-2' 15 painted)" "ve-0 ve-1 ve-2"
x xdotool key ctrl+s; sleep 3
shot 3-palette-added
check "Ctrl+S in the visual editor saves the new component to the file" "$(grep -c 'actionId: actionId' "$PAGE" || true)" 1

# 3. YAML -> canvas: the text edited in the text editor (line 5, "    text: Hello…") is repainted.
x xdotool key alt+shift+Left; sleep 1; click $TEXT_X $TEXT_Y
x xdotool key ctrl+g; x xdotool search --sync --onlyvisible --name 'Go to Line' > /dev/null
x xdotool key ctrl+a; x xdotool type --delay 30 '5:11'; x xdotool key Return; sleep 1
x xdotool key shift+End; x xdotool type --delay 30 'Edited as text'
x xdotool key alt+shift+Right
check "an edit of the YAML repaints the canvas" "$(poll yes 15 has_text 'Edited as text')" yes
check "as the same Text component" "$(has_text 'Unknown metadata')" no
shot 4-yaml-edited

# 4. Nothing of the plugin's went wrong on the way: no logged error with the plugin's classes in its stack.
errors=$(awk '/ ERROR - /{e=$0; n=40; next} n>0{n--; if (/io\.mateu\.ijp/) {print e; n=0}}' "$W/home/log/idea.log" | sort -u)
[ -z "$errors" ] || echo "$errors"
check "no plugin errors in idea.log" "$(printf '%s' "$errors" | grep -c . || true)" 0
exit $failed
