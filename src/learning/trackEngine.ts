import type { ExerciseAttempt, MistakeNotebookItem } from '../data/repository'
import type { LearningModule, Lesson } from '../content/schema'

export const DEFAULT_MASTERY_THRESHOLD = 0.8

export type TrackItemStatus =
  'locked' | 'available' | 'in_progress' | 'completed'

export type LessonProgressView = {
  id: string
  moduleId: string
  title: string
  status: TrackItemStatus
  completionRate: number
  correctRate: number
  attemptedExerciseCount: number
  totalExerciseCount: number
  pendingMistakeCount: number
  blockedReason: string | null
}

export type ModuleProgressView = {
  id: string
  title: string
  status: TrackItemStatus
  completionRate: number
  lessons: LessonProgressView[]
  blockedReason: string | null
}

export type TrackState = {
  modules: ModuleProgressView[]
  completionRate: number
  completedLessonCount: number
  totalLessonCount: number
}

export type LessonCompletion = {
  completed: boolean
  correctRate: number
  attemptedExerciseCount: number
  totalExerciseCount: number
  pendingMistakeCount: number
}

type TrackInput = {
  modules: LearningModule[]
  attempts: ExerciseAttempt[]
  mistakes: MistakeNotebookItem[]
  masteryThreshold?: number
}

function latestAttemptByExercise(
  attempts: ExerciseAttempt[],
): Map<string, ExerciseAttempt> {
  const latest = new Map<string, ExerciseAttempt>()
  for (const attempt of attempts) {
    const previous = latest.get(attempt.exerciseId)
    if (
      !previous ||
      attempt.createdAt.localeCompare(previous.createdAt) > 0 ||
      (attempt.createdAt === previous.createdAt &&
        attempt.id.localeCompare(previous.id) > 0)
    ) {
      latest.set(attempt.exerciseId, attempt)
    }
  }
  return latest
}

export function evaluateLessonCompletion(
  lesson: Lesson,
  attempts: ExerciseAttempt[],
  mistakes: MistakeNotebookItem[],
  masteryThreshold = DEFAULT_MASTERY_THRESHOLD,
): LessonCompletion {
  if (masteryThreshold < 0 || masteryThreshold > 1) {
    throw new RangeError('O limiar de domínio precisa estar entre 0 e 1.')
  }
  const exerciseIds = new Set(lesson.exercises.map((exercise) => exercise.id))
  const latest = latestAttemptByExercise(
    attempts.filter(
      (attempt) =>
        attempt.lessonId === lesson.id && exerciseIds.has(attempt.exerciseId),
    ),
  )
  const attemptedExerciseCount = [...exerciseIds].filter((id) =>
    latest.has(id),
  ).length
  const correctCount = [...exerciseIds].filter(
    (id) => latest.get(id)?.isCorrect,
  ).length
  const totalExerciseCount = exerciseIds.size
  const correctRate =
    totalExerciseCount === 0 ? 0 : correctCount / totalExerciseCount
  const pendingMistakeCount = mistakes.filter(
    (mistake) => mistake.lessonId === lesson.id && mistake.status === 'pending',
  ).length

  return {
    completed:
      totalExerciseCount > 0 &&
      attemptedExerciseCount === totalExerciseCount &&
      correctRate >= masteryThreshold &&
      pendingMistakeCount === 0,
    correctRate,
    attemptedExerciseCount,
    totalExerciseCount,
    pendingMistakeCount,
  }
}

function topologicalOrder<T extends { id: string; prerequisites: string[] }>(
  items: T[],
  label: string,
): T[] {
  const byId = new Map(items.map((item) => [item.id, item]))
  const incoming = new Map(items.map((item) => [item.id, 0]))
  const dependents = new Map<string, string[]>()

  for (const item of items) {
    for (const prerequisite of item.prerequisites) {
      if (!byId.has(prerequisite)) {
        throw new Error(
          `${label} "${item.id}" depende de item inexistente "${prerequisite}".`,
        )
      }
      incoming.set(item.id, (incoming.get(item.id) ?? 0) + 1)
      dependents.set(prerequisite, [
        ...(dependents.get(prerequisite) ?? []),
        item.id,
      ])
    }
  }

  const ready = items
    .filter((item) => incoming.get(item.id) === 0)
    .map((item) => item.id)
  const ordered: T[] = []
  while (ready.length > 0) {
    const id = ready.shift()!
    const item = byId.get(id)
    if (!item) continue
    ordered.push(item)
    for (const dependent of dependents.get(id) ?? []) {
      const nextCount = (incoming.get(dependent) ?? 0) - 1
      incoming.set(dependent, nextCount)
      if (nextCount === 0) ready.push(dependent)
    }
  }

  if (ordered.length !== items.length) {
    const cycleItems = items
      .filter((item) => (incoming.get(item.id) ?? 0) > 0)
      .map((item) => item.id)
    throw new Error(
      `Ciclo inesperado no DAG de ${label}: ${cycleItems.join(' → ')}.`,
    )
  }
  return ordered
}

function prerequisiteReason(
  titles: string[],
  noun: 'módulo' | 'lição',
): string | null {
  if (titles.length === 0) return null
  if (noun === 'módulo') {
    return titles.length === 1
      ? `Conclua ${titles[0]} primeiro.`
      : `Conclua os módulos ${titles.join(', ')} primeiro.`
  }
  return titles.length === 1
    ? `Conclua a lição ${titles[0]} primeiro.`
    : `Conclua as lições ${titles.join(', ')} primeiro.`
}

