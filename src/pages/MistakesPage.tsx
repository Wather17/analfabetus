import { useCallback, useEffect, useMemo, useState } from 'react'
import { ExerciseCard } from '../components/ExerciseCard'
import { useAppState } from '../context/AppStateContext'
import type { Exercise } from '../content/schema'
import type { MistakeNotebookItem } from '../data/repository'
import { evaluateExercise } from '../learning/evaluator'
import type { ExerciseAnswer } from '../learning/evaluator'
import { recordExerciseOutcomeForNotebook } from '../learning/mistakeNotebook'

type MistakeTab = 'pending' | 'resolved'

export function MistakesPage() {
  const { modules, repository, refresh } = useAppState()
  const [items, setItems] = useState<MistakeNotebookItem[]>([])
  const [tab, setTab] = useState<MistakeTab>('pending')
  const [moduleId, setModuleId] = useState('all')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const lessons = useMemo(
    () =>
      modules.flatMap((module) =>
        module.lessons.map((lesson) => ({ module, lesson })),
      ),
    [modules],
  )
  const lessonById = useMemo(
    () =>
      new Map(
        lessons.map(({ module, lesson }) => [lesson.id, { module, lesson }]),
      ),
    [lessons],
  )
  const exerciseById = useMemo(
    () =>
      new Map(
        lessons.flatMap(({ lesson }) =>
          lesson.exercises.map((exercise) => [exercise.id, exercise] as const),
        ),
      ),
    [lessons],
  )
  const modulesWithMistakes = useMemo(
    () =>
      modules.filter((module) =>
        items.some((item) =>
          module.lessons.some((lesson) => lesson.id === item.lessonId),
        ),
      ),
    [items, modules],
  )

  const load = useCallback(
    async (showLoading = true) => {
      if (showLoading) setLoading(true)
      setError(null)
      try {
        setItems(await repository.getMistakes())
      } catch (cause) {
        setError(
          cause instanceof Error
            ? cause.message
            : 'Não foi possível carregar o caderno de erros.',
        )
      } finally {
        if (showLoading) setLoading(false)
      }
    },
    [repository],
  )
  useEffect(() => {
    queueMicrotask(() => {
      void load()
    })
  }, [load])

  const visible = items.filter(
    (item) =>
      item.status === tab &&
      (moduleId === 'all' ||
        lessonById.get(item.lessonId)?.module.id === moduleId),
  )
  const evaluate = (exercise: Exercise, answer: ExerciseAnswer) =>
    evaluateExercise(exercise, answer)
  const record = async (
    exercise: Exercise,
    answer: ExerciseAnswer,
    correct: boolean,
    source: string,
  ) => {
    const now = new Date()
    try {
      await repository.recordExerciseAttempt({
        id: crypto.randomUUID(),
        exerciseId: exercise.id,
        lessonId: exercise.lessonId,
        isCorrect: correct,
        answer,
        feedbackSource: source,
        createdAt: now.toISOString(),
      })
      await recordExerciseOutcomeForNotebook(repository, {
        exerciseId: exercise.id,
        lessonId: exercise.lessonId,
        isCorrect: correct,
        now,
      })
      await load(false)
      await refresh()
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Não foi possível salvar a tentativa.',
      )
      throw cause
    }
  }

  if (loading)
    return (
      <section className="page-content" role="status">
        Carregando caderno de erros…
      </section>
    )
  return (
    <section className="page-content mistakes-page">
      <p className="eyebrow">Retome com calma</p>
      <h1>Caderno de Erros</h1>
      <p className="page-lede">
        Cada erro guarda uma oportunidade de praticar de novo.
      </p>
      <div
        role="tablist"
        aria-label="Estado dos erros"
        className="mistake-tabs"
      >
        <button
          role="tab"
          type="button"
          aria-selected={tab === 'pending'}
          onClick={() => setTab('pending')}
        >
          Pendentes ({items.filter((item) => item.status === 'pending').length})
        </button>
        <button
          role="tab"
          type="button"
          aria-selected={tab === 'resolved'}
          onClick={() => setTab('resolved')}
        >
          Resolvidos (
          {items.filter((item) => item.status === 'resolved').length})
        </button>
      </div>
      <label className="module-filter">
        Filtrar por módulo
        <select
          value={moduleId}
          onChange={(event) => setModuleId(event.target.value)}
        >
          <option value="all">Todos os módulos</option>
          {modulesWithMistakes.map((module) => (
            <option key={module.id} value={module.id}>
              {module.title}
            </option>
          ))}
        </select>
      </label>
      {error && <p role="alert">{error}</p>}
      {visible.length === 0 ? (
        <div className="mistake-empty">
          <h2>
            {tab === 'pending'
              ? 'Nenhum erro pendente'
              : 'Nenhum erro resolvido ainda'}
          </h2>
          <p>
            {tab === 'pending'
              ? 'Seu caderno está em dia.'
              : 'Os erros resolvidos aparecerão aqui.'}
          </p>
        </div>
      ) : (
        <div className="mistake-list">
          {visible.map((item) => {
            const location = lessonById.get(item.lessonId)
            const exercise = exerciseById.get(item.exerciseId)
            return (
              <article className="mistake-item" key={item.exerciseId}>
                <p className="mistake-context">
                  {location?.module.title ?? 'Módulo'} ·{' '}
                  {location?.lesson.title ?? 'Lição'} · {item.errorCount}{' '}
                  {item.errorCount === 1 ? 'erro' : 'erros'}
                </p>
                {item.status === 'resolved' && (
                  <p className="resolved-at">
                    Resolvido em{' '}
                    {item.resolvedAt
                      ? new Date(item.resolvedAt).toLocaleString('pt-BR')
                      : '—'}
                  </p>
                )}
                {tab === 'pending' && exercise ? (
                  <ExerciseCard
                    exercise={exercise}
                    evaluate={(answer) => evaluate(exercise, answer)}
                    onRecord={(answer, correct, source) =>
                      record(exercise, answer, correct, source)
                    }
                  />
                ) : (
                  <h2>{exercise?.prompt ?? `Exercício ${item.exerciseId}`}</h2>
                )}
              </article>
            )
          })}
        </div>
      )}
    </section>
  )
}
