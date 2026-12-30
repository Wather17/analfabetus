import { invoke, isTauri } from '@tauri-apps/api/core'

export interface LlmSecretStore {
  get(): Promise<string | null>
  set(apiKey: string): Promise<void>
  delete(): Promise<void>
}

class SessionSecretStore implements LlmSecretStore {
  private apiKey: string | null = null

  async get(): Promise<string | null> {
    return this.apiKey
  }

  async set(apiKey: string): Promise<void> {
    if (!apiKey.trim()) throw new Error('A chave da API não pode ficar vazia.')
    this.apiKey = apiKey
  }

  async delete(): Promise<void> {
    this.apiKey = null
  }
}

class TauriSecretStore implements LlmSecretStore {
  get(): Promise<string | null> {
    return invoke<string | null>('get_llm_api_key')
  }

  set(apiKey: string): Promise<void> {
    return invoke('set_llm_api_key', { apiKey })
  }

  delete(): Promise<void> {
    return invoke('delete_llm_api_key')
  }
}

export function createLlmSecretStore(): LlmSecretStore {
  return isTauri() ? new TauriSecretStore() : new SessionSecretStore()
}
