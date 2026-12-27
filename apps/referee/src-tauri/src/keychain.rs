use serde::{Deserialize, Serialize};

const SERVICE_NAME: &str = "com.lehenna.osutourney.referee.bancho-irc";
const AUTH_SERVICE_NAME: &str = "com.lehenna.osutourney.referee.auth";
const ACCOUNT_NAME: &str = "default";

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct IrcCredentials {
    pub username: String,
    pub password: String,
}

pub fn save_credentials(creds: &IrcCredentials) -> Result<(), String> {
    let entry = keyring::Entry::new(SERVICE_NAME, ACCOUNT_NAME).map_err(|e| e.to_string())?;
    let payload = serde_json::to_string(creds).map_err(|e| e.to_string())?;
    entry.set_password(&payload).map_err(|e| e.to_string())
}

pub fn load_credentials() -> Result<Option<IrcCredentials>, String> {
    let entry = keyring::Entry::new(SERVICE_NAME, ACCOUNT_NAME).map_err(|e| e.to_string())?;
    match entry.get_password() {
        Ok(raw) => {
            let parsed: IrcCredentials = serde_json::from_str(&raw).map_err(|e| e.to_string())?;
            Ok(Some(parsed))
        }
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(e) => Err(e.to_string()),
    }
}

pub fn clear_credentials() -> Result<(), String> {
    let entry = keyring::Entry::new(SERVICE_NAME, ACCOUNT_NAME).map_err(|e| e.to_string())?;
    match entry.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(e.to_string()),
    }
}

pub fn save_refresh_token(token: &str) -> Result<(), String> {
    let entry = keyring::Entry::new(AUTH_SERVICE_NAME, ACCOUNT_NAME).map_err(|e| e.to_string())?;
    entry.set_password(token).map_err(|e| e.to_string())
}

pub fn load_refresh_token() -> Result<Option<String>, String> {
    let entry = keyring::Entry::new(AUTH_SERVICE_NAME, ACCOUNT_NAME).map_err(|e| e.to_string())?;
    match entry.get_password() {
        Ok(token) => Ok(Some(token)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(e) => Err(e.to_string()),
    }
}

pub fn clear_refresh_token() -> Result<(), String> {
    let entry = keyring::Entry::new(AUTH_SERVICE_NAME, ACCOUNT_NAME).map_err(|e| e.to_string())?;
    match entry.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(e.to_string()),
    }
}
