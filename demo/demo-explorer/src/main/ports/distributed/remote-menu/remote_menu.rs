// Check the shared Federated console layout.
use mateu::prelude::*;
use serde_json::json;

#[tokio::test]
async fn check() {
    let app = Mateu::new().definitions("src/main/ports/distributed/remote-menu/specs/ui").build().unwrap();
    let request = json!({"route": ""});
    let reply = app.answer(&request, &RequestContext::default()).await.unwrap();
    assert!(reply["fragments"][0]["component"].to_string().contains("/inventory"));
}
