use keyring::Entry;

const SERVICE_NAME: &str = "com.analfabetus.app";
const ACCOUNT_NAME: &str = "llm-api-key";

#[tauri::command]
pub fn set_llm_api_key(api_key: String) -> Result<(), String> {
    if api_key.trim().is_empty() {
        return Err("A chave da API não pode ficar vazia.".to_string());
    }
    let entry = Entry::new(SERVICE_NAME, ACCOUNT_NAME)
        .map_err(|_| "Não foi possível acessar o cofre de senhas do sistema.".to_string())?;
    entry
        .set_password(&api_key)
        .map_err(|_| "Não foi possível guardar a chave no cofre de senhas do sistema.".to_string())
}

#[tauri::command]
pub fn get_llm_api_key() -> Result<Option<String>, String> {
    let entry = Entry::new(SERVICE_NAME, ACCOUNT_NAME)
        .map_err(|_| "Não foi possível acessar o cofre de senhas do sistema.".to_string())?;
    match entry.get_password() {
        Ok(api_key) => Ok(Some(api_key)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(_) => Err("Não foi possível ler a chave do cofre de senhas do sistema.".to_string()),
    }
}

#[tauri::command]
pub fn delete_llm_api_key() -> Result<(), String> {
    let entry = Entry::new(SERVICE_NAME, ACCOUNT_NAME)
        .map_err(|_| "Não foi possível acessar o cofre de senhas do sistema.".to_string())?;
    match entry.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(_) => Err("Não foi possível remover a chave do cofre de senhas do sistema.".to_string()),
    }
}
