mod auth_loopback;
mod irc;
mod keychain;

use irc::IrcManager;
use keychain::IrcCredentials;
use std::sync::Arc;
use tauri::{AppHandle, State};

struct AppState {
    irc: Arc<IrcManager>,
}

#[tauri::command]
async fn irc_connect(
    app: AppHandle,
    state: State<'_, AppState>,
    username: String,
    password: String,
) -> Result<(), String> {
    state.irc.connect(app, username, password).await
}

#[tauri::command]
async fn irc_disconnect(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    state.irc.disconnect(&app).await;
    Ok(())
}

#[tauri::command]
async fn irc_join(state: State<'_, AppState>, channel: String) -> Result<(), String> {
    state.irc.send_raw(format!("JOIN {channel}")).await
}

#[tauri::command]
async fn irc_part(state: State<'_, AppState>, channel: String) -> Result<(), String> {
    state.irc.send_raw(format!("PART {channel}")).await
}

#[tauri::command]
async fn irc_send(
    state: State<'_, AppState>,
    channel: String,
    message: String,
) -> Result<(), String> {
    state
        .irc
        .send_raw(format!("PRIVMSG {channel} :{message}"))
        .await
}

#[tauri::command]
fn irc_save_credentials(username: String, password: String) -> Result<(), String> {
    keychain::save_credentials(&IrcCredentials { username, password })
}

#[tauri::command]
fn irc_load_credentials() -> Result<Option<IrcCredentials>, String> {
    keychain::load_credentials()
}

#[tauri::command]
fn irc_clear_credentials() -> Result<(), String> {
    keychain::clear_credentials()
}

#[tauri::command]
async fn auth_start_loopback(app: AppHandle) -> Result<String, String> {
    auth_loopback::start_loopback(app).await
}

#[tauri::command]
fn auth_save_refresh_token(token: String) -> Result<(), String> {
    keychain::save_refresh_token(&token)
}

#[tauri::command]
fn auth_load_refresh_token() -> Result<Option<String>, String> {
    keychain::load_refresh_token()
}

#[tauri::command]
fn auth_clear_refresh_token() -> Result<(), String> {
    keychain::clear_refresh_token()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .manage(AppState {
            irc: Arc::new(IrcManager::default()),
        })
        .invoke_handler(tauri::generate_handler![
            irc_connect,
            irc_disconnect,
            irc_join,
            irc_part,
            irc_send,
            irc_save_credentials,
            irc_load_credentials,
            irc_clear_credentials,
            auth_start_loopback,
            auth_save_refresh_token,
            auth_load_refresh_token,
            auth_clear_refresh_token,
        ])
        .run(tauri::generate_context!())
        .expect("error while running OsuTourney Referee");
}
