import type {
  AppSettings,
  ExerciseAttempt,
  LearningRepository,
  LessonProgress,
  MistakeNotebookItem,
  MistakeStatus,
  SettingKey,
  SrsCardRecord,
  SrsRevlog,
} from './repository'

export class MemoryLearningRepository implements LearningRepository {
  private readonly progress = new Map<string, LessonProgress>()
  private readonly attempts = new Map<string, ExerciseAttempt>()
  private readonly cards = new Map<string, SrsCardRecord>()
  private readonly revlogs = new Map<string, SrsRevlog>()
  private readonly mistakes = new Map<string, MistakeNotebookItem>()
  private readonly settings = new Map<SettingKey, AppSettings[SettingKey]>()

  async getLessonProgress(lessonId: string): Promise<LessonProgress | null> {
    const item = this.progress.get(lessonId)
    return item ? structuredClone(item) : null
  }

  async saveLessonProgress(item: LessonProgress): Promise<void> {
    this.progress.set(item.lessonId, structuredClone(item))
  }

  async recordExerciseAttempt(item: ExerciseAttempt): Promise<void> {
    if (this.attempts.has(item.id))
      throw new Error(`A tentativa "${item.id}" já existe.`)
    this.attempts.set(item.id, structuredClone(item))
  }

  async getAttemptsForLesson(lessonId: string): Promise<ExerciseAttempt[]> {
    return [...this.attempts.values()]
      .filter((item) => item.lessonId === lessonId)
      .sort(
        (left, right) =>
          left.createdAt.localeCompare(right.createdAt) ||
          left.id.localeCompare(right.id),
      )
      .map((item) => structuredClone(item))
  }

  async upsertSrsCard(item: SrsCardRecord): Promise<void> {
    this.cards.set(item.cardId, structuredClone(item))
  }

  async getDueSrsCards(now: Date): Promise<SrsCardRecord[]> {
    return [...this.cards.values()]
      .filter(
        (item) =>
          item.scheduleStatus === 'active' &&
          Date.parse(item.dueAt) <= now.getTime(),
      )
      .sort(
        (left, right) =>
          left.dueAt.localeCompare(right.dueAt) ||
          left.cardId.localeCompare(right.cardId),
      )
      .map((item) => structuredClone(item))
  }

  async appendSrsRevlog(item: SrsRevlog): Promise<void> {
    if (this.revlogs.has(item.id))
      throw new Error(`A revisão "${item.id}" já existe.`)
    this.revlogs.set(item.id, structuredClone(item))
  }

  async getSrsRevlogs(cardId: string): Promise<SrsRevlog[]> {
    return [...this.revlogs.values()]
      .filter((item) => item.cardId === cardId)
      .sort(
        (left, right) =>
          left.reviewedAt.localeCompare(right.reviewedAt) ||
          left.id.localeCompare(right.id),
      )
      .map((item) => structuredClone(item))
  }

  async upsertMistake(item: MistakeNotebookItem): Promise<void> {
    this.mistakes.set(item.exerciseId, structuredClone(item))
  }

  async getMistakes(
    filters: { status?: MistakeStatus; lessonId?: string } = {},
  ): Promise<MistakeNotebookItem[]> {
    return [...this.mistakes.values()]
      .filter((item) => !filters.status || item.status === filters.status)
      .filter((item) => !filters.lessonId || item.lessonId === filters.lessonId)
      .sort(
        (left, right) =>
          right.lastErrorAt.localeCompare(left.lastErrorAt) ||
          left.exerciseId.localeCompare(right.exerciseId),
      )
      .map((item) => structuredClone(item))
  }

  async resolveMistake(exerciseId: string, resolvedAt: string): Promise<void> {
    const item = this.mistakes.get(exerciseId)
    if (!item) return
    this.mistakes.set(exerciseId, { ...item, status: 'resolved', resolvedAt })
  }

  async getSetting<K extends SettingKey>(
    key: K,
  ): Promise<AppSettings[K] | undefined> {
    this.assertSettingKey(key)
    return this.settings.get(key) as AppSettings[K] | undefined
  }

  async setSetting<K extends SettingKey>(
    key: K,
    value: AppSettings[K],
  ): Promise<void> {
    this.assertSettingKey(key)
    this.settings.set(key, structuredClone(value) as AppSettings[SettingKey])
  }

  private assertSettingKey(key: string): asserts key is SettingKey {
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

  async reset(): Promise<void> {
    this.progress.clear()
    this.attempts.clear()
    this.cards.clear()
    this.revlogs.clear()
    this.mistakes.clear()
    this.settings.clear()
  }
}
