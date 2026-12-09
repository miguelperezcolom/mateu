#!/usr/bin/env bash
# Builds the static Redwood front end (for Netlify) that talks to the Mateu backend at BACKEND_URL.
#   front/build-site.sh https://mateu-native-demo-xxxx.run.app
# The backend serves Mateu's default renderer. The site is the Redwood renderer's ready-made site,
# as it comes in the io.mateu:mateu-redwood jar (static/: index.html + _redwood/), of the same Mateu
# version as the backend. Nothing is built or patched: the page names the backend in its one setting,
# <meta name="mateu-backend">, so it calls Cloud Run directly. The backend must allow the site's
# origin (MATEU_CORS_ALLOWED_ORIGINS). See https://mateu.io/deploy/renderer-on-a-cdn/
set -euo pipefail
BACKEND_URL="${1:?backend url}"; BACKEND_URL="${BACKEND_URL%/}"
here="$(cd "$(dirname "$0")" && pwd)"
project="$(cd "$here/.." && pwd)"
SITE="$here/site"

# The Mateu version the backend is built with (<mateu.version> in pom.xml), unless MATEU_VERSION says otherwise.
VERSION="${MATEU_VERSION:-$(sed -n 's:.*<mateu.version>\(.*\)</mateu.version>.*:\1:p' "$project/pom.xml" | head -1)}"
[ -n "$VERSION" ] || { echo "no <mateu.version> in pom.xml"; exit 1; }

# 1. The renderer jar, from the local Maven repository or Maven Central.
(cd "$project" && mvn -B -q dependency:copy -Dartifact="io.mateu:mateu-redwood:$VERSION" -DoutputDirectory="$here/.jar")
JAR="$here/.jar/mateu-redwood-$VERSION.jar"

# 2. Its static site. _index.html is the template a backend fills in; the site does not need it.
rm -rf "$SITE" && mkdir -p "$SITE"
unzip -q "$JAR" 'static/*' -d "$here/.jar" && cp -R "$here/.jar/static/." "$SITE/" && rm -rf "$here/.jar"
rm -f "$SITE/_index.html"

# 3. The backend, in the page's one setting.
python3 - "$SITE/index.html" "$BACKEND_URL" <<'PY'
import sys
p, backend = sys.argv[1], sys.argv[2]
s = open(p).read()
old = '<meta name="mateu-backend" content="">'
assert s.count(old) == 1, 'the mateu-backend meta tag was not found in index.html'
open(p, 'w').write(s.replace(old, f'<meta name="mateu-backend" content="{backend}">'))
PY

# The site's own address also works for the Mateu phone/desktop app (a QR of the page, a pasted link):
# it asks <site>/mateu/v3/manifest and then talks to <site>/mateu/v3/…, which Netlify proxies to the backend.
# (The page itself does not use the proxy: Netlify buffers streamed answers, and a direct call is faster.)
cat > "$SITE/_redirects" <<R
/mateu/*  $BACKEND_URL/mateu/:splat  200
R
cat > "$SITE/_headers" <<'H'
/_redwood/*
  Cache-Control: public, max-age=300
H
echo "site ready in $SITE ($(du -sh "$SITE" | cut -f1)), Mateu $VERSION -> $BACKEND_URL"
