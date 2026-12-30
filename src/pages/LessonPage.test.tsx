import {
  fireEvent,
  cleanup,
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
import { LessonPage } from './LessonPage'

const moduleFixture: LearningModule = {
  id: 'modulo',
  title: 'Português',
  status: 'published',
  prerequisites: [],
  lessons: [
    {
      id: 'licao',
      title: 'Acentuação',
      prerequisites: [],
      blocks: [
        { type: 'objective', text: 'Reconhecer a forma correta.' },
        { type: 'theory', text: 'Acentos mudam a escrita.' },
        {
          type: 'example',
          wrong: 'voce',
          correct: 'você',
          explanation: 'A forma leva acento.',
        },
        { type: 'pitfall', text: 'Não ignore os acentos.' },
        { type: 'summary', text: 'Revise antes de concluir.' },
      ],
      exercises: [
        {
          id: 'mc',
          lessonId: 'licao',
          type: 'multiple_choice',
          prompt: 'Escolha a grafia.',
          options: [
            { id: 'wrong', text: 'voce' },
            { id: 'right', text: 'você' },
          ],
          correctOptionId: 'right',
          explanation: 'Você leva acento.',
        },
        {
          id: 'blank',
          lessonId: 'licao',
          type: 'fill_blank',
          prompt: 'Complete: ___ precisa estudar.',
          acceptedAnswers: ['você'],
          caseSensitive: false,
          accentSensitive: true,
          hint: 'Confira o acento circunflexo.',
          explanation: 'Você é a forma correta.',
        },
        {
          id: 'rewrite',
          lessonId: 'licao',
          type: 'rewrite',
          prompt: 'Reescreva “voce estuda”.',
          acceptedVariants: ['Você estuda.'],
          rubric: [
            'Começa com maiúscula.',
            'Inclui o acento.',
            'Termina com pontuação.',
          ],
          modelAnswer: 'Você estuda.',
          explanation: 'A frase precisa de acento e pontuação.',
        },
      ],
      flashcards: [
        {
          id: 'card-1',
          lessonId: 'licao',
          front: 'Forma correta?',
          back: 'Você.',
        },
      ],
    },
  ],
}

function renderLesson(repository = new MemoryLearningRepository()) {
  render(
    <AppStateProvider repository={repository} modules={[moduleFixture]}>
      <Layout>
        <LessonPage lessonId="licao" />
      </Layout>
    </AppStateProvider>,
  )
  return repository
}

describe('LessonPage', () => {
  afterEach(cleanup)

  it('renders lesson blocks and keeps answers available across study and practice tabs', async () => {
    renderLesson()
    expect(
      await screen.findByRole('heading', { name: 'Acentuação' }),
    ).toBeInTheDocument()
    expect(screen.getByText('Reconhecer a forma correta.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('tab', { name: 'Praticar' }))
    const mc = screen
      .getByRole('heading', { name: 'Escolha a grafia.' })
      .closest('article')!
    fireEvent.click(within(mc).getByLabelText('você'))
    fireEvent.click(screen.getByRole('tab', { name: 'Estudar' }))
    fireEvent.click(screen.getByRole('tab', { name: 'Praticar' }))
    expect(within(mc).getByLabelText('você')).toBeChecked()
  })

  it('records wrong and correct answers, resolves notebook mistakes, and seeds due FSRS cards', async () => {
    const repository = renderLesson()
    await screen.findByRole('heading', { name: 'Acentuação' })
    fireEvent.click(screen.getByRole('tab', { name: 'Praticar' }))

    const mc = screen
      .getByRole('heading', { name: 'Escolha a grafia.' })
      .closest('article')!
    fireEvent.click(within(mc).getByLabelText('voce'))
    fireEvent.click(
      within(mc).getByRole('button', { name: 'Confirmar resposta' }),
    )
    expect(await within(mc).findByText('Você leva acento.')).toBeInTheDocument()
    fireEvent.click(
      within(mc).getByRole('button', { name: 'Tentar novamente' }),
    )
    fireEvent.click(within(mc).getByLabelText('você'))
    fireEvent.click(
      within(mc).getByRole('button', { name: 'Confirmar resposta' }),
    )
    expect(await within(mc).findByText('Resposta correta')).toBeInTheDocument()

    const blank = screen
      .getByRole('heading', { name: 'Complete: ___ precisa estudar.' })
      .closest('article')!
    expect(within(blank).getByText(/atenção aos acentos/)).toBeInTheDocument()
    fireEvent.change(within(blank).getByLabelText('Sua resposta'), {
      target: { value: 'voce' },
    })
    fireEvent.click(
      within(blank).getByRole('button', { name: 'Confirmar resposta' }),
    )
    expect(
      await within(blank).findByText('Você é a forma correta.'),
    ).toBeInTheDocument()
    fireEvent.click(
      within(blank).getByRole('button', { name: 'Tentar novamente' }),
    )
    fireEvent.change(within(blank).getByLabelText('Sua resposta'), {
      target: { value: 'você' },
    })
    fireEvent.click(
      within(blank).getByRole('button', { name: 'Confirmar resposta' }),
    )
    expect(
      await within(blank).findByText('Resposta correta'),
    ).toBeInTheDocument()

    const rewrite = screen
      .getByRole('heading', { name: 'Reescreva “voce estuda”.' })
      .closest('article')!
    fireEvent.change(within(rewrite).getByLabelText('Sua resposta'), {
      target: { value: 'voce estuda' },
    })
    fireEvent.click(
      within(rewrite).getByRole('button', { name: 'Confirmar resposta' }),
    )
    expect(
      await within(rewrite).findByText('Compare com o modelo'),
    ).toBeInTheDocument()
    expect(within(rewrite).getByText('Você estuda.')).toBeInTheDocument()
    for (const criterion of ['Começa com maiúscula.', 'Inclui o acento.'])
      fireEvent.click(within(rewrite).getByLabelText(criterion))
    fireEvent.click(
      within(rewrite).getByRole('button', { name: 'Confirmar autoavaliação' }),
    )
    await waitFor(async () =>
      expect(await repository.getMistakes({ status: 'pending' })).toHaveLength(
        1,
      ),
    )
    fireEvent.click(
      within(rewrite).getByRole('button', { name: 'Tentar novamente' }),
    )
    fireEvent.change(within(rewrite).getByLabelText('Sua resposta'), {
      target: { value: 'Você estuda.' },
    })
    fireEvent.click(
      within(rewrite).getByRole('button', { name: 'Confirmar resposta' }),
    )
    expect(
      await within(rewrite).findByText('Resposta correta'),
    ).toBeInTheDocument()

    expect(
      await screen.findByRole('heading', { name: 'Lição concluída' }),
    ).toBeInTheDocument()
    await waitFor(async () =>
      expect(await repository.getLessonProgress('licao')).toMatchObject({
        status: 'completed',
        correctCount: 3,
      }),
    )
    expect(await repository.getMistakes({ status: 'pending' })).toHaveLength(0)
    expect(
      await repository.getDueSrsCards(new Date(Date.now() + 60_000)),
    ).toHaveLength(1)
  })
})
