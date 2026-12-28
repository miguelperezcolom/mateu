// Check partial expansion in the shared YAML layout.
use mateu::prelude::*;
use serde_json::json;

#[tokio::test]
async fn check() {
    let app = Mateu::new().definitions("src/main/resources/specs/ui").build().unwrap();
    let request = json!({"route": "/explorer/components/partial/hours-page", "consumedRoute": ""});
    let reply = app.answer(&request, &RequestContext::default()).await.unwrap();
    assert!(reply["fragments"][0]["component"].to_string().contains("Thursday late opening"));
}
