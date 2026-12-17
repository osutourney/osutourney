use serde::Serialize;
use std::collections::VecDeque;
use std::sync::Arc;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::net::TcpStream;
use tokio::sync::{mpsc, Mutex};

const BANCHO_HOST: &str = "irc.ppy.sh:6667";
const RATE_LIMIT_WINDOW: Duration = Duration::from_secs(5);
const RATE_LIMIT_MAX_MSGS: usize = 8;

#[derive(Debug, Clone, Serialize)]
pub struct IrcLineEvent {
    pub raw: String,
    pub prefix: Option<String>,
    pub command: String,
    pub channel: Option<String>,
    pub sender: Option<String>,
    pub text: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct IrcStatusEvent {
    pub connected: bool,
    pub username: Option<String>,
    pub error: Option<String>,
}

pub struct RateLimiter {
    timestamps: VecDeque<Instant>,
    window: Duration,
    max_msgs: usize,
}

impl RateLimiter {
    pub fn new(window: Duration, max_msgs: usize) -> Self {
        Self {
            timestamps: VecDeque::new(),
            window,
            max_msgs,
        }
    }

    pub fn next_delay(&mut self, now: Instant) -> Duration {
        while let Some(&front) = self.timestamps.front() {
            if now.duration_since(front) >= self.window {
                self.timestamps.pop_front();
            } else {
                break;
            }
        }
        if self.timestamps.len() < self.max_msgs {
            self.timestamps.push_back(now);
            return Duration::ZERO;
        }
        let oldest = *self.timestamps.front().unwrap();
        let wait = self.window.saturating_sub(now.duration_since(oldest));
        self.timestamps.push_back(now + wait);
        wait
    }
}

pub fn parse_irc_line(raw: &str) -> IrcLineEvent {
    let trimmed = raw.trim_end_matches(&['\r', '\n'][..]);
    let mut rest = trimmed;
    let mut prefix: Option<String> = None;

    if let Some(stripped) = rest.strip_prefix(':') {
        if let Some((p, after)) = stripped.split_once(' ') {
            prefix = Some(p.to_string());
            rest = after.trim_start();
        }
    }

    let (head, trailing) = match rest.split_once(" :") {
        Some((h, t)) => (h, Some(t.to_string())),
        None => (rest, None),
    };

    let mut parts = head.split_whitespace();
    let command = parts.next().unwrap_or("").to_string();
    let channel = parts.next().map(|s| s.to_string());
    let sender = prefix
        .as_deref()
        .map(|p| p.split('!').next().unwrap_or(p).to_string());

    IrcLineEvent {
        raw: trimmed.to_string(),
        prefix,
        command,
        channel,
        sender,
        text: trailing,
    }
}

pub struct IrcManager {
    tx: Mutex<Option<mpsc::UnboundedSender<String>>>,
}

impl Default for IrcManager {
    fn default() -> Self {
        Self {
            tx: Mutex::new(None),
        }
    }
}

impl IrcManager {
    pub async fn connect(
        self: &Arc<Self>,
        app: AppHandle,
        username: String,
        password: String,
    ) -> Result<(), String> {
        self.disconnect(&app).await;

        let stream = TcpStream::connect(BANCHO_HOST)
            .await
            .map_err(|e| format!("Failed to connect to {BANCHO_HOST}: {e}"))?;
        let (reader, mut writer) = stream.into_split();

        let (tx, mut rx) = mpsc::unbounded_channel::<String>();
        let nick = username.trim().replace(' ', "_");
        tx.send(format!("PASS {password}"))
            .map_err(|e| e.to_string())?;
        tx.send(format!("NICK {nick}"))
            .map_err(|e| e.to_string())?;
        tx.send(format!("USER {nick} 0 * :{nick}"))
            .map_err(|e| e.to_string())?;

        *self.tx.lock().await = Some(tx.clone());

        let _ = app.emit(
            "irc:status",
            IrcStatusEvent {
                connected: true,
                username: Some(nick.clone()),
                error: None,
            },
        );

        // Writer task with Bancho-safe rate limiting
        tokio::spawn(async move {
            let mut limiter = RateLimiter::new(RATE_LIMIT_WINDOW, RATE_LIMIT_MAX_MSGS);
            while let Some(line) = rx.recv().await {
                let is_pong = line.starts_with("PONG ");
                if !is_pong {
                    let delay = limiter.next_delay(Instant::now());
                    if !delay.is_zero() {
                        tokio::time::sleep(delay).await;
                    }
                }
                let wire = format!("{line}\r\n");
                if writer.write_all(wire.as_bytes()).await.is_err() {
                    break;
                }
            }
        });

        // Reader task
        let app_reader = app.clone();
        let manager = Arc::clone(self);
        tokio::spawn(async move {
            let mut lines = BufReader::new(reader).lines();
            while let Ok(Some(line)) = lines.next_line().await {
                if let Some(payload) = line.strip_prefix("PING ") {
                    let _ = tx.send(format!("PONG {payload}"));
                    continue;
                }
                let parsed = parse_irc_line(&line);
                let _ = app_reader.emit("irc:line", parsed);
            }
            *manager.tx.lock().await = None;
            let _ = app_reader.emit(
                "irc:status",
                IrcStatusEvent {
                    connected: false,
                    username: None,
                    error: None,
                },
            );
        });

        Ok(())
    }

    pub async fn send_raw(&self, line: String) -> Result<(), String> {
        let guard = self.tx.lock().await;
        let tx = guard
            .as_ref()
            .ok_or_else(|| "IRC is not connected".to_string())?;
        tx.send(line).map_err(|e| e.to_string())
    }

    pub async fn disconnect(&self, app: &AppHandle) {
        if let Some(tx) = self.tx.lock().await.take() {
            let _ = tx.send("QUIT :OsuTourney Referee".to_string());
        }
        let _ = app.emit(
            "irc:status",
            IrcStatusEvent {
                connected: false,
                username: None,
                error: None,
            },
        );
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_bancho_privmsg() {
        let ev = parse_irc_line(":BanchoBot!cho@ppy.sh PRIVMSG #mp_123456 :All players are ready");
        assert_eq!(ev.command, "PRIVMSG");
        assert_eq!(ev.sender.as_deref(), Some("BanchoBot"));
        assert_eq!(ev.channel.as_deref(), Some("#mp_123456"));
        assert_eq!(ev.text.as_deref(), Some("All players are ready"));
    }

    #[test]
    fn rate_limiter_allows_burst_then_throttles() {
        let mut limiter = RateLimiter::new(Duration::from_secs(5), 2);
        let t0 = Instant::now();
        assert_eq!(limiter.next_delay(t0), Duration::ZERO);
        assert_eq!(limiter.next_delay(t0), Duration::ZERO);
        assert!(limiter.next_delay(t0) > Duration::ZERO);
    }
}
