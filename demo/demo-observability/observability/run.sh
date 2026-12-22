#!/usr/bin/env bash
# Runs the demo with the OpenTelemetry Java agent, exporting traces, metrics and logs over OTLP to
# the local LGTM stack (docker compose up -d in this folder first). Build the backend once before
# (demo/README.md), then: ./observability/run.sh
set -euo pipefail
cd "$(dirname "$0")/.."
AGENT=observability/opentelemetry-javaagent.jar
if [ ! -f "$AGENT" ]; then
  curl -sSL -o "$AGENT" \
    https://github.com/open-telemetry/opentelemetry-java-instrumentation/releases/latest/download/opentelemetry-javaagent.jar
fi
mvn -q package -DskipTests
exec java -javaagent:"$AGENT" \
  -Dotel.service.name=mateu-observability-demo \
  -Dotel.exporter.otlp.endpoint="${OTLP_ENDPOINT:-http://localhost:4318}" \
  -Dotel.exporter.otlp.protocol=http/protobuf \
  -Dotel.metric.export.interval=5000 \
  -Dotel.logs.exporter=otlp \
  -jar target/demo-observability-1.0-SNAPSHOT.jar
