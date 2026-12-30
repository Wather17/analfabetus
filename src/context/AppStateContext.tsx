import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react'
import type { ReactNode } from 'react'
import { loadPublishedModules } from '../content/loader'
import type { LearningModule } from '../content/schema'
import { createRepository } from '../data'
import type { LearningRepository } from '../data/repository'
import { computeTrackState } from '../learning/trackEngine'
import type { TrackState } from '../learning/trackEngine'

export type AppView = 'track' | 'lesson' | 'review' | 'mistakes' | 'settings'

export type AppStateValue = {
  repository: LearningRepository
  modules: LearningModule[]
  track: TrackState
  dueCardCount: number
  pendingMistakeCount: number
  loading: boolean
  error: string | null
  activeView: AppView
  selectedLessonId: string | null
  setActiveView: (view: AppView) => void
  openLesson: (lessonId: string) => void
  refresh: () => Promise<void>
}

const AppStateContext = createContext<AppStateValue | null>(null)
const defaultPublishedModules = loadPublishedModules()
const defaultNow = () => new Date()

export function AppStateProvider({
  children,
  repository: providedRepository,
  modules: providedModules,
  now = defaultNow,
}: {
  children: ReactNode
  repository?: LearningRepository
  modules?: LearningModule[]
  now?: () => Date
}) {
  const modules = providedModules ?? defaultPublishedModules
  const [repository, setRepository] = useState<LearningRepository | null>(
    providedRepository ?? null,
  )
  const [track, setTrack] = useState<TrackState>(() =>
    computeTrackState({ modules, attempts: [], mistakes: [] }),
  )
  const [dueCardCount, setDueCardCount] = useState(0)
  const [pendingMistakeCount, setPendingMistakeCount] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [activeView, setActiveView] = useState<AppView>('track')
  const [selectedLessonId, setSelectedLessonId] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    let currentRepository = repository
    if (!currentRepository) {
      currentRepository = providedRepository ?? (await createRepository())
      setRepository(currentRepository)
    }

    const currentTime = now()
    const lessonIds = modules.flatMap((module) =>
      module.lessons.map((lesson) => lesson.id),
    )
    const [dueCards, mistakes, attemptsByLesson] = await Promise.all([
      currentRepository.getDueSrsCards(currentTime),
      currentRepository.getMistakes(),
      Promise.all(
        lessonIds.map((lessonId) =>
          currentRepository!.getAttemptsForLesson(lessonId),
        ),
      ),
    ])
    const attempts = attemptsByLesson.flat()
    setDueCardCount(dueCards.length)
    setPendingMistakeCount(
      mistakes.filter((mistake) => mistake.status === 'pending').length,
    )
    setTrack(computeTrackState({ modules, attempts, mistakes }))
    setError(null)
  }, [modules, now, providedRepository, repository])

  useEffect(() => {
    let mounted = true
    queueMicrotask(() => {
      void refresh()
        .catch((cause: unknown) => {
          if (mounted)
            setError(
              cause instanceof Error
                ? cause.message
                : 'Não foi possível carregar seus dados.',
            )
        })
        .finally(() => {
          if (mounted) setLoading(false)
        })
    })
    return () => {
      mounted = false
    }
  }, [refresh])

  const openLesson = useCallback((lessonId: string) => {
    setSelectedLessonId(lessonId)
    setActiveView('lesson')
  }, [])

  const value = useMemo<AppStateValue | null>(() => {
    if (!repository) return null
    return {
      repository,
      modules,
      track,
      dueCardCount,
      pendingMistakeCount,
      loading,
      error,
      activeView,
      selectedLessonId,
      setActiveView,
      openLesson,
      refresh,
    }
  }, [
    repository,
    modules,
    track,
    dueCardCount,
    pendingMistakeCount,
    loading,
    error,
    activeView,
    selectedLessonId,
    openLesson,
    refresh,
  ])

  if (!value) {
    return (
      <div className="app-loading" role="status">
        Preparando seu espaço de estudo…
      </div>
    )
  }
  return (
    <AppStateContext.Provider value={value}>
      {children}
    </AppStateContext.Provider>
  )
}

export function useAppState(): AppStateValue {
  const value = useContext(AppStateContext)
  if (!value)
    throw new Error('useAppState precisa ser usado dentro de AppStateProvider.')
  return value
}
