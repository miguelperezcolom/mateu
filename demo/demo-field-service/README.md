# demo-field-service — offline operation and sync (experimental)

A field technician's app. What goes offline is declared once, in
[`src/main/resources/specs/ui/offline.yaml`](src/main/resources/specs/ui/offline.yaml):

| Dataset | Direction | What |
|---|---|---|
| `products` | down (Wi-Fi only) | the parts catalogue, read-only on the phone |
| `work-orders` | both | the jobs: listed, opened, changed and created offline, synchronised later (UUID keys, `@Version` → conflicts) |
| `inspections` | up | written on site and uploaded; their `workOrderId` lookup is answered from the `work-orders` copy |

Tracks master: install the backend first (`cd backend && mvn install -DskipTests`), then
`mvn spring-boot:run` here (port **8690**).

The server side is the protocol in `design/offline/protocol.md`: four app-level actions on
`/mateu/v3/sync`:

```bash
B=http://localhost:8690/mateu/v3/sync/x
T=io.mateu.demo.fieldservice.Shell
curl -s -X POST -H 'Content-Type: application/json' $B \
  -d "{\"route\":\"\",\"serverSideType\":\"$T\",\"actionId\":\"_offline-manifest\",\"componentState\":{},\"parameters\":{}}"
# _offline-pull {"dataset":"work-orders"} · _offline-pack {"route":"/workOrders"}
# _offline-push {"dataset":"work-orders","change":{key, op, record, changedFields, baseVersion, changeId}}
#   with the header Idempotency-Key: <changeId>
```

`OfflineManifestTest` shows the same from a test, with `mateu-test`'s simulated device.
