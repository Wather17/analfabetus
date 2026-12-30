import { describe, expect, it, vi } from 'vitest'
import { INITIAL_MIGRATION_SQL, MIGRATIONS } from './migrations'
import {
  createLlmSecretStore,
  createRepository,
  MemoryLearningRepository,
  SqliteLearningRepository,
} from './index'
import type { SqlExecutor, SrsCardRecord } from './repository'

const now = new Date('2026-12-29T12:00:00.000Z')

const card = (
  cardId: string,
  dueAt: string,
  scheduleStatus: SrsCardRecord['scheduleStatus'] = 'active',
): SrsCardRecord => ({
  cardId,
  lessonId: 'lesson-1',
  dueAt,
  scheduleStatus,
  reps: 1,
  lapses: 0,
  stateJson: '{"state":"review"}',
  updatedAt: now.toISOString(),
})

describe('SQLite migrations', () => {
  it('uses one ordered, idempotent migration containing every local table and index', () => {
    expect(MIGRATIONS.map((migration) => migration.version)).toEqual([1])
    expect(MIGRATIONS[0]?.sql).toBe(INITIAL_MIGRATION_SQL)
    for (const table of [
      'schema_migrations',
      'lesson_progress',
      'exercise_attempts',
      'srs_cards',
      'srs_revlogs',
      'mistake_notebook',
      'app_settings',
    ]) {
      expect(INITIAL_MIGRATION_SQL).toMatch(
        new RegExp(`CREATE TABLE IF NOT EXISTS ${table}\\b`),
      )
    }
    expect(INITIAL_MIGRATION_SQL).toContain(
      'CREATE INDEX IF NOT EXISTS idx_srs_cards_due_at',
    )
    expect(INITIAL_MIGRATION_SQL).toContain('state_json TEXT NOT NULL')
    expect(INITIAL_MIGRATION_SQL).toContain(
      "CHECK (key IN ('llm_enabled', 'llm_base_url', 'llm_model', 'srs_desired_retention'))",
    )
  })
})

