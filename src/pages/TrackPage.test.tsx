import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { LearningModule } from '../content/schema'
import { MemoryLearningRepository } from '../data/memoryRepository'
import { Layout } from '../components/Layout'
import { AppStateProvider, useAppState } from '../context/AppStateContext'
import { TrackPage } from './TrackPage'

const moduleFixture: LearningModule = {
  id: 'basico',
  title: 'Fundamentos',
  status: 'published',
  prerequisites: [],
  lessons: [
    {
      id: 'leitura-1',
      title: 'Ler com atenção',
      prerequisites: [],
      blocks: [{ type: 'objective', text: 'Identificar informações.' }],
      exercises: [
        {
          id: 'ex-1',
          lessonId: 'leitura-1',
          type: 'multiple_choice',
          prompt: 'Qual?',
          options: [
            { id: 'a', text: 'A' },
            { id: 'b', text: 'B' },
          ],
          correctOptionId: 'a',
          explanation: 'A é correta.',
        },
      ],
      flashcards: [
        { id: 'card-1', lessonId: 'leitura-1', front: 'Frente', back: 'Verso' },
      ],
    },
    {
      id: 'leitura-2',
      title: 'Compreender relações',
      prerequisites: ['leitura-1'],
      blocks: [{ type: 'objective', text: 'Relacionar ideias.' }],
      exercises: [
        {
          id: 'ex-2',
          lessonId: 'leitura-2',
          type: 'multiple_choice',
          prompt: 'Qual?',
          options: [
            { id: 'a', text: 'A' },
            { id: 'b', text: 'B' },
          ],
          correctOptionId: 'a',
          explanation: 'A é correta.',
        },
      ],
      flashcards: [
        { id: 'card-2', lessonId: 'leitura-2', front: 'Frente', back: 'Verso' },
      ],
    },
  ],
}

function SelectedLesson() {
  const { selectedLessonId } = useAppState()
  return (
    <output aria-label="Lição selecionada">
      {selectedLessonId ?? 'nenhuma'}
    </output>
  )
}

function TestShell({
  repository,
  modules = [moduleFixture],
}: {
  repository: MemoryLearningRepository
  modules?: LearningModule[]
}) {
  return (
    <AppStateProvider
      repository={repository}
      modules={modules}
      now={() => new Date('2026-12-29T12:00:00.000Z')}
    >
      <Layout>
        <TrackPage />
        <SelectedLesson />
      </Layout>
    </AppStateProvider>
  )
}

describe('TrackPage', () => {
  it('shows due and pending badges, blocks locked lessons, and opens the recommendation', async () => {
    const repository = new MemoryLearningRepository()
    await repository.upsertSrsCard({
      cardId: 'due',
      lessonId: 'leitura-1',
      dueAt: '2026-12-29T12:00:00.000Z',
      scheduleStatus: 'active',
      reps: 1,
      lapses: 0,
      stateJson: '{}',
      updatedAt: '2026-12-28T12:00:00.000Z',
    })
    await repository.upsertSrsCard({
      cardId: 'later',
      lessonId: 'leitura-1',
      dueAt: '2026-12-30T12:00:00.000Z',
      scheduleStatus: 'active',
      reps: 1,
      lapses: 0,
      stateJson: '{}',
      updatedAt: '2026-12-28T12:00:00.000Z',
    })
    await repository.upsertMistake({
      exerciseId: 'ex-1',
      lessonId: 'leitura-1',
      errorCount: 1,
      status: 'pending',
      lastErrorAt: '2026-12-28T12:00:00.000Z',
      resolvedAt: null,
    })
    render(<TestShell repository={repository} />)

    await screen.findByRole('heading', { name: 'Fundamentos' })
    const navigation = screen.getByRole('navigation', {
      name: 'Navegação principal',
    })
    expect(navigation).toHaveTextContent('Revisão SRS1')
    expect(navigation).toHaveTextContent('Caderno de Erros1')
    const lockedLesson = screen.getByRole('button', {
      name: /Compreender relaçõesBloqueada/,
    })
    expect(lockedLesson).toBeDisabled()
    expect(
      screen.getByText('Conclua a lição Ler com atenção primeiro.'),
    ).toBeInTheDocument()
    fireEvent.click(lockedLesson)
    expect(screen.getByLabelText('Lição selecionada')).toHaveTextContent(
      'nenhuma',
    )

    fireEvent.click(screen.getByRole('button', { name: 'Continuar estudo' }))
    expect(screen.getByLabelText('Lição selecionada')).toHaveTextContent(
      'leitura-1',
    )
  })

  it('explains how to publish content when there are no modules', async () => {
    render(
      <TestShell repository={new MemoryLearningRepository()} modules={[]} />,
    )
    expect(
      await screen.findByRole('heading', {
        name: 'Nenhuma trilha publicada ainda',
      }),
    ).toBeInTheDocument()
    expect(screen.getByText('npm run content:validate')).toBeInTheDocument()
  })
})
