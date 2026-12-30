import { describe, expect, it } from 'vitest'
import { MemoryLearningRepository } from '../data/memoryRepository'
import {
  getPendingMistakesForModule,
  getPendingMistakesForLesson,
  recordExerciseOutcomeForNotebook,
} from './mistakeNotebook'
import {
  createSrsScheduler,
  DEFAULT_DESIRED_RETENTION,
  deserializeCard,
  formatInterval,
  getDueCards,
} from './srs'

const now = new Date('2026-12-29T12:00:00.000Z')

describe('FSRS-7 scheduler', () => {
  it('creates a new card with a portable, valid state_json', async () => {
    const scheduler = await createSrsScheduler()
    const card = scheduler.createCard('card-1', 'lesson-1', now)
    const restored = deserializeCard(card.stateJson)

    expect(DEFAULT_DESIRED_RETENTION).toBe(0.95)
    expect(card.cardId).toBe('card-1')
    expect(card.lessonId).toBe('lesson-1')
    expect(card.dueAt).toBe(now.toISOString())
    expect(restored.cardId).toBe('card-1')
    expect(restored.dueAt.toISOString()).toBe(now.toISOString())
    expect(restored.lastReviewAt).toBeNull()
  })

  it('formats intervals in Portuguese without changing the scheduler duration', () => {
    expect(formatInterval(now, new Date(now.getTime() + 15 * 60_000))).toBe(
      '15 min',
    )
    expect(formatInterval(now, new Date(now.getTime() + 4 * 3_600_000))).toBe(
      '4 h',
    )
    expect(formatInterval(now, new Date(now.getTime() + 86_400_000))).toBe(
      '1 dia',
    )
    expect(formatInterval(now, new Date(now.getTime() + 6 * 86_400_000))).toBe(
      '6 dias',
    )
  })

  it('previews all four ratings and returns each predicted card, revlog and formatted interval', async () => {
    const scheduler = await createSrsScheduler(0.95)
    const card = scheduler.createCard('card-1', 'lesson-1', now)
    const previews = scheduler.previewRatings(card, now)

    expect(previews.map((preview) => preview.rating)).toEqual([
      'Again',
      'Hard',
      'Good',
      'Easy',
    ])
    for (const preview of previews) {
      expect(preview.card.cardId).toBe('card-1')
      expect(preview.revlog.cardId).toBe('card-1')
      expect(preview.revlog.rating).toBe(preview.rating)
      expect(preview.card.dueAt).toMatch(/Z$/)
      expect(preview.interval).toMatch(/^(\d+ min|\d+ h|\d+(,\d+)? dias?)$/)
    }
  })

  it('reviews without rounding FSRS same-day intervals and persists the returned revlog', async () => {
    const scheduler = await createSrsScheduler(0.95)
    const card = scheduler.createCard('card-1', 'lesson-1', now)
    const reviewed = scheduler.reviewCard(card, 'Again', now)

    expect(Date.parse(reviewed.card.dueAt) - now.getTime()).toBeGreaterThan(0)
    expect(Date.parse(reviewed.card.dueAt) - now.getTime()).toBeLessThan(
      86_400_000,
    )
    expect(reviewed.card.dueAt).toBe(
      new Date(reviewed.card.dueAt).toISOString(),
    )
    expect(reviewed.revlog.reviewedAt).toBe(now.toISOString())
    expect(reviewed.revlog.rating).toBe('Again')
    expect(JSON.parse(reviewed.revlog.stateJson)).toMatchObject({
      cardId: 'card-1',
    })
    expect(deserializeCard(reviewed.card.stateJson).dueAt.toISOString()).toBe(
      reviewed.card.dueAt,
    )
  })

  it('keeps 95% retention intervals no longer than 90% intervals', async () => {
    const strict = await createSrsScheduler(0.95)
    const relaxed = await createSrsScheduler(0.9)
    const strictCard = strict.createCard('same-card', 'lesson-1', now)
    const relaxedCard = relaxed.createCard('same-card', 'lesson-1', now)
    const strictDue = Date.parse(
      strict.reviewCard(strictCard, 'Good', now).card.dueAt,
    )
    const relaxedDue = Date.parse(
      relaxed.reviewCard(relaxedCard, 'Good', now).card.dueAt,
    )

    expect(strictDue).toBeLessThanOrEqual(relaxedDue)
  })

  it('rejects invalid desired retention and malformed saved state', async () => {
    await expect(createSrsScheduler(1)).rejects.toThrow(RangeError)
    expect(() => deserializeCard('{')).toThrow('JSON inválido')
    expect(() => deserializeCard('[]')).toThrow('objeto JSON')
    expect(() => deserializeCard('{}')).toThrow('formato esperado')
  })
})

describe('due-card queue', () => {
  it('includes dueAt exactly equal to now and orders the oldest cards first', async () => {
    const scheduler = await createSrsScheduler()
    const cards = [
      {
        ...scheduler.createCard('future', 'lesson-1', now),
        dueAt: '2026-12-29T12:00:00.001Z',
      },
      {
        ...scheduler.createCard('boundary', 'lesson-1', now),
        dueAt: now.toISOString(),
      },
      {
        ...scheduler.createCard('oldest', 'lesson-1', now),
        dueAt: '2026-12-28T12:00:00.000Z',
      },
      {
        ...scheduler.createCard('suspended', 'lesson-1', now),
        dueAt: '2026-12-20T12:00:00.000Z',
        scheduleStatus: 'suspended' as const,
      },
    ]
    expect(getDueCards(cards, now).map((card) => card.cardId)).toEqual([
      'oldest',
      'boundary',
    ])
  })
})

describe('mistake notebook lifecycle', () => {
  it('increments failures, resolves on a later correct answer, then reopens on a new error', async () => {
    const repository = new MemoryLearningRepository()
    const firstError = await recordExerciseOutcomeForNotebook(repository, {
      exerciseId: 'exercise-1',
      lessonId: 'lesson-1',
      isCorrect: false,
      now,
    })
    expect(firstError).toMatchObject({ errorCount: 1, status: 'pending' })

    const secondError = await recordExerciseOutcomeForNotebook(repository, {
      exerciseId: 'exercise-1',
      lessonId: 'lesson-1',
      isCorrect: false,
      now: new Date(now.getTime() + 60_000),
    })
    expect(secondError?.errorCount).toBe(2)

    const resolvedAt = new Date(now.getTime() + 120_000)
    const resolved = await recordExerciseOutcomeForNotebook(repository, {
      exerciseId: 'exercise-1',
      lessonId: 'lesson-1',
      isCorrect: true,
      now: resolvedAt,
    })
    expect(resolved).toMatchObject({
      status: 'resolved',
      resolvedAt: resolvedAt.toISOString(),
    })
    expect(await getPendingMistakesForLesson(repository, 'lesson-1')).toEqual(
      [],
    )

    const reopened = await recordExerciseOutcomeForNotebook(repository, {
      exerciseId: 'exercise-1',
      lessonId: 'lesson-1',
      isCorrect: false,
      now: new Date(now.getTime() + 180_000),
    })
    expect(reopened).toMatchObject({
      errorCount: 3,
      status: 'pending',
      resolvedAt: null,
    })
    expect(
      await getPendingMistakesForLesson(repository, 'lesson-1'),
    ).toHaveLength(1)
    expect(
      await getPendingMistakesForModule(repository, ['lesson-1']),
    ).toHaveLength(1)
    expect(await getPendingMistakesForModule(repository, [])).toEqual([])
  })
})
