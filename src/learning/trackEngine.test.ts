import { describe, expect, it } from 'vitest'
import type { LearningModule, Lesson } from '../content/schema'
import type { ExerciseAttempt, MistakeNotebookItem } from '../data/repository'
import {
  computeTrackState,
  DEFAULT_MASTERY_THRESHOLD,
  evaluateLessonCompletion,
  getNextRecommendedLesson,
} from './trackEngine'

function lesson(
  id: string,
  exerciseCount = 1,
  prerequisites: string[] = [],
): Lesson {
  return {
    id,
    title: `Lição ${id}`,
    prerequisites,
    blocks: [{ type: 'objective', text: 'Praticar escrita clara.' }],
    exercises: Array.from({ length: exerciseCount }, (_, index) => ({
      id: `${id}-exercise-${index + 1}`,
      lessonId: id,
      type: 'multiple_choice' as const,
      prompt: 'Escolha a resposta adequada.',
      options: [
        { id: `${id}-option-a-${index + 1}`, text: 'Resposta correta.' },
        { id: `${id}-option-b-${index + 1}`, text: 'Resposta incorreta.' },
      ],
      correctOptionId: `${id}-option-a-${index + 1}`,
      explanation: 'A explicação do exercício.',
    })),
    flashcards: [
      { id: `${id}-card`, lessonId: id, front: 'Pergunta', back: 'Resposta' },
    ],
  }
}

function module(
  id: string,
  prerequisites: string[] = [],
  lessons: Lesson[] = [lesson(`${id}-lesson`)],
): LearningModule {
  return {
    id,
    title: `Módulo ${id}`,
    status: 'published',
    prerequisites,
    lessons,
  }
}

function attemptsFor(
  target: Lesson,
  correctIndices: number[],
  createdAt = '2026-12-29T12:00:00.000Z',
): ExerciseAttempt[] {
  return target.exercises.map((exercise, index) => ({
    id: `${exercise.id}-attempt`,
    exerciseId: exercise.id,
    lessonId: target.id,
    isCorrect: correctIndices.includes(index),
    answer: exercise.id,
    feedbackSource: 'offline',
    createdAt,
  }))
}

const pendingMistake = (lessonId: string): MistakeNotebookItem => ({
  exerciseId: `${lessonId}-exercise-1`,
  lessonId,
  errorCount: 2,
  status: 'pending',
  lastErrorAt: '2026-12-29T12:00:00.000Z',
  resolvedAt: null,
})

describe('lesson mastery', () => {
  it('uses the latest attempt for each exercise and completes at exactly 80%', () => {
    const target = lesson('lesson-1', 5)
    const attempts = [
      ...attemptsFor(target, [0, 1, 2, 3, 4], '2026-12-28T12:00:00.000Z'),
      ...attemptsFor(target, [0, 1, 2, 3], '2026-12-29T12:00:00.000Z'),
    ]

    const result = evaluateLessonCompletion(target, attempts, [])
    expect(DEFAULT_MASTERY_THRESHOLD).toBe(0.8)
    expect(result.correctRate).toBe(0.8)
    expect(result.completed).toBe(true)
  })

  it('does not complete below 80% or with one unattempted exercise', () => {
    const target = lesson('lesson-1', 100)
    const belowThreshold = evaluateLessonCompletion(
      target,
      attemptsFor(
        target,
        Array.from({ length: 79 }, (_, i) => i),
      ),
      [],
    )
    expect(belowThreshold.correctRate).toBe(0.79)
    expect(belowThreshold.completed).toBe(false)

    const incomplete = evaluateLessonCompletion(
      target,
      attemptsFor(target, [0, 1]).slice(0, 2),
      [],
    )
    expect(incomplete.attemptedExerciseCount).toBe(2)
    expect(incomplete.completed).toBe(false)
  })

  it('keeps an otherwise mastered lesson incomplete while errors are pending', () => {
    const target = lesson('lesson-1')
    const result = evaluateLessonCompletion(target, attemptsFor(target, [0]), [
      pendingMistake(target.id),
    ])
    expect(result.completed).toBe(false)
    expect(result.pendingMistakeCount).toBe(1)
  })

  it('rejects an invalid mastery threshold', () => {
    expect(() =>
      evaluateLessonCompletion(lesson('lesson-1'), [], [], 1.1),
    ).toThrow(RangeError)
  })
})

