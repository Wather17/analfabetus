import type { ReactNode } from 'react'
import { useAppState } from '../context/AppStateContext'

const navigation = [
  { id: 'track', label: 'Trilha' },
  { id: 'review', label: 'Revisão SRS' },
  { id: 'mistakes', label: 'Caderno de Erros' },
  { id: 'settings', label: 'Configurações' },
] as const

export function Layout({ children }: { children: ReactNode }) {
  const {
    activeView,
    dueCardCount,
    pendingMistakeCount,
    setActiveView,
    error,
  } = useAppState()

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a
          className="brand"
          href="#trilha"
          onClick={(event) => {
            event.preventDefault()
            setActiveView('track')
          }}
        >
          <span className="brand-mark" aria-hidden="true">
            A
          </span>
          <span>
            <strong>Analfabetus</strong>
            <small>Aprendizado com intenção</small>
          </span>
        </a>
        <nav aria-label="Navegação principal">
          {navigation.map((item) => {
            const selected =
              activeView === item.id ||
              (item.id === 'track' && activeView === 'lesson')
            const badge =
              item.id === 'review'
                ? dueCardCount
                : item.id === 'mistakes'
                  ? pendingMistakeCount
                  : 0
            return (
              <button
                className={`nav-link${selected ? ' is-active' : ''}`}
                key={item.id}
                type="button"
                aria-current={selected ? 'page' : undefined}
                onClick={() => setActiveView(item.id)}
              >
                <span>{item.label}</span>
                {badge > 0 && <span className="nav-badge">{badge}</span>}
              </button>
            )
          })}
        </nav>
        <p className="sidebar-note">Seu progresso fica neste dispositivo.</p>
      </aside>
      <main className="main-content">
        {error && (
          <p className="load-error" role="alert">
            Não foi possível carregar o progresso: {error}
          </p>
        )}
        {children}
      </main>
    </div>
  )
}
