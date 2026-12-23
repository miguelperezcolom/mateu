#!/usr/bin/env bash
# Mateu video-season render farm (host side). Everything lives under /opt/video-farm:
#   mateu/      clone of the mateu repo on the pipeline branch (media/video-season: scripts, build/, this farm/)
#   src/vX.Y.Z/ worktree of the release tag: the Explorer is built from the tag's own sources
#   jars/       explorer-<version>-<renderer>.jar
#   out/<version>/<renderer>/   the finished videos (mp4, -upload.mp4, srt, thumb, youtube.md)
#   logs/       one log per job;  m2/  the Maven cache
#   tts-cache/<chapter>/  Kokoro WAVs shared by all renderers (tts.py names a WAV by the hash of its text,
#               so only the sentences that name the renderer are voiced again)
# Load rules (shared CI runners on these VMs): at most 2 jobs at a time per VM, each container
# --memory 6g --cpus 4 --cpu-shares 64 (CI wins when the CPU is short; nice inside the container alone does
# not lower the container), everything inside under nice -n 10; while the VM's load is above 16, `queue`
# runs ONE job at a time. Never touches /home/runner.
#
# First time (as root, git + docker on the host):
#   git clone -b <branch> https://github.com/miguelperezcolom/mateu.git /opt/video-farm/mateu
#   ln -sf /opt/video-farm/mateu/media/video-season/farm/farm.sh /usr/local/bin/video-farm
#   video-farm image && video-farm sync <branch>
#
#   farm.sh image                         build the image (context: media/video-season, only requirements.txt)
#   farm.sh sync [branch]                 update mateu/ to origin/<branch> (default master), npm ci
#   farm.sh explorer <version> <renderer…>   worktree of tag v<version> + one Explorer jar per renderer
#   farm.sh test-src <name> <base> <branch…>   TEST builds only: worktree src/<name> of origin/<base> with
#                                         origin/<branch…> merged (e.g. r331-dt release/3.3.1 feat/data-mateu-type)
#   farm.sh explorer-src <name> <renderer…>  mvn install of src/<name>/backend (0.0.1-MATEU) + Explorer jars
#                                         jars/explorer-<name>-<renderer>.jar (dry runs: farm.sh job <name> …)
#   farm.sh dry <version> <renderer> <chapter>   a dry run: TTS, checks and the recording only (RECORD_ONLY)
#   farm.sh dryqueue <file> [parallel]    dry runs of a queue file (lines as for queue); results in logs/dry.log
#                                         (each run waits while /opt/video-farm/hold exists or the load > MAX_LOAD)
#   farm.sh job <version> <renderer> <chapter>   render one video (e.g. 3.3.0 redwood components/badge)
#   farm.sh queue <file> [parallel=2]     lines "<version> <renderer> <chapter>", 2 at a time; skips done ones
set -euo pipefail
F=/opt/video-farm; IMG=video-farm:1; BRANCH_DEFAULT=master
REPO=https://github.com/miguelperezcolom/mateu.git
declare -A JAR=([lumo]=mateu-vaadin [aura]=mateu-vaadin-aura [redwood]=mateu-redwood [primer]=mateu-primer [ui5]=mateu-ui5 [slds]=mateu-slds)
mkdir -p $F/{jars,out,logs,m2,src}
# FARM_CPUS (default 4): CPUs per container; lower it while CI on the VM needs them
C=${FARM_CPUS:-4}
run() { docker run --rm --cpu-shares 64 --memory 6g --memory-swap 6g --cpus $C --shm-size 1g -e OMP_NUM_THREADS=$C -e MKL_NUM_THREADS=$C -v $F:/farm -v $F/m2:/root/.m2 "$@"; }

