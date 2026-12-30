import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Layout } from '../components/Layout'
import { AppStateProvider } from '../context/AppStateContext'
import { MemoryLearningRepository } from '../data/memoryRepository'
import { SettingsPage } from './SettingsPage'

const { mockState } = vi.hoisted(() => ({
  mockState: {
    tauri: false,
    invoke: vi.fn(),
  },
}))

vi.mock('@tauri-apps/api/core', async (importOriginal) => {
  const original = await importOriginal<typeof import('@tauri-apps/api/core')>()
  return {
    ...original,
    isTauri: () => mockState.tauri,
    invoke: mockState.invoke,
  }
})

function renderSettings(repository = new MemoryLearningRepository()) {
  render(
    <AppStateProvider repository={repository} modules={[]}>
      <Layout>
        <SettingsPage />
      </Layout>
    </AppStateProvider>,
  )
  return repository
}

const validCompletion = {
  choices: [
    {
      message: {
        content: JSON.stringify({
          isCorrect: true,
          score: 1,
          feedback: 'A frase está clara.',
          suggestions: [],
        }),
      },
    },
  ],
}

describe('SettingsPage', () => {
  beforeEach(() => {
    mockState.tauri = false
    mockState.invoke.mockReset()
    mockState.invoke.mockResolvedValue(null)
  })
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('starts with the optional evaluator disabled and saves non-secret preferences locally', async () => {
    const repository = renderSettings()
    const toggle = await screen.findByRole('checkbox', {
      name: 'Ativar correção opcional por LLM (reescrita)',
    })
    expect(toggle).not.toBeChecked()
    expect(screen.getByText(/Desligado por padrão/)).toHaveTextContent(
      'apenas o texto do exercício de reescrita',
    )
    fireEvent.click(toggle)
    fireEvent.change(screen.getByLabelText('URL base do provedor'), {
      target: { value: 'https://llm.example/v1' },
    })
    fireEvent.change(screen.getByLabelText('Modelo'), {
      target: { value: 'modelo-teste' },
    })
    fireEvent.click(
      screen.getByRole('button', { name: 'Salvar configurações' }),
    )
    expect(
      await screen.findByText('Configurações salvas neste dispositivo.'),
    ).toBeInTheDocument()
    expect(await repository.getSetting('llm_enabled')).toBe(true)
    expect(await repository.getSetting('llm_base_url')).toBe(
      'https://llm.example/v1',
    )
    expect(await repository.getSetting('llm_model')).toBe('modelo-teste')
  })

  it('rejects a non-local HTTP endpoint with a clear Portuguese error', async () => {
    renderSettings()
    await screen.findByRole('checkbox', {
      name: 'Ativar correção opcional por LLM (reescrita)',
    })
    fireEvent.change(screen.getByLabelText('URL base do provedor'), {
      target: { value: 'http://llm.example/v1' },
    })
    fireEvent.click(
      screen.getByRole('button', { name: 'Salvar configurações' }),
    )
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Use HTTPS ou um endereço HTTP local',
    )
  })

  it('explains that browser mode has no native keyring and preserves offline use', async () => {
    renderSettings()
    await screen.findByRole('checkbox', {
      name: 'Ativar correção opcional por LLM (reescrita)',
    })
    expect(
      screen.getByText(/keyring nativo está indisponível neste navegador/),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Salvar chave' })).toBeDisabled()
    fireEvent.click(
      screen.getByRole('checkbox', {
        name: 'Ativar correção opcional por LLM (reescrita)',
      }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Testar conexão' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'O keyring nativo está indisponível no navegador',
    )
  })

  it('tests a successful provider connection without displaying the API key', async () => {
    mockState.tauri = true
    mockState.invoke.mockImplementation(async (command: string) =>
      command === 'get_llm_api_key' ? 'never-display-this-key' : undefined,
    )
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => validCompletion,
      }),
    )
    renderSettings()
    await screen.findByRole('checkbox', {
      name: 'Ativar correção opcional por LLM (reescrita)',
    })
    fireEvent.change(screen.getByLabelText('URL base do provedor'), {
      target: { value: 'https://llm.example/v1' },
    })
    fireEvent.change(screen.getByLabelText('Modelo'), {
      target: { value: 'modelo-teste' },
    })
    fireEvent.click(
      screen.getByRole('checkbox', {
        name: 'Ativar correção opcional por LLM (reescrita)',
      }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Testar conexão' }))
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Conexão testada com sucesso',
    )
    expect(document.body).not.toHaveTextContent('never-display-this-key')
    expect(mockState.invoke).toHaveBeenCalledWith('get_llm_api_key')
  })

  it('shows a readable provider error without leaking the saved key', async () => {
    mockState.tauri = true
    mockState.invoke.mockImplementation(async (command: string) =>
      command === 'get_llm_api_key'
        ? 'secret-that-must-stay-hidden'
        : undefined,
    )
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false }))
    renderSettings()
    await screen.findByRole('checkbox', {
      name: 'Ativar correção opcional por LLM (reescrita)',
    })
    fireEvent.change(screen.getByLabelText('URL base do provedor'), {
      target: { value: 'https://llm.example/v1' },
    })
    fireEvent.change(screen.getByLabelText('Modelo'), {
      target: { value: 'modelo-teste' },
    })
    fireEvent.click(
      screen.getByRole('checkbox', {
        name: 'Ativar correção opcional por LLM (reescrita)',
      }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Testar conexão' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Não foi possível testar a conexão',
    )
    expect(document.body).not.toHaveTextContent('secret-that-must-stay-hidden')
  })

  it('saves and removes a native key through keyring commands only', async () => {
    mockState.tauri = true
    mockState.invoke.mockImplementation(async (command: string) =>
      command === 'get_llm_api_key' ? null : undefined,
    )
    renderSettings()
    await screen.findByRole('checkbox', {
      name: 'Ativar correção opcional por LLM (reescrita)',
    })
    fireEvent.change(screen.getByLabelText('Chave de API'), {
      target: { value: 'private-key' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar chave' }))
    expect(
      await screen.findByText('Chave salva no keyring do sistema.'),
    ).toBeInTheDocument()
    expect(mockState.invoke).toHaveBeenCalledWith('set_llm_api_key', {
      apiKey: 'private-key',
    })
    await waitFor(() =>
      expect(screen.getByLabelText('Chave de API')).toHaveValue(''),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Remover chave' }))
    expect(
      await screen.findByText('Chave removida do keyring do sistema.'),
    ).toBeInTheDocument()
    expect(mockState.invoke).toHaveBeenCalledWith('delete_llm_api_key')
  })
})
