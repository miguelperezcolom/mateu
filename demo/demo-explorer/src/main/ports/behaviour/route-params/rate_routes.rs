// The YAML registry pins each channel and supplies default currency and nights.
use mateu::prelude::*;
use serde_json::json;

#[tokio::test]
async fn channels() {
    let app = Mateu::new().definitions("src/main/ports/behaviour/route-params/specs/ui").build().unwrap();
    for (segment, channel) in [("web", "web"), ("agents", "travel agents")] {
        let request = json!({
            "route": format!("/rates/{segment}/palma"), "consumedRoute": "",
            "componentState": {"channel": "staff"}
        });
        let page = app.answer(&request, &RequestContext::default()).await.unwrap();
        let fragment = &page["fragments"][0];
        assert_eq!(fragment["state"]["channel"], channel);
        assert_eq!(fragment["state"]["hotel"], "palma");
    }
}
