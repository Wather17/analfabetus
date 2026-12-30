import initialMigrationSql from '../../src-tauri/migrations/0001_initial.sql?raw'

export const INITIAL_MIGRATION_SQL = initialMigrationSql

export const MIGRATIONS = [
  {
    version: 1,
    description: 'create_initial_learning_tables',
    sql: INITIAL_MIGRATION_SQL,
  },
] as const
