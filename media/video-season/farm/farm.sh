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
# --memory 6g --cpus 4, everything inside runs under nice -n 10. Never touches /home/runner.
#
# First time (as root, git + docker on the host):
#   git clone -b <branch> https://github.com/miguelperezcolom/mateu.git /opt/video-farm/mateu
#   ln -sf /opt/video-farm/mateu/media/video-season/farm/farm.sh /usr/local/bin/video-farm
#   video-farm image && video-farm sync <branch>
#
#   farm.sh image                         build the image (context: media/video-season, only requirements.txt)
#   farm.sh sync [branch]                 update mateu/ to origin/<branch> (default master), npm ci
#   farm.sh explorer <version> <renderer…>   worktree of tag v<version> + one Explorer jar per renderer
#   farm.sh job <version> <renderer> <chapter>   render one video (e.g. 3.3.0 redwood components/badge)
#   farm.sh queue <file> [parallel=2]     lines "<version> <renderer> <chapter>", 2 at a time; skips done ones
set -euo pipefail
F=/opt/video-farm; IMG=video-farm:1; BRANCH_DEFAULT=master
REPO=https://github.com/miguelperezcolom/mateu.git
declare -A JAR=([lumo]=mateu-vaadin [aura]=mateu-vaadin-aura [redwood]=mateu-redwood [primer]=mateu-primer [ui5]=mateu-ui5 [slds]=mateu-slds)
mkdir -p $F/{jars,out,logs,m2,src}
run() { docker run --rm --memory 6g --memory-swap 6g --cpus 4 --shm-size 1g -e OMP_NUM_THREADS=4 -e MKL_NUM_THREADS=4 -v $F:/farm -v $F/m2:/root/.m2 "$@"; }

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
  job)
    v="$2"; r="$3"; ch="$4"; key="${ch//\//-}-$r"
    run --name "vf-$v-$key" $IMG nice -n 10 /farm/mateu/media/video-season/farm/job.sh "$v" "$r" "$ch" > $F/logs/$v-$key.log 2>&1 \
      && echo "OK $v $r $ch" || { echo "FAIL $v $r $ch (logs/$v-$key.log)"; exit 1; } ;;
  queue)
    f="$2"; p="${3:-2}"; [ "$p" -le 2 ] || { echo "max 2 parallel jobs per VM"; exit 1; }
    grep -vE '^\s*(#|$)' "$f" | while read -r v r ch; do
      [ -f "$F/out/$v/$r/${ch//\//-}-$r-en-upload.mp4" ] || echo "$v $r $ch"
    done | xargs -P "$p" -L 1 "$F/mateu/media/video-season/farm/farm.sh" job | tee -a $F/logs/queue.log ;;
  *) sed -n 2,26p "$0"; exit 1 ;;
esac
