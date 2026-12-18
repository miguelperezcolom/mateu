#!/usr/bin/env bash
# The conformance matrix in one command (conformance/matrix/README.md, docs: "Quality and testing").
#
#   conformance/matrix/run.sh                                  Vaadin on Spring MVC + Python + TypeScript
#   conformance/matrix/run.sh --renderers vaadin,aura,primer --backends mvc,webflux,python
#   conformance/matrix/run.sh --all                            every renderer and backend this machine can run
#   conformance/matrix/run.sh --full                           + dark, tablet, 320 px views and 100 fuzz cases
#
# Renderers: vaadin aura redwood primer ui5 slds        (web)
#            rn                                         (React Native's web build; with a port backend)
# Backends:  mvc webflux quarkus micronaut helidon      (Java adapters, serving sample1 + the gallery)
#            python ts dotnet                           (the ports, serving conformance/matrix/specs/ui)
#            static                                     (the gallery exported as a static bundle)
#
# What it runs: the backend contract diff over every backend (reference: mvc), then the browser
# matrix PAIRWISE — every renderer on the first backend, the first renderer on every backend
# (--product: every renderer on every backend) — and writes conformance/matrix/report/index.html.
#
# Options: --no-build (reuse built jars), --routes a,b (some gallery pages), --keep (leave the
# servers running), --baseline-shots <dir> (visual diff against a previous run's shots),
# --update-baseline (write the ratchet from this run: reviewed, and Linux CI is the reference).
# Env: MVN (default mvn), MAVEN_REPO (a local repository to install into), PYTHON (python3.12+),
# DOTNET (dotnet; falls back to the mcr.microsoft.com/dotnet/sdk:10.0 container), PORT_BASE (18900).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT"

RENDERERS=vaadin
BACKENDS=mvc,python,ts
BUILD=1 FULL=0 KEEP=0 PRODUCT=0 ROUTES="" BASESHOTS="" UPDATE=0
while [ $# -gt 0 ]; do
  case "$1" in
    --renderers) RENDERERS=$2; shift ;;
    --backends) BACKENDS=$2; shift ;;
    --all) RENDERERS=vaadin,aura,redwood,primer,ui5,slds; BACKENDS=mvc,webflux,quarkus,micronaut,helidon,python,ts,dotnet,static ;;
    --full) FULL=1 ;;
    --product) PRODUCT=1 ;;
    --no-build) BUILD=0 ;;
    --keep) KEEP=1 ;;
    --routes) ROUTES=$2; shift ;;
    --baseline-shots) BASESHOTS=$2; shift ;;
    --update-baseline) UPDATE=1 ;;
    -h|--help) sed -n 2,25p "$0"; exit 0 ;;
    *) echo "unknown option $1"; exit 2 ;;
  esac
  shift
done

MVN=${MVN:-mvn}
MVN_ARGS=(-B -q -Dgpg.skip=true -Dmaven.javadoc.skip=true)
[ -n "${MAVEN_REPO:-}" ] && MVN_ARGS+=("-Dmaven.repo.local=$MAVEN_REPO" "-Dmaven.repo.local.tail=$HOME/.m2/repository")
REPO_DIR=${MAVEN_REPO:-$HOME/.m2/repository}
PYTHON=${PYTHON:-python3}
PORT_BASE=${PORT_BASE:-18900}
LOGS="$ROOT/conformance/matrix/results/logs"
mkdir -p "$LOGS"
PIDS=()
cleanup() {
  [ "$KEEP" = 1 ] && { echo "servers left running: ${PIDS[*]:-}"; return; }
  for p in "${PIDS[@]:-}"; do [ -n "$p" ] && kill "$p" 2>/dev/null || true; done
  docker rm -f mateu-matrix-dotnet >/dev/null 2>&1 || true
}
trap cleanup EXIT

IFS=, read -r -a RS <<< "$RENDERERS"
IFS=, read -r -a BS <<< "$BACKENDS"
jar_of_renderer() { case "$1" in vaadin) echo mateu-vaadin ;; aura) echo mateu-vaadin-aura ;; redwood) echo mateu-redwood ;; *) echo "mateu-$1" ;; esac; }
renderer_jar() { local a; a=$(jar_of_renderer "$1"); echo "$REPO_DIR/io/mateu/$a/0.0.1-MATEU/$a-0.0.1-MATEU.jar"; }

