// Check the shared Client resolution layout.
use mateu::prelude::*;
use serde_json::json;

#[tokio::test]
async fn check() {
    let app = Mateu::new().definitions("src/main/ports/distributed/client-vs-server/specs/ui").build().unwrap();
    let request = json!({"route": "/page", "consumedRoute": ""});
    let reply = app.answer(&request, &RequestContext::default()).await.unwrap();
    assert!(reply["fragments"][0]["component"].to_string().contains("/mf-fast"));
}