describe('LearningRepository in memory', () => {
  it('selects the memory adapter outside Tauri', async () => {
    await expect(createRepository()).resolves.toBeInstanceOf(
      MemoryLearningRepository,
    )
  })

  it('round-trips lesson progress and resets it', async () => {
    const repository = new MemoryLearningRepository()
    const progress = {
      lessonId: 'lesson-1',
      status: 'in_progress' as const,
      attemptsCount: 3,
      correctCount: 2,
      completedAt: null,
      updatedAt: now.toISOString(),
    }
    await repository.saveLessonProgress(progress)
    expect(await repository.getLessonProgress('lesson-1')).toEqual(progress)
    await repository.reset()
    expect(await repository.getLessonProgress('lesson-1')).toBeNull()
  })

  it('records attempts in order and rejects duplicate attempt IDs', async () => {
    const repository = new MemoryLearningRepository()
    const attempt = {
      id: 'attempt-1',
      exerciseId: 'exercise-1',
      lessonId: 'lesson-1',
      isCorrect: false,
      answer: { text: 'wrong' },
      feedbackSource: 'offline',
      createdAt: now.toISOString(),
    }
    await repository.recordExerciseAttempt(attempt)
    await expect(repository.recordExerciseAttempt(attempt)).rejects.toThrow(
      'já existe',
    )
    expect(await repository.getAttemptsForLesson('lesson-1')).toEqual([attempt])
  })

  it('upserts cards and returns only active cards due at or before the boundary, oldest first', async () => {
    const repository = new MemoryLearningRepository()
    await repository.upsertSrsCard(card('future', '2026-12-29T12:00:00.001Z'))
    await repository.upsertSrsCard(card('boundary', now.toISOString()))
    await repository.upsertSrsCard(card('oldest', '2026-12-28T12:00:00.000Z'))
    await repository.upsertSrsCard(
      card('suspended', '2026-12-20T12:00:00.000Z', 'suspended'),
    )
    await repository.upsertSrsCard({
      ...card('boundary', now.toISOString()),
      reps: 2,
    })

    const due = await repository.getDueSrsCards(now)
    expect(due.map((item) => item.cardId)).toEqual(['oldest', 'boundary'])
    expect(due[1]?.reps).toBe(2)
  })

  it('appends immutable review logs and sorts them by time', async () => {
    const repository = new MemoryLearningRepository()
    const later = {
      id: 'rev-2',
      cardId: 'card-1',
      rating: 'Good' as const,
      scheduledDays: 2,
      elapsedDays: 1,
      reviewedAt: '2026-12-29T12:00:00.000Z',
      dueAt: '2026-12-31T12:00:00.000Z',
      stateJson: '{}',
    }
    const earlier = {
      ...later,
      id: 'rev-1',
      reviewedAt: '2026-12-28T12:00:00.000Z',
    }
    await repository.appendSrsRevlog(later)
    await repository.appendSrsRevlog(earlier)
    await expect(repository.appendSrsRevlog(later)).rejects.toThrow('já existe')
    expect(
      (await repository.getSrsRevlogs('card-1')).map((item) => item.id),
    ).toEqual(['rev-1', 'rev-2'])
  })

  it('filters, resolves, and resets notebook mistakes', async () => {
    const repository = new MemoryLearningRepository()
    await repository.upsertMistake({
      exerciseId: 'exercise-1',
      lessonId: 'lesson-1',
      errorCount: 2,
      status: 'pending',
      lastErrorAt: now.toISOString(),
      resolvedAt: null,
    })
    await repository.upsertMistake({
      exerciseId: 'exercise-2',
      lessonId: 'lesson-2',
      errorCount: 1,
      status: 'pending',
      lastErrorAt: '2026-12-28T12:00:00.000Z',
      resolvedAt: null,
    })
    await repository.resolveMistake('exercise-1', now.toISOString())
    expect(
      await repository.getMistakes({ status: 'pending', lessonId: 'lesson-1' }),
    ).toEqual([])
    expect(
      (await repository.getMistakes({ status: 'resolved' }))[0]?.resolvedAt,
    ).toBe(now.toISOString())
    await repository.reset()
    expect(await repository.getMistakes()).toEqual([])
  })

  it('stores only non-sensitive settings', async () => {
    const repository = new MemoryLearningRepository()
    await repository.setSetting('llm_enabled', true)
    await repository.setSetting('llm_base_url', 'https://example.test/v1')
    await repository.setSetting('llm_model', 'model-name')
    await repository.setSetting('srs_desired_retention', 0.95)
    expect(await repository.getSetting('llm_enabled')).toBe(true)
    expect(await repository.getSetting('llm_base_url')).toBe(
      'https://example.test/v1',
    )
    expect(await repository.getSetting('llm_model')).toBe('model-name')
    expect(await repository.getSetting('srs_desired_retention')).toBe(0.95)
    await expect(
      repository.setSetting('llm_api_key' as 'llm_enabled', 'secret' as never),
    ).rejects.toThrow('Configuração não sensível desconhecida')
    await repository.reset()
    expect(await repository.getSetting('llm_enabled')).toBeUndefined()
  })

  it('keeps the browser-development API key only in the current session object', async () => {
    const secretStore = createLlmSecretStore()
    await secretStore.set('session-only-secret')
    expect(await secretStore.get()).toBe('session-only-secret')
    await secretStore.delete()
    expect(await secretStore.get()).toBeNull()
  })
})

describe('SQLite repository query boundary', () => {
  it('uses bound parameters for card upsert and due-card comparisons', async () => {
    const execute = vi.fn<SqlExecutor['execute']>().mockResolvedValue(undefined)
    const selectMock = vi.fn(async (query: string, bindValues?: unknown[]) => {
      void query
      void bindValues
      return [] as unknown[]
    })
    const select: SqlExecutor['select'] = async <T>(
      query: string,
      bindValues?: unknown[],
    ) => (await selectMock(query, bindValues)) as T[]
    const repository = new SqliteLearningRepository({ execute, select })
    const boundaryCard = card('card-1', now.toISOString())

    await repository.upsertSrsCard(boundaryCard)
    await repository.getDueSrsCards(now)

    expect(execute.mock.calls[0]?.[0]).toContain(
      'ON CONFLICT (card_id) DO UPDATE',
    )
    expect(execute.mock.calls[0]?.[1]).toContain(boundaryCard.cardId)
    expect(selectMock.mock.calls[0]?.[0]).toContain('due_at <= $1')
    expect(selectMock.mock.calls[0]?.[1]).toEqual([now.toISOString()])
  })
})
