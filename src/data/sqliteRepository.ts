import type {
  AppSettings,
  ExerciseAttempt,
  LearningRepository,
  LessonProgress,
  MistakeNotebookItem,
  MistakeStatus,
  SettingKey,
  SqlExecutor,
  SrsCardRecord,
  SrsRevlog,
} from './repository'

type LessonProgressRow = Omit<LessonProgress, 'lessonId'> & {
  lesson_id: string
}
type ExerciseAttemptRow = {
  id: string
  exercise_id: string
  lesson_id: string
  is_correct: number
  answer_json: string
  feedback_source: string
  created_at: string
}
type SrsCardRow = {
  card_id: string
  lesson_id: string
  due_at: string
  schedule_status: 'active' | 'suspended'
  reps: number
  lapses: number
  state_json: string
  updated_at: string
}
type SrsRevlogRow = {
  id: string
  card_id: string
  rating: SrsRevlog['rating']
  scheduled_days: number
  elapsed_days: number
  reviewed_at: string
  due_at: string
  state_json: string
}
type MistakeRow = {
  exercise_id: string
  lesson_id: string
  error_count: number
  status: MistakeStatus
  last_error_at: string
  resolved_at: string | null
}
type SettingRow = { value_json: string }

const fromProgressRow = (row: LessonProgressRow): LessonProgress => ({
  lessonId: row.lesson_id,
  status: row.status,
  attemptsCount: row.attemptsCount,
  correctCount: row.correctCount,
  completedAt: row.completedAt,
  updatedAt: row.updatedAt,
})

const fromAttemptRow = (row: ExerciseAttemptRow): ExerciseAttempt => ({
  id: row.id,
  exerciseId: row.exercise_id,
  lessonId: row.lesson_id,
  isCorrect: row.is_correct === 1,
  answer: JSON.parse(row.answer_json) as unknown,
  feedbackSource: row.feedback_source,
  createdAt: row.created_at,
})

const fromSrsCardRow = (row: SrsCardRow): SrsCardRecord => ({
  cardId: row.card_id,
  lessonId: row.lesson_id,
  dueAt: row.due_at,
  scheduleStatus: row.schedule_status,
  reps: row.reps,
  lapses: row.lapses,
  stateJson: row.state_json,
  updatedAt: row.updated_at,
})

const fromRevlogRow = (row: SrsRevlogRow): SrsRevlog => ({
  id: row.id,
  cardId: row.card_id,
  rating: row.rating,
  scheduledDays: row.scheduled_days,
  elapsedDays: row.elapsed_days,
  reviewedAt: row.reviewed_at,
  dueAt: row.due_at,
  stateJson: row.state_json,
})

const fromMistakeRow = (row: MistakeRow): MistakeNotebookItem => ({
  exerciseId: row.exercise_id,
  lessonId: row.lesson_id,
  errorCount: row.error_count,
  status: row.status,
  lastErrorAt: row.last_error_at,
  resolvedAt: row.resolved_at,
})

const encode = (value: unknown) => JSON.stringify(value)

function assertSettingKey(key: string): asserts key is SettingKey {
  if (
    ![
      'llm_enabled',
      'llm_base_url',
      'llm_model',
      'srs_desired_retention',
    ].includes(key)
  ) {
    throw new Error(`Configuração não sensível desconhecida: ${key}.`)
  }
}

export class SqliteLearningRepository implements LearningRepository {
  constructor(private readonly db: SqlExecutor) {}

  async getLessonProgress(lessonId: string): Promise<LessonProgress | null> {
    const rows = await this.db.select<LessonProgressRow>(
      'SELECT lesson_id, status, attempts_count AS attemptsCount, correct_count AS correctCount, completed_at AS completedAt, updated_at AS updatedAt FROM lesson_progress WHERE lesson_id = $1',
      [lessonId],
    )
    return rows[0] ? fromProgressRow(rows[0]) : null
  }

  async saveLessonProgress(progress: LessonProgress): Promise<void> {
    await this.db.execute(
      `INSERT INTO lesson_progress (lesson_id, status, attempts_count, correct_count, completed_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (lesson_id) DO UPDATE SET status = excluded.status, attempts_count = excluded.attempts_count,
         correct_count = excluded.correct_count, completed_at = excluded.completed_at, updated_at = excluded.updated_at`,
      [
        progress.lessonId,
        progress.status,
        progress.attemptsCount,
        progress.correctCount,
        progress.completedAt,
        progress.updatedAt,
      ],
    )
  }

