#!/usr/bin/env bash
# Saves a record from a drawer in each Java starter, packaged as its README runs it. The starters'
# own CRUD edits on a page, which the browser validates; a drawer is validated by the server, with
# libraries that the packaging of a runtime may break (Micronaut's single jar lost the
# Multi-Release line of its manifest, and every save from a drawer failed). So each starter is
# copied, its Products made to edit in a drawer, packaged and started.
#
#   starters/drawer-save-test.sh                # all of them
#   starters/drawer-save-test.sh micronaut      # just one
#   MATEU_VERSION=0.0.1-MATEU starters/drawer-save-test.sh   # against that Mateu, not the pom's
set -uo pipefail
cd "$(dirname "$0")"

JAVA=${JAVA:-java}
PORT=${PORT:-18190}
work=$(mktemp -d)
pid=
trap '[[ -n $pid ]] && kill "$pid" 2>/dev/null; rm -rf "$work"' EXIT

cmd_for() {
  case $1 in
    spring-mvc|spring-webflux) echo "$JAVA -jar $work/$1/target/mateu-starter-$1-1.0.0-SNAPSHOT.jar --server.port=$PORT" ;;
    quarkus)    echo "$JAVA -Dquarkus.http.port=$PORT -jar $work/$1/target/quarkus-app/quarkus-run.jar" ;;
    micronaut)  echo "$JAVA -Dmicronaut.server.port=$PORT -jar $work/$1/target/mateu-starter-micronaut-1.0.0-SNAPSHOT.jar" ;;
    helidon-mp) echo "$JAVA -Dserver.port=$PORT -jar $work/$1/target/mateu-starter-helidon-mp.jar" ;;
  esac
}

# ask <action> <the record, as the drawer's form has it>
ask() {
  curl -s -m 20 -X POST -H 'Content-Type: application/json' "http://localhost:$PORT/mateu/v3/sync/products" \
    -d "{\"serverSideType\":\"com.example.app.Products\",\"route\":\"/products\",\"consumedRoute\":\"\",\"actionId\":\"$1\",\"componentState\":$2,\"parameters\":{\"initiatorState\":$2}}"
}

failed=0
for s in ${*:-spring-mvc spring-webflux quarkus micronaut helidon-mp}; do
  mkdir "$work/$s"
  tar cf - --exclude target "$s" | tar xf - -C "$work"
  rm -rf "$work/$s/src/test"
  products=$(grep -rl 'class Products ' "$work/$s/src/main/java")
  # the class's last brace makes room for the override
  { sed '$d' "$products"; printf '  @Override\n  public boolean editInDrawer() {\n    return true;\n  }\n}\n'; } >"$work/Products"
  mv "$work/Products" "$products"
  # in the copy's pom, not with -D: Quarkus's build reads the pom's own property
  if [[ -n ${MATEU_VERSION:-} ]]; then
    sed "s#<mateu.version>[^<]*<#<mateu.version>$MATEU_VERSION<#" "$work/$s/pom.xml" >"$work/pom" && mv "$work/pom" "$work/$s/pom.xml"
  fi
  if ! mvn -B -q package -DskipTests --file "$work/$s/pom.xml" >"$work/$s.build" 2>&1; then
    echo "✘ $s: does not build with its CRUD in a drawer"; tail -20 "$work/$s.build"; failed=1; continue
  fi
  $(cmd_for "$s") >"$work/$s.log" 2>&1 &
  pid=$!
  for _ in $(seq 1 60); do
    [[ "$(ask search '{}' 2>/dev/null)" == *"Espresso machine"* ]] && break
    kill -0 "$pid" 2>/dev/null || break
    sleep 1
  done
  ok=1
  created=$(ask create '{"id":"P-900","name":"Made in a drawer","price":5,"status":"Available"}')
  [[ "$(ask search '{}')" == *"Made in a drawer"* ]] || { echo "✘ $s: a drawer does not create: ${created:0:300}"; ok=0; }
  saved=$(ask save '{"id":"P-001","_recordId":"P-001","name":"Saved in a drawer","price":5,"status":"Available"}')
  [[ "$(ask search '{}')" == *"Saved in a drawer"* ]] || { echo "✘ $s: a drawer does not save: ${saved:0:300}"; ok=0; }
  ask create '{"id":"P-901","name":"Refused in a drawer","price":-4,"status":"Available"}' >/dev/null
  [[ "$(ask search '{}')" != *"Refused in a drawer"* ]] || { echo "✘ $s: a drawer saves a price below its minimum"; ok=0; }
  kill "$pid" 2>/dev/null; wait "$pid" 2>/dev/null; pid=
  if [[ $ok == 1 ]]; then
    echo "✔ $s: a drawer creates, saves, and refuses a value that is not valid"
  else
    echo "  log:"; grep -m3 -E 'Exception|Error' "$work/$s.log"; tail -15 "$work/$s.log"; failed=1
  fi
done
exit $failed
