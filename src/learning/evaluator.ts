import type { Exercise } from '../content/schema'
import {
  LlmRewriteFeedbackProvider,
  type LlmProviderOptions,
  type RewriteFeedbackProvider,
  type RewriteProviderResult,
} from './llmProvider'

export type EvaluationSource = 'offline' | 'llm' | 'offline_fallback'
export type RewriteExerciseFeedback = {
  isCorrect: boolean | null
  score?: number
  status: 'answered' | 'needs_self_review'
  explanation: string
  feedback: string
  suggestions?: string[]
  modelAnswer?: string
  rubric?: string[]
  source: EvaluationSource
  warning?: string
}

export type ExerciseEvaluation = {
  isCorrect: boolean
  explanation: string
  feedback: string
  selectedOptionId?: string
  correctOptionId?: string
  source: EvaluationSource
}

export type ExerciseAnswer = string | { selectedOptionId: string }

export function normalizeAnswer(
  input: string,
  options: {
    caseSensitive?: boolean
    accentSensitive?: boolean
    trimPeripheralPunctuation?: boolean
  } = {},
): string {
  const {
    caseSensitive = false,
    accentSensitive = true,
    trimPeripheralPunctuation = true,
  } = options
  let normalized = input.normalize('NFC').replace(/\s+/gu, ' ').trim()
  if (trimPeripheralPunctuation) {
    normalized = normalized
      .replace(/^[\p{P}\p{S}]+|[\p{P}\p{S}]+$/gu, '')
      .trim()
  }
  if (!accentSensitive) {
    normalized = normalized
      .normalize('NFD')
      .replace(/\p{Diacritic}/gu, '')
      .normalize('NFC')
  }
  return caseSensitive ? normalized : normalized.toLocaleLowerCase('pt-BR')
}

function offlineRewrite(
  exercise: Extract<Exercise, { type: 'rewrite' }>,
  answer: string,
): RewriteExerciseFeedback {
  const normalized = normalizeAnswer(answer)
  const accepted = exercise.acceptedVariants.some(
    (variant) => normalizeAnswer(variant) === normalized,
  )
  return {
    isCorrect: accepted ? true : null,
    status: accepted ? 'answered' : 'needs_self_review',
    explanation: exercise.explanation,
    feedback: accepted
      ? 'Sua reescrita corresponde a uma das respostas aceitas.'
      : 'Compare sua resposta com o modelo e use a rubrica para fazer a autoavaliação.',
    modelAnswer: exercise.modelAnswer,
    rubric: exercise.rubric,
    source: 'offline',
  }
}

function applyProviderResult(
  exercise: Extract<Exercise, { type: 'rewrite' }>,
  result: RewriteProviderResult,
): RewriteExerciseFeedback {
  return {
    isCorrect: result.isCorrect,
    score: result.score,
    status: 'answered',
    explanation: exercise.explanation,
    feedback: result.feedback,
    suggestions: result.suggestions,
    modelAnswer: exercise.modelAnswer,
    rubric: exercise.rubric,
    source: 'llm',
  }
}

export async function evaluateExercise(
  exercise: Exercise,
  answer: ExerciseAnswer,
  options: {
    llmEnabled?: boolean
    rewriteProvider?: RewriteFeedbackProvider
  } = {},
): Promise<ExerciseEvaluation | RewriteExerciseFeedback> {
  if (exercise.type === 'multiple_choice') {
    const selectedOptionId =
      typeof answer === 'string' ? answer : answer.selectedOptionId
    const selected = exercise.options.find(
      (option) => option.id === selectedOptionId,
    )
    const correct = exercise.options.find(
      (option) => option.id === exercise.correctOptionId,
    )
    const isCorrect = selectedOptionId === exercise.correctOptionId
    const selectionFeedback = selected
      ? `Você selecionou "${selected.text}".`
      : 'Selecione uma das opções disponíveis.'
    const correctFeedback = isCorrect
      ? 'Essa é a resposta correta.'
      : `A resposta correta é "${correct?.text ?? exercise.correctOptionId}".`
    return {
      isCorrect,
      explanation: exercise.explanation,
      feedback: `${selectionFeedback} ${correctFeedback}`,
      selectedOptionId,
      correctOptionId: exercise.correctOptionId,
      source: 'offline',
    }
  }

  const answerText = typeof answer === 'string' ? answer : ''
  if (exercise.type === 'fill_blank') {
    const normalized = normalizeAnswer(answerText, {
      caseSensitive: exercise.caseSensitive,
      accentSensitive: exercise.accentSensitive,
    })
    const isCorrect = exercise.acceptedAnswers.some(
      (accepted) =>
        normalizeAnswer(accepted, {
          caseSensitive: exercise.caseSensitive,
          accentSensitive: exercise.accentSensitive,
        }) === normalized,
    )
    return {
      isCorrect,
      explanation: exercise.explanation,
      feedback: isCorrect
        ? 'Sua resposta está correta.'
        : 'A resposta não corresponde a uma das formas aceitas.',
      source: 'offline',
    }
  }

  const offline = offlineRewrite(exercise, answerText)
  if (!options.llmEnabled || !options.rewriteProvider) return offline
  try {
    return applyProviderResult(
      exercise,
      await options.rewriteProvider.evaluate({
        prompt: exercise.prompt,
        answer: answerText,
        modelAnswer: exercise.modelAnswer,
        rubric: exercise.rubric,
      }),
    )
  } catch {
    return {
      ...offline,
      source: 'offline_fallback',
      warning:
        'A correção automática não respondeu. Sua resposta permanece disponível para autoavaliação offline.',
    }
  }
}

export function createRewriteFeedbackProvider(
  options: LlmProviderOptions,
): RewriteFeedbackProvider {
  return new LlmRewriteFeedbackProvider(options)
}
