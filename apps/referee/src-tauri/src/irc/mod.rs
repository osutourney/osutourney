use serde::Serialize;
use std::collections::VecDeque;
use std::sync::atomic::{AtomicU64, Ordering};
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

/// One call is one IRC line: a break inside a channel or a message would start a second command.
fn check_line(line: &str) -> Result<(), String> {
    if line.contains(['\r', '\n', '\0']) {
        return Err("IRC lines cannot contain line breaks".to_string());
    }
    Ok(())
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

/// Reason given by the server when it refuses the password (numeric 464).
fn login_error(line: &IrcLineEvent) -> Option<String> {
    (line.command == "464").then(|| {
        line.text
            .clone()
            .unwrap_or_else(|| "Wrong IRC username or password".to_string())
    })
}

pub struct IrcManager {
    tx: Mutex<Option<mpsc::UnboundedSender<String>>>,
    /// Number of the current connection: the tasks of an older one must not touch this state.
    generation: AtomicU64,
}

impl Default for IrcManager {
    fn default() -> Self {
        Self {
            tx: Mutex::new(None),
            generation: AtomicU64::new(0),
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
        let generation = self.disconnect(&app).await;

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

        {
            let mut current = self.tx.lock().await;
            if self.generation.load(Ordering::SeqCst) != generation {
                return Err("Another IRC connection was started".to_string());
            }
            *current = Some(tx.clone());
        }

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
            let mut error: Option<String> = None;
            while let Ok(Some(line)) = lines.next_line().await {
                if let Some(payload) = line.strip_prefix("PING ") {
                    let _ = tx.send(format!("PONG {payload}"));
                    continue;
                }
                let parsed = parse_irc_line(&line);
                if let Some(reason) = login_error(&parsed) {
                    error = Some(reason);
                }
                let _ = app_reader.emit("irc:line", parsed);
            }
            let mut current = manager.tx.lock().await;
            if manager.generation.load(Ordering::SeqCst) != generation {
                return;
            }
            *current = None;
            let _ = app_reader.emit(
                "irc:status",
                IrcStatusEvent {
                    connected: false,
                    username: None,
                    error,
                },
            );
        });

        Ok(())
    }

    pub async fn send_raw(&self, line: String) -> Result<(), String> {
        check_line(&line)?;
        let guard = self.tx.lock().await;
        let tx = guard
            .as_ref()
            .ok_or_else(|| "IRC is not connected".to_string())?;
        tx.send(line).map_err(|e| e.to_string())
    }

    /// Returns the number the next connection has to use.
    pub async fn disconnect(&self, app: &AppHandle) -> u64 {
        let generation = {
            let mut current = self.tx.lock().await;
            if let Some(tx) = current.take() {
                let _ = tx.send("QUIT :OsuTourney Referee".to_string());
            }
            self.generation.fetch_add(1, Ordering::SeqCst) + 1
        };
        let _ = app.emit(
            "irc:status",
            IrcStatusEvent {
                connected: false,
                username: None,
                error: None,
            },
        );
        generation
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
    fn keeps_the_reason_of_a_refused_login() {
        let refused = parse_irc_line(":cho.ppy.sh 464 user :Bad authentication token.");
        assert_eq!(login_error(&refused).as_deref(), Some("Bad authentication token."));
        assert_eq!(login_error(&parse_irc_line(":cho.ppy.sh 001 user :Welcome")), None);
    }

    #[test]
    fn a_line_cannot_carry_a_second_command() {
        assert!(check_line("PRIVMSG #mp_1 :hello").is_ok());
        assert!(check_line("PRIVMSG #mp_1 :hi\r\nPRIVMSG BanchoBot :!mp close").is_err());
        assert!(check_line("JOIN #mp_1\nQUIT").is_err());
        assert!(check_line("PART #mp_1\0").is_err());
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
