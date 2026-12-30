import { DefaultScheduler, Rating, type DefaultSchedulerCard } from 'ts-fsrs'
import type { SrsCardRecord, SrsRevlog } from '../data/repository'

export const DEFAULT_DESIRED_RETENTION = 0.95

export type SrsRating = 'Again' | 'Hard' | 'Good' | 'Easy'

export type PreviewRating = {
  rating: SrsRating
  card: SrsCardRecord
  revlog: SrsRevlog
  interval: string
}

export type SrsReviewResult = { card: SrsCardRecord; revlog: SrsRevlog }

const ratings = [
  { name: 'Again', grade: Rating.Again },
  { name: 'Hard', grade: Rating.Hard },
  { name: 'Good', grade: Rating.Good },
  { name: 'Easy', grade: Rating.Easy },
] as const

function asIsoDate(value: Date): string {
  if (Number.isNaN(value.getTime()))
    throw new RangeError('Data inválida para agendamento FSRS.')
  return value.toISOString()
}

function serializeValue(value: unknown): string {
  const serialized = JSON.stringify(value)
  if (serialized === undefined)
    throw new TypeError('O estado FSRS não pôde ser serializado.')
  return serialized
}

export function serializeCard(card: DefaultSchedulerCard): string {
  return serializeValue(card)
}

export function deserializeCard(stateJson: string): DefaultSchedulerCard {
  let parsed: unknown
  try {
    parsed = JSON.parse(stateJson) as unknown
  } catch {
    throw new TypeError('O estado salvo do cartão FSRS contém JSON inválido.')
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new TypeError(
      'O estado salvo do cartão FSRS precisa ser um objeto JSON.',
    )
  }

  const value = parsed as Record<string, unknown>
  if (
    typeof value.cardId !== 'string' ||
    typeof value.dueAt !== 'string' ||
    Number.isNaN(Date.parse(value.dueAt)) ||
    (value.lastReviewAt !== null &&
      (typeof value.lastReviewAt !== 'string' ||
        Number.isNaN(Date.parse(value.lastReviewAt)))) ||
    typeof value.stability !== 'number' ||
    typeof value.stabilityFast !== 'number' ||
    typeof value.difficulty !== 'number' ||
    typeof value.reps !== 'number' ||
    typeof value.lapses !== 'number'
  ) {
    throw new TypeError(
      'O estado salvo do cartão FSRS não corresponde ao formato esperado.',
    )
  }

  return {
    ...value,
    dueAt: new Date(value.dueAt),
    lastReviewAt:
      value.lastReviewAt === null ? null : new Date(value.lastReviewAt),
  } as DefaultSchedulerCard
}

function toCardRecord(
  card: DefaultSchedulerCard,
  lessonId: string,
  updatedAt: Date,
): SrsCardRecord {
  return {
    cardId: String(card.cardId),
    lessonId,
    dueAt: asIsoDate(card.dueAt),
    scheduleStatus: 'active',
    reps: card.reps,
    lapses: card.lapses,
    stateJson: serializeCard(card),
    updatedAt: asIsoDate(updatedAt),
  }
}

export function formatInterval(from: Date, to: Date): string {
  const totalMinutes = Math.max(
    0,
    Math.round((to.getTime() - from.getTime()) / 60_000),
  )
  if (totalMinutes < 60) return `${Math.max(1, totalMinutes)} min`
  if (totalMinutes < 1_440) {
    const hours = totalMinutes / 60
    return `${Math.round(hours)} h`
  }
  const days = totalMinutes / 1_440
  const roundedDays = Math.round(days)
  return Math.abs(days - roundedDays) < 0.05
    ? `${roundedDays} ${roundedDays === 1 ? 'dia' : 'dias'}`
    : `${days.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} dias`
}

function toRevlog(
  cardId: string,
  rating: SrsRating,
  revlog: ReturnType<
    Awaited<ReturnType<typeof DefaultScheduler>>['review']
  >['revlog'],
  reviewedAt: Date,
): SrsRevlog {
  return {
    id: `${cardId}:${asIsoDate(reviewedAt)}:${rating}`,
    cardId,
    rating,
    scheduledDays: revlog.scheduledDays,
    elapsedDays: revlog.lastReviewAt
      ? Math.max(
          0,
          (reviewedAt.getTime() - revlog.lastReviewAt.getTime()) / 86_400_000,
        )
      : 0,
    reviewedAt: asIsoDate(reviewedAt),
    dueAt: asIsoDate(revlog.dueAt),
    stateJson: serializeValue(revlog),
  }
}

export async function createSrsScheduler(
  desiredRetention = DEFAULT_DESIRED_RETENTION,
) {
  if (
    !Number.isFinite(desiredRetention) ||
    desiredRetention <= 0 ||
    desiredRetention >= 1
  ) {
    throw new RangeError(
      'A retenção desejada precisa ser maior que 0 e menor que 1.',
    )
  }
  const scheduler = await DefaultScheduler({
    version: 'FSRS-7',
    desiredRetention,
    learningSteps: [],
    relearningSteps: [],
  })

  return {
    desiredRetention,
    createCard(cardId: string, lessonId: string, now: Date): SrsCardRecord {
      const card = scheduler.newCard({ now: new Date(asIsoDate(now)) })
      const identifiedCard = { ...card, cardId }
      return toCardRecord(identifiedCard, lessonId, now)
    },
    previewRatings(card: SrsCardRecord, now: Date): PreviewRating[] {
      const fsrsCard = deserializeCard(card.stateJson)
      return [
        ...scheduler.preview({ card: fsrsCard, now: new Date(asIsoDate(now)) }),
      ].map((preview) => {
        const rating = ratings.find(
          (item) => item.grade === preview.grade,
        )?.name
        if (!rating)
          throw new Error('O FSRS retornou uma avaliação desconhecida.')
        const previewCard = toCardRecord(preview.card, card.lessonId, now)
        return {
          rating,
          card: previewCard,
          revlog: toRevlog(card.cardId, rating, preview.revlog, now),
          interval: formatInterval(now, preview.card.dueAt),
        }
      })
    },
    reviewCard(
      card: SrsCardRecord,
      rating: SrsRating,
      now: Date,
    ): SrsReviewResult {
      const definition = ratings.find((item) => item.name === rating)
      if (!definition)
        throw new RangeError(`Avaliação FSRS desconhecida: ${rating}.`)
      const result = scheduler.review({
        card: deserializeCard(card.stateJson),
        grade: definition.grade,
        now: new Date(asIsoDate(now)),
      })
      return {
        card: toCardRecord(result.card, card.lessonId, now),
        revlog: toRevlog(card.cardId, rating, result.revlog, now),
      }
    },
  }
}

export function getDueCards(
  cards: SrsCardRecord[],
  now: Date,
): SrsCardRecord[] {
  const timestamp = now.getTime()
  if (Number.isNaN(timestamp))
    throw new RangeError('Data inválida para buscar revisões vencidas.')
  return cards
    .filter(
      (card) =>
        card.scheduleStatus === 'active' && Date.parse(card.dueAt) <= timestamp,
    )
    .sort(
      (left, right) =>
        left.dueAt.localeCompare(right.dueAt) ||
        left.cardId.localeCompare(right.cardId),
    )
}
