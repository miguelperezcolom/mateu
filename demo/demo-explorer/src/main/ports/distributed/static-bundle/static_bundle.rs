// Check the shared Help Center layout.
use mateu::prelude::*;
use serde_json::json;

#[tokio::test]
async fn check() {
    let app = Mateu::new().definitions("remotes/static-remote/src/main/resources/specs/ui").build().unwrap();
    let request = json!({"route": "/faq", "consumedRoute": ""});
    let reply = app.answer(&request, &RequestContext::default()).await.unwrap();
    assert!(reply["fragments"][0]["component"].to_string().contains("Frequently asked questions"));
}
