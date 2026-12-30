import { useCallback, useEffect, useMemo, useState } from 'react'
import { useAppState } from '../context/AppStateContext'
import type { SrsCardRecord } from '../data/repository'
import {
  createSrsScheduler,
  DEFAULT_DESIRED_RETENTION,
  type SrsRating,
} from '../learning/srs'

const ratingLabels: Record<SrsRating, string> = {
  Again: 'Errei',
  Hard: 'Difícil',
  Good: 'Bom',
  Easy: 'Fácil',
}
const ratingOrder: SrsRating[] = ['Again', 'Hard', 'Good', 'Easy']
const ignoredTargets = new Set(['INPUT', 'TEXTAREA', 'SELECT'])

function isIgnoredTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  return (
    ignoredTargets.has(target.tagName) ||
    target.isContentEditable ||
    Boolean(target.closest('[contenteditable="true"]'))
  )
}

export function ReviewPage() {
  const { modules, repository, refresh } = useAppState()
  const [cards, setCards] = useState<SrsCardRecord[]>([])
  const [initialCount, setInitialCount] = useState(0)
  const [completedCount, setCompletedCount] = useState(0)
  const [revealed, setRevealed] = useState(false)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const flashcards = useMemo(
    () =>
      new Map(
        modules.flatMap((module) =>
          module.lessons.flatMap((lesson) =>
            lesson.flashcards.map((card) => [card.id, card] as const),
          ),
        ),
      ),
    [modules],
  )
  const current = cards[0]
  const flashcard = current ? flashcards.get(current.cardId) : undefined

  useEffect(() => {
    let mounted = true
    queueMicrotask(() => {
      void repository
        .getDueSrsCards(new Date())
        .then((due) => {
          if (!mounted) return
          setCards(due)
          setInitialCount(due.length)
        })
        .catch((cause: unknown) => {
          if (mounted)
            setError(
              cause instanceof Error
                ? cause.message
                : 'Não foi possível carregar as revisões.',
            )
        })
        .finally(() => {
          if (mounted) setLoading(false)
        })
    })
    return () => {
      mounted = false
    }
  }, [repository])

  const rate = useCallback(
    async (rating: SrsRating) => {
      if (!current || !revealed || busy) return
      setBusy(true)
      setError(null)
      try {
        const retention = await repository.getSetting('srs_desired_retention')
        const scheduler = await createSrsScheduler(
          retention ?? DEFAULT_DESIRED_RETENTION,
        )
        const result = scheduler.reviewCard(current, rating, new Date())
        await repository.upsertSrsCard(result.card)
        await repository.appendSrsRevlog(result.revlog)
        setCards((previous) => previous.slice(1))
        setCompletedCount((count) => count + 1)
        setRevealed(false)
        await refresh()
      } catch (cause) {
        setError(
          cause instanceof Error
            ? cause.message
            : 'Não foi possível salvar esta revisão.',
        )
      } finally {
        setBusy(false)
      }
    },
    [busy, current, refresh, repository, revealed],
  )

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        isIgnoredTarget(event.target)
      )
        return
      if (event.code === 'Space') {
        event.preventDefault()
        if (current && !busy) setRevealed((value) => !value)
        return
      }
      const rating = ratingOrder[Number(event.key) - 1]
      if (rating) {
        event.preventDefault()
        void rate(rating)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [busy, current, rate])

  if (loading)
    return (
      <section className="page-content" role="status">
        Carregando revisões…
      </section>
    )
  if (!current)
    return (
      <section className="page-content review-empty">
        {error && <p role="alert">{error}</p>}
        <p className="eyebrow">Revisão FSRS-7</p>
        <h1>Tudo em dia!</h1>
        <p className="page-lede">
          Não há flashcards vencidos agora. Seus cartões novos entram nesta fila
          assim que você terminar a primeira rodada de exercícios de uma lição.
        </p>
        {completedCount > 0 && (
          <p>
            Sessão concluída: {completedCount} de {initialCount} cartões.
          </p>
        )}
      </section>
    )

  const schedulerPromise = repository.getSetting('srs_desired_retention')
  return (
    <ReviewCardView
      key={current.cardId}
      card={current}
      flashcard={flashcard}
      position={completedCount + 1}
      total={initialCount}
      revealed={revealed}
      busy={busy}
      error={error}
      schedulerPromise={schedulerPromise}
      onReveal={() => setRevealed(true)}
      onRate={rate}
    />
  )
}

function ReviewCardView({
  card,
  flashcard,
  position,
  total,
  revealed,
  busy,
  error,
  schedulerPromise,
  onReveal,
  onRate,
}: {
  card: SrsCardRecord
  flashcard: { front: string; back: string } | undefined
  position: number
  total: number
  revealed: boolean
  busy: boolean
  error: string | null
  schedulerPromise: Promise<number | undefined>
  onReveal: () => void
  onRate: (rating: SrsRating) => Promise<void>
}) {
  const [intervals, setIntervals] = useState<Record<SrsRating, string> | null>(
    null,
  )
  useEffect(() => {
    let mounted = true
    queueMicrotask(() => {
      void schedulerPromise
        .then(async (retention) => {
          const scheduler = await createSrsScheduler(
            retention ?? DEFAULT_DESIRED_RETENTION,
          )
          return scheduler.previewRatings(card, new Date())
        })
        .then((previews) => {
          if (mounted)
            setIntervals(
              Object.fromEntries(
                previews.map((item) => [item.rating, item.interval]),
              ) as Record<SrsRating, string>,
            )
        })
        .catch(() => {
          if (mounted)
            setIntervals({ Again: '—', Hard: '—', Good: '—', Easy: '—' })
        })
    })
    return () => {
      mounted = false
    }
  }, [card, schedulerPromise])

  return (
    <section className="page-content review-page">
      <p className="eyebrow">Revisão FSRS-7</p>
      <h1>
        Cartão {position} de {total}
      </h1>
      <article className="review-card">
        <h2>{flashcard?.front ?? card.cardId}</h2>
        {revealed ? (
          <p className="review-answer">
            {flashcard?.back ?? 'O conteúdo deste cartão não está disponível.'}
          </p>
        ) : (
          <p className="review-prompt">
            Tente lembrar antes de mostrar a resposta.
          </p>
        )}
        {!revealed && (
          <button className="primary-button" type="button" onClick={onReveal}>
            Mostrar resposta <span className="shortcut-hint">Espaço</span>
          </button>
        )}
      </article>
      {revealed && (
        <div className="review-ratings" aria-label="Avalie sua lembrança">
          {ratingOrder.map((rating, index) => (
            <button
              type="button"
              key={rating}
              disabled={busy || !intervals}
              onClick={() => void onRate(rating)}
            >
              <strong>{ratingLabels[rating]}</strong>
              <span>{intervals?.[rating] ?? 'Calculando…'}</span>
              <kbd>{index + 1}</kbd>
            </button>
          ))}
        </div>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  )
}
