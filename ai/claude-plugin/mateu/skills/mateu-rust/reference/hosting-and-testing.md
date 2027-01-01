# Hosting and testing (Rust)

- `mateu::axum::serve_at(mateu, "127.0.0.1:8080")` serves the screens; `mateu::axum::router(mateu)`
  is an axum `Router` to merge with yours; `mateu::http::Http` serves any other web server.
- `HttpOptions`: `base_url`, `cors_origins` (CORS is off without it, or
  `MATEU_CORS_ALLOWED_ORIGINS`). `MATEU_ERRORS_DETAILED=true` is for development only.
- Several instances share `.step_up_secret(…)`, and implement `PresenceStore` / `IdempotencyStore`.

## Tests

Ask for a screen as a renderer does, with no browser:

```rust
use mateu::RequestContext;
use serde_json::json;

#[tokio::test]
async fn the_form_is_checked_before_it_is_sent() {
    let app = mateu_starter_rust::app().expect("the screens are sound");
    let state = json!({"name": "", "topic": "INVOICE", "message": "Hello"});
    let answer = app
        .answer(
            &json!({"serverSideType": "Contact", "actionId": "send", "componentState": state}),
            &RequestContext::default(),
        )
        .await
        .expect("nothing is refused");
    assert_eq!(answer["messages"][0]["variant"], "error");
}
```