# ── build ───────────────────────────────────────────────────────────────────────────────────
if [ "$BUILD" = 1 ]; then
  echo "▸ building the backend"
  $MVN "${MVN_ARGS[@]}" install -DskipTests --file backend/pom.xml
  for r in "${RS[@]}"; do
    case "$r" in primer|ui5|slds)
      echo "▸ building the $r renderer from source"
      (cd "frontend/web/monorepo/apps/$r" && npm ci --ignore-scripts --no-audit --no-fund && npm run copy)
      $MVN "${MVN_ARGS[@]}" install -DskipTests --file backend/pom.xml -pl "shared/frontend/$r" ;;
    esac
  done
  echo "▸ building the SUT (sample1 carries the gallery)"
  $MVN "${MVN_ARGS[@]}" install -Dmaven.test.skip=true --file e2e/sut/pom.xml -pl modules/sample1
fi
node conformance/matrix/gallery.mjs

# ── start ───────────────────────────────────────────────────────────────────────────────────
# bash 3.2 (macOS) has no associative arrays: URL_<backend>_<renderer> variables instead
seturl() { eval "URL_${1}_${2}=\$3"; }
geturl() { eval "echo \${URL_${1}_${2}:-}"; }
port=$PORT_BASE
wait_up() {
  for _ in $(seq 1 120); do curl -s -o /dev/null "$1" && return 0; sleep 2; done
  echo "✗ $1 did not answer in 4 minutes (logs in $LOGS)"; return 1
}
java_app() { # app renderer backend → starts it, sets its URL
  local app=$1 r=$2 dir jar args
  # mvc-app1 takes any renderer (-Dmateu.renderer); the other adapters' SUTs serve Vaadin
  if [ "$app" = mvc-app1 ]; then dir="target-matrix-$r"; else dir=target; fi
  if [ "$app" != mvc-app1 ] && [ "$r" != vaadin ]; then echo "✗ $app serves the vaadin renderer only (use mvc for $r)"; exit 2; fi
  if [ "$BUILD" = 1 ] || [ ! -d "e2e/sut/apps/$app/$dir" ]; then
    echo "▸ building $app with $r"
    if [ "$app" = mvc-app1 ]; then
      $MVN "${MVN_ARGS[@]}" package -Dmaven.test.skip=true --file e2e/sut/pom.xml -pl "apps/$app" -Dmateu.renderer="$(jar_of_renderer "$r")" -Dsut.build.dir="$dir"
    else
      $MVN "${MVN_ARGS[@]}" package -Dmaven.test.skip=true --file e2e/sut/pom.xml -pl "apps/$app"
    fi
  fi
  case "$app" in
    quarkus-app1) jar="e2e/sut/apps/$app/$dir/quarkus-app1-1.0.0-SNAPSHOT-runner.jar"; args="-Dquarkus.http.port=$port" ;;
    micronaut-app1) jar="e2e/sut/apps/$app/$dir/$app-1.0.0-SNAPSHOT.jar"; args="-Dmicronaut.server.port=$port" ;;
    helidon-app1) jar="e2e/sut/apps/$app/$dir/helidon-app1.jar"; args="-Dserver.port=$port" ;;
    *) jar="e2e/sut/apps/$app/$dir/$app-1.0.0-SNAPSHOT.jar"; args="-Dserver.port=$port" ;;
  esac
  java $args -jar "$jar" > "$LOGS/$app-$r.log" 2>&1 & PIDS+=($!)
  seturl "$3" "$r" "http://localhost:$port"; port=$((port + 1))
}
port_app() { # backend renderer
  local b=$1 r=$2 ui; ui=$(renderer_jar "$r")
  local specs="$ROOT/conformance/matrix/specs/ui"
  case "$b" in
    python)
      [ -d conformance/matrix/results/pyvenv ] || { "$PYTHON" -m venv conformance/matrix/results/pyvenv && conformance/matrix/results/pyvenv/bin/pip install -q -e backend/python uvicorn; }
      MATEU_SPECS_DIR=$specs MATEU_UI=$ui conformance/matrix/results/pyvenv/bin/uvicorn --app-dir conformance/matrix/servers python_gallery:app --port "$port" > "$LOGS/python-$r.log" 2>&1 & PIDS+=($!) ;;
    ts)
      [ -d backend/typescript/dist ] || (cd backend/typescript && npm ci --ignore-scripts --no-audit --no-fund && npm run build)
      MATEU_SPECS_DIR=$specs MATEU_UI=$ui PORT=$port node conformance/matrix/servers/ts_gallery.mjs > "$LOGS/ts-$r.log" 2>&1 & PIDS+=($!) ;;
    dotnet)
      if command -v "${DOTNET:-dotnet}" > /dev/null; then
        MATEU_SPECS_DIR=$specs MATEU_UI=$ui GALLERY_URL="http://0.0.0.0:$port" "${DOTNET:-dotnet}"  # NOSONAR local test server, plain http on purpose run --project conformance/matrix/servers/dotnet > "$LOGS/dotnet-$r.log" 2>&1 & PIDS+=($!)
      else
        docker rm -f mateu-matrix-dotnet >/dev/null 2>&1 || true
        gurl="http://0.0.0.0:$port"  # NOSONAR local test server, plain http on purpose
        docker run -d --name mateu-matrix-dotnet -p "$port:$port" -v "$ROOT:/repo" -v "$ui:/ui/renderer.jar" -e MATEU_SPECS_DIR=/repo/conformance/matrix/specs/ui \
          -e MATEU_UI=/ui/renderer.jar -e GALLERY_URL="$gurl" -e DOTNET_CLI_TELEMETRY_OPTOUT=1 -w /repo mcr.microsoft.com/dotnet/sdk:10.0 \
          dotnet run --project conformance/matrix/servers/dotnet > /dev/null
      fi ;;
    static)
      [ -d conformance/matrix/results/pyvenv ] || { "$PYTHON" -m venv conformance/matrix/results/pyvenv && conformance/matrix/results/pyvenv/bin/pip install -q -e backend/python uvicorn; }
      rm -rf "conformance/matrix/results/static-$r"
      conformance/matrix/results/pyvenv/bin/python -m mateu_ui.bundle --specs "$specs" --ui "$ui" --out "conformance/matrix/results/static-$r" -q
      node e2e/cdn-static-server.mjs --dir "conformance/matrix/results/static-$r" --port "$port" > "$LOGS/static-$r.log" 2>&1 & PIDS+=($!) ;;
  esac
  seturl "$b" "$r" "http://localhost:$port"; port=$((port + 1))
}
rn_web() { # backend → the React Native web build in front of a port backend (same origin via the proxy)
  local b=$1 backend_url rn_port
  case "$b" in python|ts|dotnet) ;; *) echo "✗ rn runs against a port backend (python, ts, dotnet): the Java SUT mounts the gallery under /gallery"; exit 2 ;; esac
  port_app "$b" vaadin; backend_url=$(geturl "$b" vaadin)
  rn_port=$port; port=$((port + 1))
  # the backend URL is baked into the export (EXPO_PUBLIC_*): export again when the port changes
  if [ "$BUILD" = 1 ] || [ "$(cat conformance/matrix/results/rn-web/.port 2>/dev/null)" != "$rn_port" ]; then
    echo "▸ exporting the React Native web build"
    (cd frontend/app/react-native && npm ci --ignore-scripts --no-audit --no-fund && \
      EXPO_PUBLIC_MATEU_BACKEND_URL="http://localhost:$rn_port" npx expo export -p web --clear --output-dir "$ROOT/conformance/matrix/results/rn-web") && \
      echo "$rn_port" > conformance/matrix/results/rn-web/.port
  fi
  node e2e/cdn-static-server.mjs --dir conformance/matrix/results/rn-web --port "$rn_port" --proxy "$backend_url" > "$LOGS/rn-$b.log" 2>&1 & PIDS+=($!)
  seturl "$b" rn "http://localhost:$rn_port"
}
start() { # backend renderer
  [ "$2" = rn ] && { rn_web "$1"; return; }
  case "$1" in
    mvc) java_app mvc-app1 "$2" mvc ;; webflux) java_app webflux-app1 "$2" webflux ;; quarkus) java_app quarkus-app1 "$2" quarkus ;;
    micronaut) java_app micronaut-app1 "$2" micronaut ;; helidon) java_app helidon-app1 "$2" helidon ;;
    *) port_app "$1" "$2" ;;
  esac
}

