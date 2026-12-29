// Check the template emitted for the shared YAML layout.
use mateu::prelude::*;
use serde_json::json;

#[tokio::test]
async fn check() {
    let app = Mateu::new().definitions("src/main/resources/specs/ui").build().unwrap();
    let request = json!({"route": "/explorer/page-templates/advanced-create-edit-page/artwork-new", "consumedRoute": ""});
    let reply = app.answer(&request, &RequestContext::default()).await.unwrap();
    let form = &reply["fragments"][0]["component"]["metadata"];
    assert_eq!(form["template"]["type"], "AdvancedCreateEditPage");
}
