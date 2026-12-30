import { Layout } from './components/Layout'
import { AppStateProvider, useAppState } from './context/AppStateContext'
import { TrackPage } from './pages/TrackPage'
import { LessonPage } from './pages/LessonPage'
import { ReviewPage } from './pages/ReviewPage'
import { MistakesPage } from './pages/MistakesPage'

function CurrentPage() {
  const { activeView, selectedLessonId } = useAppState()
  if (activeView === 'lesson' && selectedLessonId)
    return <LessonPage key={selectedLessonId} lessonId={selectedLessonId} />
  if (activeView === 'track' || activeView === 'lesson') return <TrackPage />
  if (activeView === 'review') return <ReviewPage />
  if (activeView === 'mistakes') return <MistakesPage />
  const page = [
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
