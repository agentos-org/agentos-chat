use axum::{
    http::{header::ORIGIN, HeaderMap, StatusCode},
    routing::{get, post},
    Json, Router,
};
use serde_json::json;
use std::{env, io::Write};
use tokio::{net::TcpListener, sync::watch};
use tower_http::services::ServeDir;

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let host = env::var("HOST").unwrap_or_else(|_| "127.0.0.1".to_owned());
    let port = env::var("PORT")
        .unwrap_or_else(|_| "0".to_owned())
        .parse::<u16>()?;
    let listener = TcpListener::bind((host.as_str(), port)).await?;
    let address = listener.local_addr()?;

    let app = Router::new()
        .route(
            "/opentool/version",
            get(|| async { Json(json!({ "version": env!("CARGO_PKG_VERSION") })) }),
        )
        .route(
            "/opentool/load",
            get(|| async {
                (
                    StatusCode::NOT_FOUND,
                    Json(json!({ "code": "TOOL_NOT_FOUND", "message": "Tool metadata not found" })),
                )
            }),
        )
        .fallback_service(ServeDir::new("web"));

    println!("VITUL_OPENTOOL_READY={}", address.port());
    std::io::stdout().flush()?;

    if address.ip().is_loopback() && env::var_os("VITUL_DEV_ORIGIN").is_some() {
        let (shutdown, mut stopped) = watch::channel(false);
        let app = app.route(
            "/opentool/stop",
            post(move |headers: HeaderMap| async move {
                if headers.contains_key(ORIGIN) {
                    return StatusCode::FORBIDDEN;
                }
                shutdown.send_replace(true);
                StatusCode::NO_CONTENT
            }),
        );
        axum::serve(listener, app)
            .with_graceful_shutdown(async move {
                let _ = stopped.changed().await;
            })
            .await?;
    } else {
        axum::serve(listener, app).await?;
    }
    Ok(())
}