PAIRS=()
for r in "${RS[@]}"; do
  if [ "$r" = rn ]; then
    # the React Native web build talks to a port backend (the Java SUT mounts the gallery under /gallery)
    for b in "${BS[@]}"; do case "$b" in python|ts|dotnet) PAIRS+=("$b@rn"); break ;; esac; done
    continue
  fi
  for b in "${BS[@]}"; do
    if [ "$PRODUCT" = 1 ] || [ "$b" = "${BS[0]}" ] || [ "$r" = "${RS[0]}" ]; then PAIRS+=("$b@$r"); fi
  done
done
echo "▸ starting ${#PAIRS[@]} servers: ${PAIRS[*]}"
# MATRIX_BROWSER_BACKENDS=a,b: the browser checks only these backends (the others still answer the
# contract diff) — what the per-PR job uses to stay fast
if [ -n "${MATRIX_BROWSER_BACKENDS:-}" ]; then
  KEEP=()
  for p in "${PAIRS[@]}"; do case ",$MATRIX_BROWSER_BACKENDS," in *",${p%@*},"*) KEEP+=("$p") ;; esac; done
  BROWSER_PAIRS=("${KEEP[@]}")
else
  BROWSER_PAIRS=("${PAIRS[@]}")
fi
# the contract diff needs every backend up, with the first renderer
for b in "${BS[@]}"; do
  case " ${PAIRS[*]} " in *" $b@"*) ;; *) [ "$b" != static ] && PAIRS+=("$b@${RS[0]}") ;; esac