case "${1:-}" in
  image) docker build -t $IMG -f $F/mateu/media/video-season/farm/Dockerfile $F/mateu/media/video-season ;;
  sync)
    b="${2:-$BRANCH_DEFAULT}"
    [ -d $F/mateu/.git ] || git clone --filter=blob:none -b "$b" $REPO $F/mateu
    git -C $F/mateu fetch -q origin "$b" --tags && git -C $F/mateu checkout -q "$b" && git -C $F/mateu reset -q --hard "origin/$b"
    run -w /farm/mateu/media/video-season $IMG nice -n 10 npm ci --no-audit --no-fund
    git -C $F/mateu log --oneline -1 ;;
  explorer)
    v="$2"; shift 2
    [ -d $F/src/v$v ] || git -C $F/mateu worktree add -f $F/src/v$v "v$v"
    for r in "$@"; do
      a="${JAR[$r]:?unknown renderer $r}"
      run -w /farm/src/v$v/demo/demo-explorer $IMG nice -n 10 \
        mvn -B -q clean package -DskipTests -Dmateu.version=$v -Dmateu.renderer=$a
      cp $F/src/v$v/demo/demo-explorer/target/demo-explorer-1.0-SNAPSHOT.jar $F/jars/explorer-$v-$r.jar
      echo "built jars/explorer-$v-$r.jar"
    done ;;
  test-src)
    n="$2"; base="$3"; shift 3
    git -C $F/mateu fetch -q origin "$base" "$@"
    rm -rf $F/src/$n; git -C $F/mateu worktree prune; git -C $F/mateu worktree add -f --detach $F/src/$n "origin/$base"
    for br in "$@"; do git -C $F/src/$n -c user.name=farm -c user.email=farm@localhost merge -q --no-edit "origin/$br"; done
    git -C $F/src/$n log --oneline -1 ;;
  explorer-src)
    n="$2"; shift 2
    # the backend's build needs Maven 3.9+ (the image's apt Maven is older): one kept in /opt/video-farm/maven
    [ -x $F/maven/bin/mvn ] || { mkdir -p $F/maven && curl -fsSL https://archive.apache.org/dist/maven/maven-3/3.9.11/binaries/apache-maven-3.9.11-bin.tar.gz | tar -xz -C $F/maven --strip-components=1; }
    run -w /farm/src/$n $IMG nice -n 10 /farm/maven/bin/mvn -B -q install -DskipTests -Djacoco.skip=true -Dgpg.skip=true -Dmaven.javadoc.skip=true --file backend/pom.xml
    for r in "$@"; do
      a="${JAR[$r]:?unknown renderer $r}"
      run -w /farm/src/$n/demo/demo-explorer $IMG nice -n 10 \
        /farm/maven/bin/mvn -B -q clean package -DskipTests -Dmateu.version=0.0.1-MATEU -Dmateu.renderer=$a
      cp $F/src/$n/demo/demo-explorer/target/demo-explorer-1.0-SNAPSHOT.jar $F/jars/explorer-$n-$r.jar
      echo "built jars/explorer-$n-$r.jar"
    done ;;
  dry)
    v="$2"; r="$3"; ch="$4"; key="${ch//\//-}-$r"
    # CI first: wait while $F/hold exists (releases being pushed) or the load is above MAX_LOAD (if set)
    while [ -f $F/hold ] || { [ -n "${MAX_LOAD:-}" ] && [ "$(cut -d' ' -f1 /proc/loadavg | cut -d. -f1)" -gt "$MAX_LOAD" ]; }; do sleep 30; done
    run --name "vf-dry-$v-$key" -e RECORD_ONLY=1 $IMG nice -n 10 /farm/mateu/media/video-season/farm/job.sh "$v" "$r" "$ch" > $F/logs/dry-$v-$key.log 2>&1 \
      && echo "OK $v $r $ch" || { echo "FAIL $v $r $ch (logs/dry-$v-$key.log)"; exit 1; } ;;
  dryqueue)
    f="$2"; p="${3:-1}"; [ "$p" -le 2 ] || { echo "max 2 parallel jobs per VM"; exit 1; }
    # a line that already passed (an OK line in logs/dry.log) is not run again
    touch $F/logs/dry.log
    grep -vE '^\s*(#|$)' "$f" | while read -r line; do grep -qxF "OK $line" $F/logs/dry.log || echo "$line"; done | xargs -P "$p" -L 1 "$F/mateu/media/video-season/farm/farm.sh" dry | tee -a $F/logs/dry.log ;;
  job)
    v="$2"; r="$3"; ch="$4"; key="${ch//\//-}-$r"
    run --name "vf-$v-$key" $IMG nice -n 10 /farm/mateu/media/video-season/farm/job.sh "$v" "$r" "$ch" > $F/logs/$v-$key.log 2>&1 \
      && echo "OK $v $r $ch" || { echo "FAIL $v $r $ch (logs/$v-$key.log)"; exit 1; } ;;
  queue)
    f="$2"; p="${3:-2}"; [ "$p" -le 2 ] || { echo "max 2 parallel jobs per VM"; exit 1; }
    # CI has priority: above a load of 16 only one job at a time (checked when the queue starts)
    load=$(cut -d' ' -f1 /proc/loadavg); if [ "${load%.*}" -ge 16 ]; then p=1; echo "load $load: 1 job at a time"; fi
    grep -vE '^\s*(#|$)' "$f" | while read -r v r ch; do
      [ -f "$F/out/$v/$r/${ch//\//-}-$r-en-upload.mp4" ] || echo "$v $r $ch"
    done | xargs -P "$p" -L 1 "$F/mateu/media/video-season/farm/farm.sh" job | tee -a $F/logs/queue.log ;;
  *) sed -n 2,26p "$0"; exit 1 ;;
esac
