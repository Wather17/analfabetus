import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type { LearningModule } from '../content/schema'
import { MemoryLearningRepository } from '../data/memoryRepository'
import { Layout } from '../components/Layout'
import { AppStateProvider } from '../context/AppStateContext'
import { createSrsScheduler } from '../learning/srs'
import { ReviewPage } from './ReviewPage'
import { MistakesPage } from './MistakesPage'

const moduleFixture: LearningModule = {
  id: 'm1',
  title: 'Ortografia',
  status: 'published',
  prerequisites: [],
  lessons: [
    {
      id: 'l1',
      title: 'Acentuação',
      prerequisites: [],
      blocks: [{ type: 'objective', text: 'Aprender acentos.' }],
      exercises: [
        {
          id: 'ex1',
          lessonId: 'l1',
          type: 'multiple_choice',
          prompt: 'Qual forma está correta?',
          options: [
            { id: 'wrong', text: 'voce' },
            { id: 'right', text: 'você' },
          ],
          correctOptionId: 'right',
          explanation: 'Você leva acento.',
        },
      ],
      flashcards: [
        {
          id: 'card1',
          lessonId: 'l1',
          front: 'Como se escreve?',
          back: 'Você.',
        },
      ],
    },
  ],
}

function renderPage(
  page: React.ReactNode,
  repository: MemoryLearningRepository,
  modules = [moduleFixture],
) {
  return render(
    <AppStateProvider repository={repository} modules={modules}>
      <Layout>{page}</Layout>
    </AppStateProvider>,
  )
}

afterEach(cleanup)

describe('ReviewPage', () => {
  it('flips with Space and persists an FSRS rating and revlog with keyboard', async () => {
    const repository = new MemoryLearningRepository()
    const now = new Date()
    const scheduler = await createSrsScheduler()
    await repository.upsertSrsCard(scheduler.createCard('card1', 'l1', now))
    renderPage(<ReviewPage />, repository)
    expect(
      await screen.findByRole('heading', { name: 'Cartão 1 de 1' }),
    ).toBeInTheDocument()
    expect(screen.getByText('Como se escreve?')).toBeInTheDocument()

    const input = document.createElement('input')
    document.body.append(input)
    fireEvent.keyDown(input, { key: '1', code: 'Digit1' })
    expect(await repository.getSrsRevlogs('card1')).toHaveLength(0)
    input.remove()

    fireEvent.keyDown(window, { key: ' ', code: 'Space' })
    expect(await screen.findByText('Você.')).toBeInTheDocument()
    const again = await screen.findByRole('button', { name: /Errei/ })
    expect(again).toHaveTextContent(/min|h|dia/)
    fireEvent.keyDown(window, { key: '1', code: 'Digit1' })
    await screen.findByRole('heading', { name: 'Tudo em dia!' })
    expect(await repository.getSrsRevlogs('card1')).toHaveLength(1)
    expect(await repository.getSrsRevlogs('card1')).toMatchObject([
      { rating: 'Again' },
    ])
    expect(
      (await repository.getDueSrsCards(new Date(Date.now() + 86_400_000))).map(
        (item) => item.cardId,
      ),
    ).toContain('card1')
  })

  it('shows the empty state when no cards are due', async () => {
    renderPage(<ReviewPage />, new MemoryLearningRepository())
    expect(
      await screen.findByRole('heading', { name: 'Tudo em dia!' }),
    ).toBeInTheDocument()
  })

  it('supports showing and rating a card with the mouse', async () => {
    const repository = new MemoryLearningRepository()
    const scheduler = await createSrsScheduler()
    await repository.upsertSrsCard(
      scheduler.createCard('card1', 'l1', new Date()),
    )
    renderPage(<ReviewPage />, repository)
    await screen.findByRole('heading', { name: 'Cartão 1 de 1' })
    fireEvent.click(screen.getByRole('button', { name: /Mostrar resposta/ }))
    expect(await screen.findByText('Você.')).toBeInTheDocument()
    fireEvent.click(await screen.findByRole('button', { name: /Bom/ }))
    expect(
      await screen.findByRole('heading', { name: 'Tudo em dia!' }),
    ).toBeInTheDocument()
    expect(await repository.getSrsRevlogs('card1')).toMatchObject([
      { rating: 'Good' },
    ])
  })
})

describe('MistakesPage', () => {
  it('filters by module and status, then resolves an error through inline practice', async () => {
    const repository = new MemoryLearningRepository()
    await repository.upsertMistake({
      exerciseId: 'ex1',
      lessonId: 'l1',
      errorCount: 1,
      status: 'pending',
      lastErrorAt: new Date().toISOString(),
      resolvedAt: null,
    })
    renderPage(<MistakesPage />, repository)
    expect(
      await screen.findByRole('heading', { name: 'Caderno de Erros' }),
    ).toBeInTheDocument()
    expect(screen.getByText('Qual forma está correta?')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Filtrar por módulo'), {
      target: { value: 'missing-module' },
    })
    expect(screen.getByText('Nenhum erro pendente')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Filtrar por módulo'), {
      target: { value: 'all' },
    })

    const item = screen
      .getByRole('heading', { name: 'Qual forma está correta?' })
      .closest('article')!
    fireEvent.click(within(item).getByLabelText('você'))
    fireEvent.click(
      within(item).getByRole('button', { name: 'Confirmar resposta' }),
    )
    await waitFor(async () =>
      expect(await repository.getMistakes({ status: 'resolved' })).toHaveLength(
        1,
      ),
    )
    expect(screen.getByText('Nenhum erro pendente')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('tab', { name: /Resolvidos/ }))
    expect(screen.getByText('Qual forma está correta?')).toBeInTheDocument()
    expect(screen.getByText(/Resolvido em/)).toBeInTheDocument()
  })

  it('shows an empty state when the selected mistake filter has no items', async () => {
    renderPage(<MistakesPage />, new MemoryLearningRepository())
    expect(
      await screen.findByRole('heading', { name: 'Nenhum erro pendente' }),
    ).toBeInTheDocument()
    fireEvent.click(screen.getByRole('tab', { name: /Resolvidos/ }))
    expect(
      screen.getByRole('heading', { name: 'Nenhum erro resolvido ainda' }),
    ).toBeInTheDocument()
  })
})
