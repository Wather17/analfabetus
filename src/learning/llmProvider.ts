import { z } from 'zod'

const RewriteProviderResultSchema = z
  .object({
    isCorrect: z.boolean(),
    score: z.number().min(0).max(1),
    feedback: z.string().trim().min(1),
    suggestions: z.array(z.string().trim().min(1)),
  })
  .strict()

const ChatCompletionSchema = z
  .object({
    choices: z
      .array(
        z
          .object({
            message: z.object({ content: z.string() }).passthrough(),
          })
          .passthrough(),
      )
      .min(1),
  })
  .passthrough()

export type RewriteProviderResult = z.infer<typeof RewriteProviderResultSchema>

export type RewriteFeedbackInput = {
  prompt: string
  answer: string
  modelAnswer: string
  rubric: string[]
}

export interface RewriteFeedbackProvider {
  evaluate(input: RewriteFeedbackInput): Promise<RewriteProviderResult>
}

export type LlmProviderOptions = {
  baseUrl: string
  model: string
  apiKey: string
  timeoutMs?: number
  fetchImpl?: typeof fetch
  AbortControllerImpl?: typeof AbortController
}

function completionUrl(baseUrl: string): string {
  let url: URL
  try {
    url = new URL(baseUrl)
  } catch {
    throw new TypeError('O endereço do provedor LLM é inválido.')
  }
  const secure = url.protocol === 'https:'
  const local =
    url.protocol === 'http:' &&
    (url.hostname === 'localhost' || url.hostname === '127.0.0.1')
  if (!secure && !local) {
    throw new TypeError(
      'Use HTTPS ou um endereço local localhost/127.0.0.1 para o provedor LLM.',
    )
  }
  if (url.username || url.password) {
    throw new TypeError('O endereço do provedor não pode conter credenciais.')
  }
  const basePath = url.pathname.replace(/\/+$/u, '')
  url.pathname = `${basePath}/chat/completions`
  url.search = ''
  url.hash = ''
  return url.toString()
}

function promptFor(input: RewriteFeedbackInput): string {
  return JSON.stringify({
    task: 'Avalie a reescrita segundo o enunciado e a rubrica. Não exija correspondência literal quando a redação estiver correta.',
    prompt: input.prompt,
    answer: input.answer,
    modelAnswer: input.modelAnswer,
    rubric: input.rubric,
    responseFormat: {
      isCorrect: 'boolean',
      score: 'number entre 0 e 1',
      feedback: 'string curta e construtiva em português',
      suggestions: ['string de sugestão em português'],
    },
  })
}

export class LlmRewriteFeedbackProvider implements RewriteFeedbackProvider {
  private readonly endpoint: string
  private readonly fetchImpl: typeof fetch
  private readonly AbortControllerImpl: typeof AbortController
  private readonly timeoutMs: number

  constructor(private readonly options: LlmProviderOptions) {
    this.endpoint = completionUrl(options.baseUrl)
    if (!options.model.trim())
      throw new TypeError('Informe o modelo do provedor LLM.')
    if (!options.apiKey.trim())
      throw new TypeError('A chave do provedor LLM está vazia.')
    this.fetchImpl = options.fetchImpl ?? fetch
    this.AbortControllerImpl = options.AbortControllerImpl ?? AbortController
    this.timeoutMs = options.timeoutMs ?? 12_000
  }

  async evaluate(input: RewriteFeedbackInput): Promise<RewriteProviderResult> {
    const controller = new this.AbortControllerImpl()
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs)
    try {
      const response = await this.fetchImpl(this.endpoint, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${this.options.apiKey}`,
        },
        body: JSON.stringify({
          model: this.options.model,
          response_format: { type: 'json_object' },
          messages: [
            {
              role: 'system',
              content:
                'Responda somente com um objeto JSON válido no formato solicitado. Não inclua markdown.',
            },
            { role: 'user', content: promptFor(input) },
          ],
        }),
        signal: controller.signal,
      })
      if (!response.ok)
        throw new Error('O provedor LLM respondeu com erro HTTP.')

      let payload: unknown
      try {
        payload = await response.json()
      } catch {
        throw new Error('O provedor LLM retornou uma resposta inválida.')
      }
      const completion = ChatCompletionSchema.safeParse(payload)
      if (!completion.success)
        throw new Error('O provedor LLM retornou uma resposta inválida.')

      let content: unknown
      try {
        content = JSON.parse(
          completion.data.choices[0]!.message.content,
        ) as unknown
      } catch {
        throw new Error('O provedor LLM retornou JSON inválido.')
      }
      const result = RewriteProviderResultSchema.safeParse(content)
      if (!result.success)
        throw new Error(
          'O provedor LLM retornou um resultado fora do formato esperado.',
        )
      return result.data
    } catch {
      throw new Error('Falha ao solicitar feedback ao provedor LLM.')
    } finally {
      clearTimeout(timeout)
    }
  }
}