function mistakeReason(count: number): string {
  return count === 1
    ? 'Resolva 1 erro pendente.'
    : `Resolva ${count} erros pendentes.`
}

export function computeTrackState(input: TrackInput): TrackState {
  const {
    modules,
    attempts,
    mistakes,
    masteryThreshold = DEFAULT_MASTERY_THRESHOLD,
  } = input
  if (masteryThreshold < 0 || masteryThreshold > 1) {
    throw new RangeError('O limiar de domínio precisa estar entre 0 e 1.')
  }

  const publishedModules = modules.filter(
    (module) => module.status === 'published',
  )
  const orderedModules = topologicalOrder(publishedModules, 'módulos')
  const allLessons = publishedModules.flatMap((module) => module.lessons)
  topologicalOrder(allLessons, 'lições')

  const lessonById = new Map(allLessons.map((lesson) => [lesson.id, lesson]))
  const completedModuleIds = new Set<string>()
  const completedLessonIds = new Set<string>()
  const moduleViews = new Map<string, ModuleProgressView>()
  const lessonViews = new Map<string, LessonProgressView>()

  for (const module of orderedModules) {
    const modulePrerequisiteTitles = module.prerequisites
      .filter((id) => !completedModuleIds.has(id))
      .map((id) => moduleViews.get(id)?.title ?? id)
    const moduleReason = prerequisiteReason(modulePrerequisiteTitles, 'módulo')
    const localLessonIds = new Set(module.lessons.map((lesson) => lesson.id))
    const lessons = topologicalOrder(
      module.lessons.map((lesson) => ({
        ...lesson,
        prerequisites: lesson.prerequisites.filter((id) =>
          localLessonIds.has(id),
        ),
      })),
      `lições do módulo ${module.id}`,
    )
    const currentLessonViews: LessonProgressView[] = []

    for (const lesson of lessons) {
      const result = evaluateLessonCompletion(
        lesson,
        attempts,
        mistakes,
        masteryThreshold,
      )
      const missingLessonTitles = lesson.prerequisites
        .filter((id) => !completedLessonIds.has(id))
        .map((id) => lessonById.get(id)?.title ?? id)
      const reason =
        moduleReason ?? prerequisiteReason(missingLessonTitles, 'lição')
      const status: TrackItemStatus = reason
        ? 'locked'
        : result.completed
          ? 'completed'
          : result.attemptedExerciseCount > 0
            ? 'in_progress'
            : 'available'
      const lessonView: LessonProgressView = {
        id: lesson.id,
        moduleId: module.id,
        title: lesson.title,
        status,
        completionRate: result.totalExerciseCount
          ? result.attemptedExerciseCount / result.totalExerciseCount
          : 0,
        correctRate: result.correctRate,
        attemptedExerciseCount: result.attemptedExerciseCount,
        totalExerciseCount: result.totalExerciseCount,
        pendingMistakeCount: result.pendingMistakeCount,
        blockedReason:
          reason ??
          (result.pendingMistakeCount
            ? mistakeReason(result.pendingMistakeCount)
            : null),
      }
      currentLessonViews.push(lessonView)
      lessonViews.set(lesson.id, lessonView)
      if (status === 'completed') completedLessonIds.add(lesson.id)
    }

    const completedCount = currentLessonViews.filter(
      (lesson) => lesson.status === 'completed',
    ).length
    const allCompleted =
      currentLessonViews.length > 0 &&
      completedCount === currentLessonViews.length
    const hasProgress = currentLessonViews.some(
      (lesson) => lesson.attemptedExerciseCount > 0,
    )
    const status: TrackItemStatus = moduleReason
      ? 'locked'
      : allCompleted
        ? 'completed'
        : hasProgress
          ? 'in_progress'
          : 'available'
    const moduleView: ModuleProgressView = {
      id: module.id,
      title: module.title,
      status,
      completionRate: currentLessonViews.length
        ? completedCount / currentLessonViews.length
        : 0,
      lessons: currentLessonViews,
      blockedReason: moduleReason,
    }
    moduleViews.set(module.id, moduleView)
    if (status === 'completed') completedModuleIds.add(module.id)
  }

  const views = modules
    .filter((module) => module.status === 'published')
    .map((module) => moduleViews.get(module.id)!)
  const totalLessonCount = views.reduce(
    (total, module) => total + module.lessons.length,
    0,
  )
  const completedLessonCount = views.reduce(
    (total, module) =>
      total +
      module.lessons.filter((lesson) => lesson.status === 'completed').length,
    0,
  )
  return {
    modules: views,
    completionRate: totalLessonCount
      ? completedLessonCount / totalLessonCount
      : 0,
    completedLessonCount,
    totalLessonCount,
  }
}

export function getNextRecommendedLesson(
  track: TrackState,
): LessonProgressView | null {
  const lessons = track.modules.flatMap((module) => module.lessons)
  return (
    lessons.find((lesson) => lesson.status === 'in_progress') ??
    lessons.find((lesson) => lesson.status === 'available') ??
    null
  )
}
