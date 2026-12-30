export type LessonProgressStatus = 'not_started' | 'in_progress' | 'completed'

export type LessonProgress = {
  lessonId: string
  status: LessonProgressStatus
  attemptsCount: number
  correctCount: number
  completedAt: string | null
  updatedAt: string
}

export type ExerciseAttempt = {
  id: string
  exerciseId: string
  lessonId: string
  isCorrect: boolean
  answer: unknown
  feedbackSource: string
  createdAt: string
}

export type SrsCardRecord = {
  cardId: string
  lessonId: string
  dueAt: string
  scheduleStatus: 'active' | 'suspended'
  reps: number
  lapses: number
  stateJson: string
  updatedAt: string
}

export type SrsRevlog = {
  id: string
  cardId: string
  rating: 'Again' | 'Hard' | 'Good' | 'Easy'
  scheduledDays: number
  elapsedDays: number
  reviewedAt: string
  dueAt: string
  stateJson: string
}

export type MistakeStatus = 'pending' | 'resolved'
export type MistakeNotebookItem = {
  exerciseId: string
  lessonId: string
  errorCount: number
  status: MistakeStatus
  lastErrorAt: string
  resolvedAt: string | null
}

export type AppSettings = {
  llm_enabled: boolean
  llm_base_url: string
  llm_model: string
  srs_desired_retention: number
}

export type SettingKey = keyof AppSettings

export interface LearningRepository {
  getLessonProgress(lessonId: string): Promise<LessonProgress | null>
  saveLessonProgress(progress: LessonProgress): Promise<void>
  recordExerciseAttempt(attempt: ExerciseAttempt): Promise<void>
  getAttemptsForLesson(lessonId: string): Promise<ExerciseAttempt[]>
  upsertSrsCard(card: SrsCardRecord): Promise<void>
  getDueSrsCards(now: Date): Promise<SrsCardRecord[]>
  appendSrsRevlog(revlog: SrsRevlog): Promise<void>
  getSrsRevlogs(cardId: string): Promise<SrsRevlog[]>
  upsertMistake(mistake: MistakeNotebookItem): Promise<void>
  getMistakes(filters?: {
    status?: MistakeStatus
    lessonId?: string
  }): Promise<MistakeNotebookItem[]>
  resolveMistake(exerciseId: string, resolvedAt: string): Promise<void>
  getSetting<K extends SettingKey>(key: K): Promise<AppSettings[K] | undefined>
  setSetting<K extends SettingKey>(key: K, value: AppSettings[K]): Promise<void>
  reset(): Promise<void>
}

export interface SqlExecutor {
  select<T>(query: string, bindValues?: unknown[]): Promise<T[]>
  execute(query: string, bindValues?: unknown[]): Promise<unknown>
}
