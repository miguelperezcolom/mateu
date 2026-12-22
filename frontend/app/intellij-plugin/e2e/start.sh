#!/bin/bash
# Inside the container: a virtual screen, a window manager and the IDE (the Modux harness's start.sh).
export DISPLAY=:99 HOME=/work/home
# On aarch64 (Docker on an Apple-silicon Mac) libcef cannot be loaded late: "cannot allocate memory in static TLS
# block", and no editor page ever appears. Loaded first, it gets its TLS.
[ "$(uname -m)" = aarch64 ] && export LD_PRELOAD=/idea/jbr/lib/libcef.so
# openbox without its key bindings: they take Alt+Shift+arrows, Ctrl+Alt+arrows… before the IDE sees them
sed '/<keyboard>/,/<\/keyboard>/c\<keyboard></keyboard>' /etc/xdg/openbox/rc.xml > /work/openbox-rc.xml
Xvfb :99 -screen 0 1680x1050x24 & sleep 1; openbox --config-file /work/openbox-rc.xml &
cat > /work/idea.properties <<P
idea.config.path=/work/home/config
idea.system.path=/work/home/system
idea.plugins.path=/work/plugins
idea.log.path=/work/home/log
P
cat > /work/idea.vmoptions <<P
-Xmx2g
-Didea.trust.all.projects=true
-Dide.browser.jcef.debug.port=9222
-Didea.initially.ask.config=never
-Djb.consents.confirmation.enabled=false
-Djb.privacy.policy.text=<!--999.999-->
-Dide.show.tips.on.startup.default.value=false
-Dide.browser.jcef.sandbox.enable=false
-Dintellij.startup.wizard=false
P
# more options for one run (E2E_VM_OPTIONS="-Dfoo=1 -Dbar=2" on the docker run)
for o in ${E2E_VM_OPTIONS:-}; do echo "$o" >> /work/idea.vmoptions; done
# Chromium only listens on the container's own localhost
socat TCP-LISTEN:9333,fork,reuseaddr TCP:127.0.0.1:9222 &
# The IDE's window fills the screen, so the harness's clicks land where it expects
# (the project frame is titled after the project folder, "project – <file>")
( for _ in $(seq 1 120); do
    w=$(xdotool search --onlyvisible --name '^project' 2> /dev/null | head -1)
    [ -n "$w" ] && { sleep 2; xdotool windowmove "$w" 0 0 windowsize "$w" 1680 1050; break; }
    sleep 1
  done ) &
# E2E_MAX_SECONDS: end on our own, so a killed harness (a cancelled CI job) cannot leave the container running
IDEA_PROPERTIES=/work/idea.properties IDEA_VM_OPTIONS=/work/idea.vmoptions exec ${E2E_MAX_SECONDS:+timeout -s KILL "$E2E_MAX_SECONDS"} /idea/bin/idea.sh "$@"
