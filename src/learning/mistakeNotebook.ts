import type {
  LearningRepository,
  MistakeNotebookItem,
} from '../data/repository'

export type ExerciseOutcome = {
  exerciseId: string
  lessonId: string
  isCorrect: boolean
  now: Date
}

export async function recordExerciseOutcomeForNotebook(
  repository: LearningRepository,
  outcome: ExerciseOutcome,
): Promise<MistakeNotebookItem | null> {
  const now = outcome.now.toISOString()
  const existing = (
    await repository.getMistakes({ lessonId: outcome.lessonId })
  ).find((mistake) => mistake.exerciseId === outcome.exerciseId)

  if (outcome.isCorrect) {
    if (existing?.status === 'pending') {
      await repository.resolveMistake(outcome.exerciseId, now)
      return {
        ...existing,
        status: 'resolved',
        resolvedAt: now,
      }
    }
    return existing ?? null
  }

  const mistake: MistakeNotebookItem = {
    exerciseId: outcome.exerciseId,
    lessonId: outcome.lessonId,
    errorCount: (existing?.errorCount ?? 0) + 1,
    status: 'pending',
    lastErrorAt: now,
    resolvedAt: null,
  }
  await repository.upsertMistake(mistake)
  return mistake
}

export async function getPendingMistakesForLesson(
  repository: LearningRepository,
  lessonId: string,
): Promise<MistakeNotebookItem[]> {
  return repository.getMistakes({ status: 'pending', lessonId })
}

export async function getPendingMistakesForModule(
  repository: LearningRepository,
  lessonIds: string[],
): Promise<MistakeNotebookItem[]> {
  if (lessonIds.length === 0) return []
  const wantedLessons = new Set(lessonIds)
  return (await repository.getMistakes({ status: 'pending' })).filter(
    (mistake) => wantedLessons.has(mistake.lessonId),
  )
}

export async function getPendingMistakeCount(
  repository: LearningRepository,
  lessonIds?: string[],
): Promise<number> {
  if (lessonIds && lessonIds.length === 0) return 0
  const pending = await repository.getMistakes({ status: 'pending' })
  if (!lessonIds) return pending.length
  const wantedLessons = new Set(lessonIds)
  return pending.filter((mistake) => wantedLessons.has(mistake.lessonId)).length
}
