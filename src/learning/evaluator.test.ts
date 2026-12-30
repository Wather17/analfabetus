import { describe, expect, it, vi } from 'vitest'
import type { Exercise } from '../content/schema'
import {
  createRewriteFeedbackProvider,
  evaluateExercise,
  normalizeAnswer,
} from './evaluator'
import type { RewriteFeedbackProvider } from './llmProvider'

const multipleChoice: Extract<Exercise, { type: 'multiple_choice' }> = {
  id: 'mc-1',
  lessonId: 'lesson-1',
  type: 'multiple_choice',
  prompt: 'Qual grafia está correta?',
  options: [
    { id: 'correct', text: 'A ideia mudou.' },
    { id: 'wrong', text: 'A idéia mudou.' },
  ],
  correctOptionId: 'correct',
  explanation: 'Ideia não recebe acento gráfico.',
}

const fillBlank = (
  options: Partial<Extract<Exercise, { type: 'fill_blank' }>> = {},
): Extract<Exercise, { type: 'fill_blank' }> => ({
  id: 'fill-1',
  lessonId: 'lesson-1',
  type: 'fill_blank',
  prompt: 'Complete: o avião está ___',
  acceptedAnswers: ['no céu'],
  caseSensitive: false,
  accentSensitive: true,
  explanation: 'Céu é escrito com acento agudo.',
  ...options,
})

const rewrite: Extract<Exercise, { type: 'rewrite' }> = {
  id: 'rewrite-1',
  lessonId: 'lesson-1',
  type: 'rewrite',
  prompt: 'Corrija a frase segundo a norma-padrão.',
  acceptedVariants: ['A ideia mudou.'],
  rubric: ['Retirou o acento revogado de ideia.'],
  modelAnswer: 'A ideia mudou.',
  explanation: 'Paroxítonas com ditongo aberto perderam o acento.',
}

