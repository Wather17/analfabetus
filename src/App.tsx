import { Layout } from './components/Layout'
import { AppStateProvider, useAppState } from './context/AppStateContext'
import { TrackPage } from './pages/TrackPage'
import { LessonPage } from './pages/LessonPage'

function CurrentPage() {
  const { activeView, selectedLessonId } = useAppState()
  if (activeView === 'lesson' && selectedLessonId)
    return <LessonPage key={selectedLessonId} lessonId={selectedLessonId} />
  if (activeView === 'track' || activeView === 'lesson') return <TrackPage />
  const page =
    activeView === 'review'
      ? [
          'Revisão SRS',
          'Os cartões vencidos aparecerão aqui para você revisar no seu ritmo.',
        ]
      : activeView === 'mistakes'
        ? [
            'Caderno de Erros',
            'Seus erros pendentes e as explicações para retomá-los aparecerão aqui.',
          ]
        : [
            'Configurações',
            'As preferências do aplicativo ficarão disponíveis aqui.',
          ]

  return (
    <section className="page-content placeholder-page">
      <p className="eyebrow">Analfabetus</p>
      <h1>{page[0]}</h1>
      <p className="page-lede">{page[1]}</p>
      <p className="placeholder-note">
        Esta área será habilitada em uma próxima etapa.
      </p>
    </section>
  )
}

export default function App() {
  return (
    <AppStateProvider>
      <Layout>
        <CurrentPage />
      </Layout>
    </AppStateProvider>
  )
}
