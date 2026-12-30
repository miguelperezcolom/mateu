// Check the title of the shared gallery page.
use mateu::prelude::*;
use serde_json::json;

#[tokio::test]
async fn check() {
    let app = Mateu::new().definitions("../../conformance/matrix/specs/ui").build().unwrap();
    let request = json!({"route": "/gallery/overview", "consumedRoute": ""});
    let reply = app.answer(&request, &RequestContext::default()).await.unwrap();
    assert!(reply["fragments"][0]["component"].to_string().contains("Overview"));
}