function response(content: string, status = 200): Response {
  return new Response(JSON.stringify({ choices: [{ message: { content } }] }), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

describe('offline exercise evaluation', () => {
  it('evaluates multiple choice and returns feedback for the selected option', async () => {
    const correct = await evaluateExercise(multipleChoice, 'correct')
    const wrong = await evaluateExercise(multipleChoice, 'wrong')
    expect(correct).toMatchObject({ isCorrect: true, source: 'offline' })
    expect(correct.feedback).toContain('A ideia mudou.')
    expect(wrong).toMatchObject({
      isCorrect: false,
      correctOptionId: 'correct',
    })
    expect(wrong.feedback).toContain('A idéia mudou.')
    expect(wrong.feedback).toContain('A resposta correta é "A ideia mudou."')
  })

  it('normalizes whitespace and optional peripheral punctuation', async () => {
    expect(normalizeAnswer('  (No   CÉU!) ')).toBe('no céu')
    const result = await evaluateExercise(fillBlank(), '  NO   CÉU! ')
    expect(result).toMatchObject({ isCorrect: true, source: 'offline' })
  })

  it('respects accentSensitive and caseSensitive fill_blank options', async () => {
    const accentRequired = await evaluateExercise(
      fillBlank({ acceptedAnswers: ['avião'] }),
      'aviao',
    )
    const accentOptional = await evaluateExercise(
      fillBlank({ acceptedAnswers: ['avião'], accentSensitive: false }),
      'aviao',
    )
    const caseRequired = await evaluateExercise(
      fillBlank({ acceptedAnswers: ['CÉU'], caseSensitive: true }),
      'céu',
    )
    expect(accentRequired.isCorrect).toBe(false)
    expect(accentOptional.isCorrect).toBe(true)
    expect(caseRequired.isCorrect).toBe(false)
  })

  it('accepts normalized rewrite variants or asks for guided self-review offline', async () => {
    const exact = await evaluateExercise(rewrite, '  A   ideia mudou! ')
    const freeform = await evaluateExercise(
      rewrite,
      'A ideia mudou com a revisão.',
    )
    expect(exact).toMatchObject({
      isCorrect: true,
      status: 'answered',
      source: 'offline',
    })
    expect(freeform).toMatchObject({
      isCorrect: null,
      status: 'needs_self_review',
      source: 'offline',
      modelAnswer: rewrite.modelAnswer,
      rubric: rewrite.rubric,
      explanation: rewrite.explanation,
    })
  })

  it('does not call the provider when LLM feedback is disabled', async () => {
    const provider: RewriteFeedbackProvider = { evaluate: vi.fn() }
    const result = await evaluateExercise(rewrite, 'texto livre', {
      llmEnabled: false,
      rewriteProvider: provider,
    })
    expect(provider.evaluate).not.toHaveBeenCalled()
    expect(result.source).toBe('offline')
  })
})

describe('optional rewrite LLM provider', () => {
  const input = {
    prompt: rewrite.prompt,
    answer: 'A ideia mudou com a revisão.',
    modelAnswer: rewrite.modelAnswer,
    rubric: rewrite.rubric,
  }
  const validContent = JSON.stringify({
    isCorrect: true,
    score: 0.9,
    feedback: 'A reescrita preserva o sentido.',
    suggestions: ['Confira a acentuação das palavras.'],
  })

  it('sends structured chat completions JSON and validates a successful response', async () => {
    let requestedUrl = ''
    let authorization = ''
    let requestBody: Record<string, unknown> | undefined
    const fetchImpl: typeof fetch = async (url, init) => {
      requestedUrl = String(url)
      authorization = new Headers(init?.headers).get('authorization') ?? ''
      requestBody = JSON.parse(String(init?.body)) as Record<string, unknown>
      return response(validContent)
    }
    const provider = createRewriteFeedbackProvider({
      baseUrl: 'https://api.example.test/v1/',
      model: 'local-model',
      apiKey: 'secret-value',
      fetchImpl,
    })
    const result = await provider.evaluate(input)

    expect(requestedUrl).toBe('https://api.example.test/v1/chat/completions')
    expect(authorization).toBe('Bearer secret-value')
    expect(requestBody).toMatchObject({
      model: 'local-model',
      response_format: { type: 'json_object' },
    })
    expect(result).toEqual({
      isCorrect: true,
      score: 0.9,
      feedback: 'A reescrita preserva o sentido.',
      suggestions: ['Confira a acentuação das palavras.'],
    })
  })

  it('allows HTTPS and loopback URLs, while rejecting insecure remote endpoints', async () => {
    expect(() =>
      createRewriteFeedbackProvider({
        baseUrl: 'http://api.example.test/v1',
        model: 'model',
        apiKey: 'secret',
      }),
    ).toThrow('Use HTTPS')
    expect(() =>
      createRewriteFeedbackProvider({
        baseUrl: 'https://api.example.test/v1',
        model: 'model',
        apiKey: 'secret',
      }),
    ).not.toThrow()
    expect(() =>
      createRewriteFeedbackProvider({
        baseUrl: 'http://localhost:11434/v1',
        model: 'model',
        apiKey: 'local-secret',
      }),
    ).not.toThrow()
  })

  it('falls back to offline feedback for invalid JSON and HTTP failures without exposing the key', async () => {
    for (const fetchImpl of [
      (async () => response('not-json')) as typeof fetch,
      (async () => response('ignored', 500)) as typeof fetch,
    ]) {
      const provider = createRewriteFeedbackProvider({
        baseUrl: 'https://api.example.test/v1',
        model: 'model',
        apiKey: 'do-not-leak-this-key',
        fetchImpl,
      })
      const result = await evaluateExercise(rewrite, 'texto livre', {
        llmEnabled: true,
        rewriteProvider: provider,
      })
      expect(result).toMatchObject({
        status: 'needs_self_review',
        source: 'offline_fallback',
      })
      expect('warning' in result ? result.warning : '').not.toContain(
        'do-not-leak-this-key',
      )
    }
  })

  it('uses the configured timeout and falls back when the request aborts', async () => {
    const fetchImpl: typeof fetch = (_url, init) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener(
          'abort',
          () => reject(new Error('aborted')),
          { once: true },
        )
      })
    const provider = createRewriteFeedbackProvider({
      baseUrl: 'https://api.example.test/v1',
      model: 'model',
      apiKey: 'timeout-secret',
      timeoutMs: 5,
      fetchImpl,
    })
    const result = await evaluateExercise(rewrite, 'texto livre', {
      llmEnabled: true,
      rewriteProvider: provider,
    })
    expect(result.source).toBe('offline_fallback')
    expect('warning' in result ? result.warning : '').not.toContain(
      'timeout-secret',
    )
  })

  it('falls back when the model JSON does not match the required schema', async () => {
    const provider = createRewriteFeedbackProvider({
      baseUrl: 'http://127.0.0.1:11434/v1',
      model: 'model',
      apiKey: 'local-secret',
      fetchImpl: (async () =>
        response(JSON.stringify({ isCorrect: 'yes' }))) as typeof fetch,
    })
    const result = await evaluateExercise(rewrite, 'texto livre', {
      llmEnabled: true,
      rewriteProvider: provider,
    })
    expect(result).toMatchObject({
      status: 'needs_self_review',
      source: 'offline_fallback',
    })
  })
})