  async recordExerciseAttempt(attempt: ExerciseAttempt): Promise<void> {
    await this.db.execute(
      `INSERT INTO exercise_attempts (id, exercise_id, lesson_id, is_correct, answer_json, feedback_source, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        attempt.id,
        attempt.exerciseId,
        attempt.lessonId,
        attempt.isCorrect ? 1 : 0,
        encode(attempt.answer),
        attempt.feedbackSource,
        attempt.createdAt,
      ],
    )
  }

  async getAttemptsForLesson(lessonId: string): Promise<ExerciseAttempt[]> {
    const rows = await this.db.select<ExerciseAttemptRow>(
      `SELECT id, exercise_id, lesson_id, is_correct, answer_json, feedback_source, created_at
       FROM exercise_attempts WHERE lesson_id = $1 ORDER BY created_at, id`,
      [lessonId],
    )
    return rows.map(fromAttemptRow)
  }

  async upsertSrsCard(card: SrsCardRecord): Promise<void> {
    await this.db.execute(
      `INSERT INTO srs_cards (card_id, lesson_id, due_at, schedule_status, reps, lapses, state_json, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (card_id) DO UPDATE SET lesson_id = excluded.lesson_id, due_at = excluded.due_at,
         schedule_status = excluded.schedule_status, reps = excluded.reps, lapses = excluded.lapses,
         state_json = excluded.state_json, updated_at = excluded.updated_at`,
      [
        card.cardId,
        card.lessonId,
        card.dueAt,
        card.scheduleStatus,
        card.reps,
        card.lapses,
        card.stateJson,
        card.updatedAt,
      ],
    )
  }

  async getDueSrsCards(now: Date): Promise<SrsCardRecord[]> {
    const rows = await this.db.select<SrsCardRow>(
      `SELECT card_id, lesson_id, due_at, schedule_status, reps, lapses, state_json, updated_at
       FROM srs_cards WHERE schedule_status = 'active' AND due_at <= $1 ORDER BY due_at, card_id`,
      [now.toISOString()],
    )
    return rows.map(fromSrsCardRow)
  }

  async appendSrsRevlog(revlog: SrsRevlog): Promise<void> {
    await this.db.execute(
      `INSERT INTO srs_revlogs (id, card_id, rating, scheduled_days, elapsed_days, reviewed_at, due_at, state_json)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        revlog.id,
        revlog.cardId,
        revlog.rating,
        revlog.scheduledDays,
        revlog.elapsedDays,
        revlog.reviewedAt,
        revlog.dueAt,
        revlog.stateJson,
      ],
    )
  }

  async getSrsRevlogs(cardId: string): Promise<SrsRevlog[]> {
    const rows = await this.db.select<SrsRevlogRow>(
      `SELECT id, card_id, rating, scheduled_days, elapsed_days, reviewed_at, due_at, state_json
       FROM srs_revlogs WHERE card_id = $1 ORDER BY reviewed_at, id`,
      [cardId],
    )
    return rows.map(fromRevlogRow)
  }

  async upsertMistake(mistake: MistakeNotebookItem): Promise<void> {
    await this.db.execute(
      `INSERT INTO mistake_notebook (exercise_id, lesson_id, error_count, status, last_error_at, resolved_at)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (exercise_id) DO UPDATE SET lesson_id = excluded.lesson_id, error_count = excluded.error_count,
         status = excluded.status, last_error_at = excluded.last_error_at, resolved_at = excluded.resolved_at`,
      [
        mistake.exerciseId,
        mistake.lessonId,
        mistake.errorCount,
        mistake.status,
        mistake.lastErrorAt,
        mistake.resolvedAt,
      ],
    )
  }

  async getMistakes(
    filters: { status?: MistakeStatus; lessonId?: string } = {},
  ): Promise<MistakeNotebookItem[]> {
    const conditions: string[] = []
    const values: string[] = []
    if (filters.status) {
      values.push(filters.status)
      conditions.push(`status = $${values.length}`)
    }
    if (filters.lessonId) {
      values.push(filters.lessonId)
      conditions.push(`lesson_id = $${values.length}`)
    }
    const where = conditions.length ? ` WHERE ${conditions.join(' AND ')}` : ''
    const rows = await this.db.select<MistakeRow>(
      `SELECT exercise_id, lesson_id, error_count, status, last_error_at, resolved_at FROM mistake_notebook${where} ORDER BY last_error_at DESC, exercise_id`,
      values,
    )
    return rows.map(fromMistakeRow)
  }

  async resolveMistake(exerciseId: string, resolvedAt: string): Promise<void> {
    await this.db.execute(
      `UPDATE mistake_notebook SET status = 'resolved', resolved_at = $2 WHERE exercise_id = $1`,
      [exerciseId, resolvedAt],
    )
  }

  async getSetting<K extends SettingKey>(
    key: K,
  ): Promise<AppSettings[K] | undefined> {
    assertSettingKey(key)
    const rows = await this.db.select<SettingRow>(
      'SELECT value_json FROM app_settings WHERE key = $1',
      [key],
    )
    return rows[0]
      ? (JSON.parse(rows[0].value_json) as AppSettings[K])
      : undefined
  }

  async setSetting<K extends SettingKey>(
    key: K,
    value: AppSettings[K],
  ): Promise<void> {
    assertSettingKey(key)
    await this.db.execute(
      `INSERT INTO app_settings (key, value_json, updated_at) VALUES ($1, $2, $3)
       ON CONFLICT (key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`,
      [key, encode(value), new Date().toISOString()],
    )
  }

  async reset(): Promise<void> {
    await this.db.execute('DELETE FROM exercise_attempts')
    await this.db.execute('DELETE FROM srs_revlogs')
    await this.db.execute('DELETE FROM srs_cards')
    await this.db.execute('DELETE FROM mistake_notebook')
    await this.db.execute('DELETE FROM lesson_progress')
    await this.db.execute('DELETE FROM app_settings')
  }
}
