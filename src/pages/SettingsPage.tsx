import { useEffect, useState } from 'react'
import { isTauri } from '@tauri-apps/api/core'
import { createLlmSecretStore } from '../data'
import { useAppState } from '../context/AppStateContext'
import { createRewriteFeedbackProvider } from '../learning/evaluator'

const PRIVACY_NOTICE =
  'Desligado por padrão. Quando ativado, apenas o texto do exercício de reescrita é enviado ao endpoint configurado.'

function validateLlmBaseUrl(value: string): string | null {
  if (!value.trim()) return null
  let url: URL
  try {
    url = new URL(value)
  } catch {
    return 'Informe um endereço HTTPS válido ou um endereço local.'
  }
  const local =
    url.protocol === 'http:' &&
    (url.hostname === 'localhost' || url.hostname === '127.0.0.1')
  if (url.protocol !== 'https:' && !local)
    return 'Use HTTPS ou um endereço HTTP local (localhost ou 127.0.0.1).'
  if (url.username || url.password)
    return 'Remova credenciais do endereço; salve a chave no keyring.'
  return null
}

export function SettingsPage() {
  const { repository } = useAppState()
  const [enabled, setEnabled] = useState(false)
  const [baseUrl, setBaseUrl] = useState('')
  const [model, setModel] = useState('')
  const [apiKey, setApiKey] = useState('')
  const [hasSavedKey, setHasSavedKey] = useState(false)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [status, setStatus] = useState<string | null>(null)
  const nativeKeyringAvailable = isTauri()

  useEffect(() => {
    let mounted = true
    void Promise.all([
      repository.getSetting('llm_enabled'),
      repository.getSetting('llm_base_url'),
      repository.getSetting('llm_model'),
      nativeKeyringAvailable
        ? createLlmSecretStore().get()
        : Promise.resolve(null),
    ])
      .then(([storedEnabled, storedUrl, storedModel, storedKey]) => {
        if (!mounted) return
        setEnabled(Boolean(storedEnabled))
        setBaseUrl(storedUrl ?? '')
        setModel(storedModel ?? '')
        setHasSavedKey(Boolean(storedKey))
      })
      .catch(() => {
        if (mounted) setError('Não foi possível carregar as configurações.')
      })
      .finally(() => {
        if (mounted) setLoading(false)
      })
    return () => {
      mounted = false
    }
  }, [nativeKeyringAvailable, repository])

  const saveSettings = async () => {
    const urlError = validateLlmBaseUrl(baseUrl)
    if (urlError) {
      setError(urlError)
      setStatus(null)
      return
    }
    setBusy(true)
    setError(null)
    setStatus(null)
    try {
      await repository.setSetting('llm_enabled', enabled)
      await repository.setSetting('llm_base_url', baseUrl.trim())
      await repository.setSetting('llm_model', model.trim())
      setStatus('Configurações salvas neste dispositivo.')
    } catch {
      setError('Não foi possível salvar as configurações.')
    } finally {
      setBusy(false)
    }
  }

  const saveKey = async () => {
    if (!nativeKeyringAvailable) {
      setError(
        'O keyring do sistema está indisponível no navegador. O modo offline continua ativo.',
      )
      return
    }
    if (!apiKey.trim()) {
      setError('Informe uma chave de API antes de salvar.')
      return
    }
    setBusy(true)
    setError(null)
    setStatus(null)
    try {
      await createLlmSecretStore().set(apiKey)
      setApiKey('')
      setHasSavedKey(true)
      setStatus('Chave salva no keyring do sistema.')
    } catch {
      setError('Não foi possível salvar a chave no keyring do sistema.')
    } finally {
      setBusy(false)
    }
  }

  const removeKey = async () => {
    if (!nativeKeyringAvailable) {
      setError(
        'O keyring nativo não está disponível no navegador; nenhuma chave foi armazenada.',
      )
      return
    }
    setBusy(true)
    setError(null)
    setStatus(null)
    try {
      await createLlmSecretStore().delete()
      setHasSavedKey(false)
      setApiKey('')
      setStatus('Chave removida do keyring do sistema.')
    } catch {
      setError('Não foi possível remover a chave do keyring do sistema.')
    } finally {
      setBusy(false)
    }
  }

  const testConnection = async () => {
    if (!enabled) {
      setError(
        'Ative a correção opcional por LLM antes de testar. O modo offline continua disponível.',
      )
      setStatus(null)
      return
    }
    const urlError = validateLlmBaseUrl(baseUrl)
    if (urlError) {
      setError(urlError)
      setStatus(null)
      return
    }
    if (!nativeKeyringAvailable) {
      setError(
        'O keyring nativo está indisponível no navegador. O modo offline continua ativo.',
      )
      return
    }
    if (!baseUrl.trim() || !model.trim()) {
      setError(
        'Informe o endereço do provedor e o modelo antes de testar a conexão.',
      )
      return
    }
    setBusy(true)
    setError(null)
    setStatus(null)
    try {
      const key = await createLlmSecretStore().get()
      if (!key) {
        setError('Salve uma chave no keyring antes de testar a conexão.')
        return
      }
      const provider = createRewriteFeedbackProvider({
        baseUrl: baseUrl.trim(),
        model: model.trim(),
        apiKey: key,
      })
      await provider.evaluate({
        prompt: 'Reescreva “Envie o documento.” com clareza.',
        answer: 'Envie o documento.',
        modelAnswer: 'Envie o documento.',
        rubric: ['Preservar o pedido e usar uma frase clara.'],
      })
      setStatus('Conexão testada com sucesso. A chave não foi exibida.')
    } catch {
      setError(
        'Não foi possível testar a conexão. Confira o endereço, o modelo e a chave; o valor da chave foi ocultado.',
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="page-content settings-page">
      <p className="eyebrow">Preferências locais</p>
      <h1>Configurações</h1>
      <p className="page-lede">
        O estudo funciona sem conta, chave de API ou conexão com a internet.
      </p>
      {loading ? (
        <p role="status">Carregando configurações…</p>
      ) : (
        <div className="settings-form">
          <p className="settings-privacy">{PRIVACY_NOTICE}</p>
          <label className="settings-toggle">
            <input
              type="checkbox"
              checked={enabled}
              onChange={(event) => setEnabled(event.currentTarget.checked)}
            />
            <span>Ativar correção opcional por LLM (reescrita)</span>
          </label>
          <label className="settings-field">
            <span>URL base do provedor</span>
            <input
              type="url"
              value={baseUrl}
              onChange={(event) => setBaseUrl(event.currentTarget.value)}
              placeholder="https://provedor.example/v1 ou http://localhost:1234/v1"
              autoComplete="url"
            />
          </label>
          <label className="settings-field">
            <span>Modelo</span>
            <input
              value={model}
              onChange={(event) => setModel(event.currentTarget.value)}
              placeholder="Nome do modelo"
              autoComplete="off"
            />
          </label>
          <button
            className="primary-button"
            disabled={busy}
            onClick={() => void saveSettings()}
            type="button"
          >
            Salvar configurações
          </button>

          <div className="settings-key">
            <label className="settings-field">
              <span>Chave de API</span>
              <input
                type="password"
                value={apiKey}
                onChange={(event) => setApiKey(event.currentTarget.value)}
                autoComplete="new-password"
                aria-describedby="keyring-help"
              />
            </label>
            {nativeKeyringAvailable ? (
              <p id="keyring-help">
                {hasSavedKey
                  ? 'Há uma chave salva no keyring do sistema.'
                  : 'A chave será salva apenas no keyring do sistema.'}
              </p>
            ) : (
              <p id="keyring-help">
                O keyring nativo está indisponível neste navegador. A chave não
                será armazenada; o modo offline continua ativo.
              </p>
            )}
            <div className="settings-actions">
              <button
                disabled={busy || !nativeKeyringAvailable}
                onClick={() => void saveKey()}
                type="button"
              >
                Salvar chave
              </button>
              <button
                disabled={busy || !nativeKeyringAvailable || !hasSavedKey}
                onClick={() => void removeKey()}
                type="button"
              >
                Remover chave
              </button>
            </div>
          </div>
          <button
            disabled={busy}
            onClick={() => void testConnection()}
            type="button"
          >
            Testar conexão
          </button>
          {error && <p role="alert">{error}</p>}
          {status && <p role="status">{status}</p>}
        </div>
      )}
    </section>
  )
}