done
for p in "${PAIRS[@]}"; do start "${p%@*}" "${p#*@}"; done
for p in "${PAIRS[@]}"; do wait_up "$(geturl "${p%@*}" "${p#*@}")/gallery/overview"; done

# ── contract diff (first renderer's servers: the wire does not depend on the renderer) ─────
WIRE_ARGS=()
for b in "${BS[@]}"; do [ "$b" != static ] && WIRE_ARGS+=(--backend "$b=$(geturl "$b" "${RS[0]}")"); done
[ -n "$ROUTES" ] && WIRE_ARGS+=(--routes "$ROUTES")
set +e
WIRE_RC=0
if [ "${#WIRE_ARGS[@]}" -ge 4 ]; then node conformance/matrix/wire-diff.mjs "${WIRE_ARGS[@]}" --reference "${BS[0]}"; WIRE_RC=$?; fi

# ── browser matrix ──────────────────────────────────────────────────────────────────────────
MATRIX=""
for p in "${BROWSER_PAIRS[@]}"; do MATRIX="$MATRIX,${p#*@}@${p%@*}=$(geturl "${p%@*}" "${p#*@}")"; done
export MATRIX=${MATRIX#,}
[ -n "$ROUTES" ] && export MATRIX_ROUTES=$ROUTES
[ "$FULL" = 1 ] && export MATRIX_VIEWS=full MATRIX_FUZZ=${MATRIX_FUZZ:-100}
[ "$UPDATE" = 1 ] && export MATRIX_BASELINE_WRITE=true
rm -rf e2e/matrix-results
(cd e2e && npx --no -- playwright test tests/matrix --reporter=line --workers="${MATRIX_WORKERS:-4}")
PW_RC=$?
# a run that checked no page is a broken run, not a green one
if [ -z "$(ls -A e2e/matrix-results/pages 2>/dev/null)" ]; then echo "✗ no gallery page was checked"; PW_RC=1; fi
[ "$UPDATE" = 1 ] && node conformance/matrix/baseline.mjs
REPORT_ARGS=()
[ -n "$BASESHOTS" ] && REPORT_ARGS+=(--baseline-shots "$BASESHOTS")
node conformance/matrix/report.mjs ${REPORT_ARGS[@]+"${REPORT_ARGS[@]}"}
echo "open conformance/matrix/report/index.html"
exit $(( WIRE_RC || PW_RC ))
