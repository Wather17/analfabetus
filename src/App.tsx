import { Layout } from './components/Layout'
import { AppStateProvider, useAppState } from './context/AppStateContext'
import { TrackPage } from './pages/TrackPage'
import { LessonPage } from './pages/LessonPage'
import { ReviewPage } from './pages/ReviewPage'
import { MistakesPage } from './pages/MistakesPage'
import { SettingsPage } from './pages/SettingsPage'

function CurrentPage() {
  const { activeView, selectedLessonId } = useAppState()
  if (activeView === 'lesson' && selectedLessonId)
    return <LessonPage key={selectedLessonId} lessonId={selectedLessonId} />
  if (activeView === 'track' || activeView === 'lesson') return <TrackPage />
  if (activeView === 'review') return <ReviewPage />
  if (activeView === 'mistakes') return <MistakesPage />
  return <SettingsPage />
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
