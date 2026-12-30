import Database from '@tauri-apps/plugin-sql'
import { isTauri } from '@tauri-apps/api/core'
import { MemoryLearningRepository } from './memoryRepository'
import type { LearningRepository } from './repository'
import { SqliteLearningRepository } from './sqliteRepository'

export const DATABASE_URL = 'sqlite:analfabetus.db'

export async function createRepository(): Promise<LearningRepository> {
  if (!isTauri()) return new MemoryLearningRepository()
  const database = await Database.load(DATABASE_URL)
  return new SqliteLearningRepository(database)
}

export { MemoryLearningRepository } from './memoryRepository'
export { SqliteLearningRepository } from './sqliteRepository'
export * from './repository'
export { createLlmSecretStore } from './secrets'
