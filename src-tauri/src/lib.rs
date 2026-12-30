mod secrets;

use tauri_plugin_sql::{Migration, MigrationKind};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(
            tauri_plugin_sql::Builder::default()
                .add_migrations(
                    "sqlite:analfabetus.db",
                    vec![Migration {
                        version: 1,
                        description: "create_initial_learning_tables",
                        sql: include_str!("../migrations/0001_initial.sql"),
                        kind: MigrationKind::Up,
                    }],
                )
                .build(),
        )
        .invoke_handler(tauri::generate_handler![
            secrets::set_llm_api_key,
            secrets::get_llm_api_key,
            secrets::delete_llm_api_key
        ])
        .run(tauri::generate_context!())
        .expect("erro ao iniciar o aplicativo Analfabetus");
}