describe('progressive track DAG', () => {
  const branch = [
    module('m1'),
    module('m2', ['m1']),
    module('m3', ['m1']),
    module('m4', ['m2', 'm3']),
  ]

  it('unlocks both branches after m1, and the join only after m2 and m3', () => {
    const firstState = computeTrackState({
      modules: branch,
      attempts: [],
      mistakes: [],
    })
    expect(firstState.modules.map((item) => item.status)).toEqual([
      'available',
      'locked',
      'locked',
      'locked',
    ])
    expect(firstState.modules[3]?.blockedReason).toContain('Conclua os módulos')

    const firstLesson = branch[0]!.lessons[0]!
    const secondLesson = branch[1]!.lessons[0]!
    const thirdLesson = branch[2]!.lessons[0]!
    const secondState = computeTrackState({
      modules: branch,
      attempts: [
        ...attemptsFor(firstLesson, [0]),
        ...attemptsFor(secondLesson, [0]),
      ],
      mistakes: [],
    })
    expect(secondState.modules.map((item) => item.status)).toEqual([
      'completed',
      'completed',
      'available',
      'locked',
    ])

    const joinedState = computeTrackState({
      modules: branch,
      attempts: [
        ...attemptsFor(firstLesson, [0]),
        ...attemptsFor(secondLesson, [0]),
        ...attemptsFor(thirdLesson, [0]),
      ],
      mistakes: [],
    })
    expect(joinedState.modules[3]?.status).toBe('available')
  })

  it('keeps a dependent lesson locked and reports its prerequisite', () => {
    const sequential = module('m1', [], [lesson('l1'), lesson('l2', 1, ['l1'])])
    const initial = computeTrackState({
      modules: [sequential],
      attempts: [],
      mistakes: [],
    })
    expect(initial.modules[0]?.lessons.map((item) => item.status)).toEqual([
      'available',
      'locked',
    ])
    expect(initial.modules[0]?.lessons[1]?.blockedReason).toContain(
      'Conclua a lição Lição l1',
    )

    const advanced = computeTrackState({
      modules: [sequential],
      attempts: attemptsFor(sequential.lessons[0]!, [0]),
      mistakes: [],
    })
    expect(advanced.modules[0]?.lessons[1]?.status).toBe('available')
  })

  it('reports pending-error count as a readable block reason', () => {
    const target = module('m1')
    const targetLesson = target.lessons[0]!
    const state = computeTrackState({
      modules: [target],
      attempts: attemptsFor(targetLesson, [0]),
      mistakes: [
        pendingMistake(targetLesson.id),
        { ...pendingMistake(targetLesson.id), exerciseId: 'another' },
      ],
    })
    expect(state.modules[0]?.lessons[0]?.status).toBe('in_progress')
    expect(state.modules[0]?.lessons[0]?.blockedReason).toBe(
      'Resolva 2 erros pendentes.',
    )
  })

  it('reports unexpected cycles and missing prerequisites clearly', () => {
    const cycle = [module('a', ['b']), module('b', ['a'])]
    expect(() =>
      computeTrackState({ modules: cycle, attempts: [], mistakes: [] }),
    ).toThrow('Ciclo inesperado no DAG de módulos')
    expect(() =>
      computeTrackState({
        modules: [module('a', ['missing'])],
        attempts: [],
        mistakes: [],
      }),
    ).toThrow('depende de item inexistente "missing"')
  })

  it('returns a clear empty state and recommends in-progress before available lessons', () => {
    const empty = computeTrackState({ modules: [], attempts: [], mistakes: [] })
    expect(empty.modules).toEqual([])
    expect(empty.completionRate).toBe(0)
    expect(getNextRecommendedLesson(empty)).toBeNull()

    const availableModule = module(
      'm1',
      [],
      [lesson('available'), lesson('progress')],
    )
    const progressLesson = availableModule.lessons[1]!
    const track = computeTrackState({
      modules: [availableModule],
      attempts: attemptsFor(progressLesson, []),
      mistakes: [],
    })
    expect(getNextRecommendedLesson(track)?.id).toBe('progress')
  })
})
