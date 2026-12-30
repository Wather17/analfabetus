import { useEffect, useMemo, useState } from 'react'
import type { Exercise } from '../content/schema'
import { createLlmSecretStore } from '../data'
import type {
  ExerciseAttempt,
  LessonProgress,
  MistakeNotebookItem,
} from '../data/repository'
import {
  evaluateExercise,
  createRewriteFeedbackProvider,
} from '../learning/evaluator'
import type { ExerciseAnswer } from '../learning/evaluator'
import { recordExerciseOutcomeForNotebook } from '../learning/mistakeNotebook'
import { evaluateLessonCompletion } from '../learning/trackEngine'
import { createSrsScheduler, DEFAULT_DESIRED_RETENTION } from '../learning/srs'
import { useAppState } from '../context/AppStateContext'
import { ExerciseCard } from '../components/ExerciseCard'

type Tab = 'study' | 'practice'

export function LessonPage({ lessonId }: { lessonId: string }) {
  const { modules, repository, setActiveView, refresh } = useAppState()
  const lesson = useMemo(
    () =>
      modules
        .flatMap((module) => module.lessons)
        .find((item) => item.id === lessonId),
    [modules, lessonId],
  )
  const [tab, setTab] = useState<Tab>('study')
  const [attempts, setAttempts] = useState<ExerciseAttempt[]>([])
  const [mistakes, setMistakes] = useState<MistakeNotebookItem[]>([])
  const [progress, setProgress] = useState<LessonProgress | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let mounted = true
    queueMicrotask(() => {
      void Promise.all([
        repository.getAttemptsForLesson(lessonId),
        repository.getMistakes({ lessonId }),
        repository.getLessonProgress(lessonId),
      ])
        .then(([storedAttempts, storedMistakes, storedProgress]) => {
          if (!mounted) return
          setAttempts(storedAttempts)
          setMistakes(storedMistakes)
          setProgress(storedProgress)
        })
        .catch((cause: unknown) => {
          if (mounted)
            setError(
              cause instanceof Error
                ? cause.message
                : 'Não foi possível carregar a lição.',
            )
        })
        .finally(() => {
          if (mounted) setLoading(false)
        })
    })
    return () => {
      mounted = false
    }
  }, [lessonId, repository])

  if (!lesson)
    return (
      <section className="page-content" role="alert">
        <h1>Lição não encontrada</h1>
        <button type="button" onClick={() => setActiveView('track')}>
          Voltar à trilha
        </button>
      </section>
    )
  if (loading)
    return (
      <section className="page-content" role="status">
        Carregando lição…
      </section>
    )

  const evaluate = async (exercise: Exercise, answer: ExerciseAnswer) => {
    let rewriteProvider
    const enabled = await repository.getSetting('llm_enabled')
    if (exercise.type === 'rewrite' && enabled) {
      const [baseUrl, model, apiKey] = await Promise.all([
        repository.getSetting('llm_base_url'),
        repository.getSetting('llm_model'),
        createLlmSecretStore().get(),
      ])
      if (baseUrl && model && apiKey) {
        try {
          rewriteProvider = createRewriteFeedbackProvider({
            baseUrl,
            model,
            apiKey,
          })
        } catch {
          /* offline evaluation remains available */
        }
      }
    }
    return evaluateExercise(exercise, answer, {
      llmEnabled: Boolean(enabled && rewriteProvider),
      rewriteProvider,
    })
  }

  const record = async (
    exercise: Exercise,
    answer: ExerciseAnswer,
    correct: boolean,
    source: string,
  ) => {
    const now = new Date()
    const wasFullyAttempted =
      new Set(
        attempts
          .filter((item) => item.lessonId === lesson.id)
          .map((item) => item.exerciseId),
      ).size >= lesson.exercises.length
    await repository.recordExerciseAttempt({
      id: crypto.randomUUID(),
      exerciseId: exercise.id,
      lessonId: lesson.id,
      isCorrect: correct,
      answer,
      feedbackSource: source,
      createdAt: now.toISOString(),
    })
    await recordExerciseOutcomeForNotebook(repository, {
      exerciseId: exercise.id,
      lessonId: lesson.id,
      isCorrect: correct,
      now,
    })
    const [allAttempts, allMistakes] = await Promise.all([
      repository.getAttemptsForLesson(lesson.id),
      repository.getMistakes(),
    ])
    const completion = evaluateLessonCompletion(
      lesson,
      allAttempts,
      allMistakes,
    )
    const attemptedIds = new Set(
      allAttempts
        .filter((item) => item.lessonId === lesson.id)
        .map((item) => item.exerciseId),
    )
    if (attemptedIds.size === lesson.exercises.length && !wasFullyAttempted) {
      const retention = await repository.getSetting('srs_desired_retention')
      const scheduler = await createSrsScheduler(
        retention ?? DEFAULT_DESIRED_RETENTION,
      )
      for (const card of lesson.flashcards)
        await repository.upsertSrsCard(
          scheduler.createCard(card.id, lesson.id, now),
        )
    }
    const latest = new Map<string, ExerciseAttempt>()
    for (const item of allAttempts.filter(
      (attempt) => attempt.lessonId === lesson.id,
    )) {
      const previous = latest.get(item.exerciseId)
      if (
        !previous ||
        item.createdAt > previous.createdAt ||
        (item.createdAt === previous.createdAt && item.id > previous.id)
      )
        latest.set(item.exerciseId, item)
    }
    const nextProgress: LessonProgress = {
      lessonId: lesson.id,
      status: completion.completed ? 'completed' : 'in_progress',
      attemptsCount: allAttempts.filter((item) => item.lessonId === lesson.id)
        .length,
      correctCount: [...latest.values()].filter((item) => item.isCorrect)
        .length,
      completedAt: completion.completed
        ? (progress?.completedAt ?? now.toISOString())
        : null,
      updatedAt: now.toISOString(),
    }
    await repository.saveLessonProgress(nextProgress)
    setAttempts(allAttempts)
    setMistakes(allMistakes.filter((item) => item.lessonId === lesson.id))
    setProgress(nextProgress)
    await refresh()
  }

  const completion = evaluateLessonCompletion(lesson, attempts, mistakes)
  const attemptedIds = new Set(
    attempts
      .filter((item) => item.lessonId === lesson.id)
      .map((item) => item.exerciseId),
  )

  return (
    <section className="page-content lesson-page">
      <button
        className="back-link"
        type="button"
        onClick={() => setActiveView('track')}
      >
        ← Voltar à trilha
      </button>
      <header className="page-header">
        <div>
          <p className="eyebrow">Micro-lição</p>
          <h1>{lesson.title}</h1>
          <p className="page-lede">
            Aprenda a ideia, pratique e veja o que consolidou.
          </p>
        </div>
      </header>
      {error && <p role="alert">{error}</p>}
      <div role="tablist" aria-label="Etapas da lição" className="lesson-tabs">
        <button
          role="tab"
          id="tab-study"
          aria-selected={tab === 'study'}
          aria-controls="panel-study"
          onClick={() => setTab('study')}
          type="button"
        >
          Estudar
        </button>
        <button
          role="tab"
          id="tab-practice"
          aria-selected={tab === 'practice'}
          aria-controls="panel-practice"
          onClick={() => setTab('practice')}
          type="button"
        >
          Praticar
        </button>
      </div>
      <section
        role="tabpanel"
        id="panel-study"
        aria-labelledby="tab-study"
        hidden={tab !== 'study'}
        className="lesson-study"
      >
        {lesson.blocks.map((block, index) => (
          <article
            className={`lesson-block lesson-block-${block.type}`}
            key={`${block.type}-${index}`}
          >
            {block.type === 'objective' && (
              <>
                <h2>Objetivo</h2>
                <p>{block.text}</p>
              </>
            )}
            {block.type === 'theory' && (
              <>
                <h2>Entenda</h2>
                <p>{block.text}</p>
              </>
            )}
            {block.type === 'example' && (
              <>
                <h2>Exemplo</h2>
                <p className="example-wrong">
                  <strong>Evite:</strong> {block.wrong}
                </p>
                <p className="example-correct">
                  <strong>Prefira:</strong> {block.correct}
                </p>
                <p>{block.explanation}</p>
              </>
            )}
            {block.type === 'pitfall' && (
              <>
                <h2>Ponto de atenção</h2>
                <p>{block.text}</p>
              </>
            )}
            {block.type === 'summary' && (
              <>
                <h2>Em resumo</h2>
                <p>{block.text}</p>
              </>
            )}
          </article>
        ))}
        <button
          className="primary-button"
          type="button"
          onClick={() => setTab('practice')}
        >
          Começar prática
        </button>
      </section>
      <section
        role="tabpanel"
        id="panel-practice"
        aria-labelledby="tab-practice"
        hidden={tab !== 'practice'}
        className="lesson-practice"
      >
        {lesson.exercises.map((exercise) => (
          <ExerciseCard
            key={exercise.id}
            exercise={exercise}
            evaluate={(answer) => evaluate(exercise, answer)}
            onRecord={(answer, correct, source) =>
              record(exercise, answer, correct, source)
            }
          />
        ))}
        {attemptedIds.size === lesson.exercises.length && (
          <section
            className={`lesson-result ${completion.completed ? 'is-complete' : 'is-blocked'}`}
            aria-live="polite"
          >
            <h2>
              {completion.completed
                ? 'Lição concluída'
                : 'Lição ainda bloqueada'}
            </h2>
            <p>
              {Math.round(completion.correctRate * 100)}% de acerto nas
              tentativas mais recentes.
            </p>
            {completion.pendingMistakeCount > 0 && (
              <p>
                Revise {completion.pendingMistakeCount}{' '}
                {completion.pendingMistakeCount === 1
                  ? 'erro pendente'
                  : 'erros pendentes'}{' '}
                antes de concluir.
              </p>
            )}
            {!completion.completed && (
              <button type="button" onClick={() => setActiveView('mistakes')}>
                Abrir caderno de erros
              </button>
            )}
            <button type="button" onClick={() => setActiveView('track')}>
              Voltar à trilha
            </button>
          </section>
        )}
      </section>
    </section>
  )
}
