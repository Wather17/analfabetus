import { getNextRecommendedLesson } from '../learning/trackEngine'
import type { TrackItemStatus } from '../learning/trackEngine'
import { useAppState } from '../context/AppStateContext'

const statusLabels: Record<TrackItemStatus, string> = {
  locked: 'Bloqueada',
  available: 'Disponível',
  in_progress: 'Em andamento',
  completed: 'Concluída',
}

function percent(value: number): string {
  return `${Math.round(value * 100)}%`
}

export function TrackPage() {
  const { modules, track, openLesson, loading } = useAppState()
  const recommendation = getNextRecommendedLesson(track)

  if (loading)
    return (
      <section className="page-content" role="status">
        Carregando sua trilha…
      </section>
    )
  if (modules.length === 0) {
    return (
      <section className="page-content empty-track">
        <p className="eyebrow">Sua jornada começa com clareza</p>
        <h1>Nenhuma trilha publicada ainda</h1>
        <p>
          Adicione um módulo em <code>content/modules/</code>, marque-o como{' '}
          <code>published</code> e valide o conteúdo antes de estudar.
        </p>
        <pre>
          <code>npm run content:validate</code>
        </pre>
      </section>
    )
  }

  return (
    <section className="page-content">
      <header className="page-header">
        <div>
          <p className="eyebrow">Trilha de aprendizado</p>
          <h1>Avance com confiança</h1>
          <p className="page-lede">
            Estude cada ideia, pratique e consolide o que aprendeu.
          </p>
        </div>
        <button
          className="primary-button"
          disabled={!recommendation}
          onClick={() => recommendation && openLesson(recommendation.id)}
          type="button"
        >
          Continuar estudo
        </button>
      </header>

      <div className="progress-overview" aria-label="Resumo de progresso">
        <div>
          <span className="metric-value">{percent(track.completionRate)}</span>
          <span className="metric-label">da trilha concluída</span>
        </div>
        <div>
          <span className="metric-value">
            {track.completedLessonCount} / {track.totalLessonCount}
          </span>
          <span className="metric-label">lições concluídas</span>
        </div>
      </div>

      <div className="module-list">
        {track.modules.map((module, index) => (
          <section
            className={`module-card status-${module.status}`}
            key={module.id}
          >
            <div className="module-heading">
              <div>
                <p className="module-kicker">
                  Módulo {String(index + 1).padStart(2, '0')}
                </p>
                <h2>{module.title}</h2>
              </div>
              <span className={`status-label status-${module.status}`}>
                {statusLabels[module.status]}
              </span>
            </div>
            {module.blockedReason && (
              <p className="blocked-reason">{module.blockedReason}</p>
            )}
            <div
              className="module-progress"
              aria-label={`${percent(module.completionRate)} do módulo concluído`}
            >
              <span style={{ width: percent(module.completionRate) }} />
            </div>
            <ul className="lesson-list">
              {module.lessons.map((lesson) => (
                <li key={lesson.id}>
                  <button
                    className={`lesson-row status-${lesson.status}`}
                    disabled={lesson.status === 'locked'}
                    onClick={() => openLesson(lesson.id)}
                    type="button"
                    aria-describedby={
                      lesson.blockedReason ? `reason-${lesson.id}` : undefined
                    }
                  >
                    <span className="lesson-indicator" aria-hidden="true" />
                    <span className="lesson-title">{lesson.title}</span>
                    <span className={`status-label status-${lesson.status}`}>
                      {statusLabels[lesson.status]}
                    </span>
                  </button>
                  {lesson.status === 'locked' && lesson.blockedReason && (
                    <p
                      className="lesson-blocked-reason"
                      id={`reason-${lesson.id}`}
                    >
                      {lesson.blockedReason}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </section>
  )
}
