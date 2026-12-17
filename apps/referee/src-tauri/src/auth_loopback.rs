use tauri::{AppHandle, Emitter};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;

const SUCCESS_HTML: &str = "<!doctype html><html><head><meta charset=\"utf-8\"><title>OsuTourney Referee</title></head><body style=\"font-family:system-ui,sans-serif;background:#111615;color:#eef5f2;display:grid;place-items:center;height:100vh;margin:0\"><div style=\"text-align:center\"><h2>Sesión iniciada</h2><p>Ya puedes cerrar esta pestaña y volver a OsuTourney Referee.</p></div></body></html>";

fn extract_desktop_code(request: &str) -> Option<String> {
    let first_line = request.lines().next()?;
    let path = first_line.split_whitespace().nth(1)?;
    let (_, query) = path.split_once('?')?;
    for pair in query.split('&') {
        if let Some((k, v)) = pair.split_once('=') {
            if k == "desktopCode" && !v.is_empty() {
                return Some(v.to_string());
            }
        }
    }
    None
}

pub async fn start_loopback(app: AppHandle) -> Result<String, String> {
    let listener = TcpListener::bind("127.0.0.1:0")
        .await
        .map_err(|e| format!("Failed to bind loopback port: {e}"))?;
    let port = listener
        .local_addr()
        .map_err(|e| e.to_string())?
        .port();
    let callback_url = format!("http://127.0.0.1:{port}/auth/callback");

    tokio::spawn(async move {
        if let Ok((mut socket, _)) = listener.accept().await {
            let mut buf = [0u8; 4096];
            if let Ok(n) = socket.read(&mut buf).await {
                let req = String::from_utf8_lossy(&buf[..n]);
                if let Some(code) = extract_desktop_code(&req) {
                    let _ = app.emit("auth:desktop-code", code);
                }
            }
            let body = SUCCESS_HTML.as_bytes();
            let resp = format!(
                "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
                body.len()
            );
            let _ = socket.write_all(resp.as_bytes()).await;
            let _ = socket.write_all(body).await;
            let _ = socket.shutdown().await;
        }
    });

    Ok(callback_url)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn extracts_desktop_code_from_get_request() {
        let req = "GET /auth/callback?desktopCode=abc-123 HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n";
        assert_eq!(extract_desktop_code(req).as_deref(), Some("abc-123"));
    }
}
