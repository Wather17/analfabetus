import { useState } from 'react'
import type { Exercise } from '../content/schema'
import type {
  ExerciseAnswer,
  ExerciseEvaluation,
  RewriteExerciseFeedback,
} from '../learning/evaluator'

type Evaluation = ExerciseEvaluation | RewriteExerciseFeedback

export function ExerciseCard({
  exercise,
  evaluate,
  onRecord,
}: {
  exercise: Exercise
  evaluate: (answer: ExerciseAnswer) => Promise<Evaluation>
  onRecord: (
    answer: ExerciseAnswer,
    correct: boolean,
    source: string,
  ) => Promise<void>
}) {
  const [selectedOptionId, setSelectedOptionId] = useState('')
  const [answerText, setAnswerText] = useState('')
  const [result, setResult] = useState<Evaluation | null>(null)
  const [checked, setChecked] = useState<boolean[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async () => {
    const answer: ExerciseAnswer =
      exercise.type === 'multiple_choice' ? selectedOptionId : answerText
    if (!answer || (typeof answer === 'string' && !answer.trim())) return
    setBusy(true)
    setError(null)
    try {
      const evaluation = await evaluate(answer)
      setResult(evaluation)
      if (evaluation.isCorrect !== null)
        await onRecord(answer, evaluation.isCorrect, evaluation.source)
      else setChecked((evaluation.rubric ?? []).map(() => false))
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Não foi possível avaliar a resposta.',
      )
    } finally {
      setBusy(false)
    }
  }

  const confirmSelfReview = async () => {
    if (!result || result.isCorrect !== null) return
    const answer = answerText
    setBusy(true)
    try {
      await onRecord(
        answer,
        checked.length > 0 && checked.every(Boolean),
        result.source,
      )
      setResult({
        ...result,
        isCorrect: checked.length > 0 && checked.every(Boolean),
      })
    } finally {
      setBusy(false)
    }
  }

  return (
    <article
      className="exercise-card"
      aria-labelledby={`prompt-${exercise.id}`}
    >
      <p className="eyebrow">Prática</p>
      <h3 id={`prompt-${exercise.id}`}>{exercise.prompt}</h3>
      {exercise.type === 'multiple_choice' ? (
        <fieldset
          className="exercise-options"
          disabled={busy || result !== null}
        >
          <legend>Escolha uma resposta</legend>
          {exercise.options.map((option) => (
            <label key={option.id}>
              <input
                type="radio"
                name={`answer-${exercise.id}`}
                value={option.id}
                checked={selectedOptionId === option.id}
                onChange={() => setSelectedOptionId(option.id)}
              />
              {option.text}
            </label>
          ))}
        </fieldset>
      ) : (
        <label className="answer-field">
          Sua resposta
          {exercise.type === 'rewrite' ? (
            <textarea
              value={answerText}
              rows={4}
              disabled={busy || result !== null}
              onChange={(event) => setAnswerText(event.target.value)}
            />
          ) : (
            <input
              value={answerText}
              disabled={busy || result !== null}
              onChange={(event) => setAnswerText(event.target.value)}
            />
          )}
        </label>
      )}
      {exercise.type === 'fill_blank' && exercise.hint && (
        <p className="exercise-hint">
          Dica: {exercise.hint}
          {exercise.accentSensitive ? ' (atenção aos acentos)' : ''}
        </p>
      )}
      {!result && (
        <button
          type="button"
          className="primary-button"
          disabled={
            busy ||
            (exercise.type === 'multiple_choice'
              ? !selectedOptionId
              : !answerText.trim())
          }
          onClick={() => void submit()}
        >
          {busy ? 'Avaliando…' : 'Confirmar resposta'}
        </button>
      )}
      {error && <p role="alert">{error}</p>}
      {result && (
        <section
          className={`exercise-feedback ${result.isCorrect === false ? 'is-incorrect' : 'is-correct'}`}
          aria-live="polite"
        >
          <h4>
            {result.isCorrect === null
              ? 'Compare com o modelo'
              : result.isCorrect
                ? 'Resposta correta'
                : 'Vamos revisar'}
          </h4>
          <p>{result.feedback}</p>
          <p>{result.explanation}</p>
          {'warning' in result && result.warning && <p>{result.warning}</p>}
          {result.isCorrect === null && (
            <>
              <p>
                <strong>Resposta modelo:</strong> {result.modelAnswer}
              </p>
              <fieldset>
                <legend>Autoavaliação</legend>
                {(result.rubric ?? []).map((criterion, index) => (
                  <label key={`${index}-${criterion}`}>
                    <input
                      type="checkbox"
                      checked={checked[index] ?? false}
                      onChange={(event) =>
                        setChecked((previous) =>
                          previous.map((item, itemIndex) =>
                            itemIndex === index ? event.target.checked : item,
                          ),
                        )
                      }
                    />
                    {criterion}
                  </label>
                ))}
              </fieldset>
              <button
                type="button"
                disabled={busy || checked.length === 0}
                onClick={() => void confirmSelfReview()}
              >
                Confirmar autoavaliação
              </button>
            </>
          )}
          {result.isCorrect !== null && (
            <p className="feedback-source">
              Correção:{' '}
              {result.source === 'llm'
                ? 'assistida'
                : result.source === 'offline_fallback'
                  ? 'offline (provedor indisponível)'
                  : 'offline'}
            </p>
          )}
          {result.isCorrect === false && (
            <button
              type="button"
              onClick={() => {
                setResult(null)
                setChecked([])
              }}
            >
              Tentar novamente
            </button>
          )}
        </section>
      )}
    </article>
  )
}
