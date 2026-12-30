import { describe, expect, it } from 'vitest'
import {
  FillBlankExerciseSchema,
  validateModules,
  type LearningModule,
} from './schema'

function moduleFixture(
  overrides: Partial<LearningModule> = {},
): LearningModule {
  const module: LearningModule = {
    id: 'm01',
    title: 'Ortografia',
    status: 'published',
    prerequisites: [],
    lessons: [
      {
        id: 'l01',
        title: 'Acentuação',
        prerequisites: [],
        blocks: [
          { type: 'objective', text: 'Reconhecer a sílaba tônica.' },
          { type: 'theory', text: 'Acentue as proparoxítonas.' },
          {
            type: 'example',
            wrong: 'A idéia mudou.',
            correct: 'A ideia mudou.',
            explanation: 'O ditongo aberto em paroxítona não recebe acento.',
          },
          {
            type: 'pitfall',
            text: 'Não confunda pronúncia com regra de acentuação.',
          },
          { type: 'summary', text: 'Revise a posição da sílaba tônica.' },
        ],
        exercises: [
          {
            id: 'e01',
            lessonId: 'l01',
            type: 'multiple_choice',
            prompt: 'Qual grafia segue o Acordo?',
            options: [
              { id: 'o01', text: 'ideia' },
              { id: 'o02', text: 'idéia' },
            ],
            correctOptionId: 'o01',
            explanation: 'Ideia não recebe acento gráfico.',
          },
          {
            id: 'e02',
            lessonId: 'l01',
            type: 'fill_blank',
            prompt: 'Complete: voo e ___',
            acceptedAnswers: ['ideia'],
            caseSensitive: false,
            accentSensitive: true,
            explanation: 'Paroxítonas com ditongo aberto perderam o acento.',
          },
          {
            id: 'e03',
            lessonId: 'l01',
            type: 'rewrite',
            prompt: 'Reescreva sem o acento revogado.',
            acceptedVariants: ['A ideia mudou.'],
            rubric: ['Removeu o acento de ideia.'],
            modelAnswer: 'A ideia mudou.',
            explanation: 'Ideia é escrita sem acento.',
          },
        ],
        flashcards: [
          {
            id: 'f01',
            lessonId: 'l01',
            front: 'Como se escreve ideia?',
            back: 'Ideia, sem acento.',
          },
        ],
      },
    ],
  }
  return { ...module, ...overrides }
}

describe('content schemas and cross-module validation', () => {
  it('defaults fill_blank to case-insensitive and accent-sensitive matching', () => {
    const result = FillBlankExerciseSchema.parse({
      id: 'e-defaults',
      lessonId: 'l-defaults',
      type: 'fill_blank',
      prompt: 'Complete a frase.',
      acceptedAnswers: ['avião'],
      explanation: 'A grafia inclui acento.',
    })
    expect(result.caseSensitive).toBe(false)
    expect(result.accentSensitive).toBe(true)
  })

  it('accepts a complete canonical module', () => {
    const result = validateModules([moduleFixture()])
    expect(result.valid).toBe(true)
    expect(result.errors).toEqual([])
    expect(result.modules).toHaveLength(1)
  })

  it('rejects an ID reused by another content entity', () => {
    const module = moduleFixture()
    module.lessons[0]!.flashcards[0]!.id = 'e01'
    const result = validateModules([module])
    expect(result.valid).toBe(false)
    expect(result.errors.join('\n')).toContain('ID duplicado "e01"')
  })

  it('rejects a correct option that is not present in the choices', () => {
    const module = moduleFixture()
    const exercise = module.lessons[0]!.exercises[0]!
    if (exercise.type !== 'multiple_choice') throw new Error('fixture inválida')
    exercise.correctOptionId = 'missing'
    const result = validateModules([module])
    expect(result.valid).toBe(false)
    expect(result.errors.join('\n')).toContain(
      'A opção correta precisa corresponder',
    )
  })

  it('rejects broken lessonId and prerequisite references', () => {
    const module = moduleFixture({ prerequisites: ['missing-module'] })
    module.lessons[0]!.exercises[0]!.lessonId = 'missing-lesson'
    const result = validateModules([module])
    expect(result.valid).toBe(false)
    expect(result.errors.join('\n')).toContain(
      'pré-requisito inexistente "missing-module"',
    )
    expect(result.errors.join('\n')).toContain(
      'informa lessonId "missing-lesson"',
    )
  })

  it('reports a module prerequisite cycle with its path', () => {
    const first = moduleFixture({ id: 'm01', prerequisites: ['m02'] })
    const second = moduleFixture({
      id: 'm02',
      title: 'Pontuação',
      prerequisites: ['m01'],
      lessons: [
        {
          ...moduleFixture().lessons[0]!,
          id: 'l02',
          title: 'Vírgula',
          prerequisites: [],
          exercises: moduleFixture().lessons[0]!.exercises.map(
            (exercise, index) => ({
              ...exercise,
              id: `e1${index}`,
              lessonId: 'l02',
            }),
          ),
          flashcards: [
            { id: 'f02', lessonId: 'l02', front: 'Regra?', back: 'Resposta.' },
          ],
        },
      ],
    })
    const result = validateModules([first, second])
    expect(result.valid).toBe(false)
    expect(result.errors.join('\n')).toContain(
      'Ciclo de pré-requisitos em de módulos: m01 → m02 → m01',
    )
  })

  it('reports a lesson prerequisite cycle with its path', () => {
    const module = moduleFixture()
    module.lessons[0]!.prerequisites = ['l02']
    module.lessons.push({
      ...moduleFixture().lessons[0]!,
      id: 'l02',
      title: 'Hífen',
      prerequisites: ['l01'],
      exercises: moduleFixture().lessons[0]!.exercises.map(
        (exercise, index) => ({
          ...exercise,
          id: `e1${index}`,
          lessonId: 'l02',
        }),
      ),
      flashcards: [
        { id: 'f02', lessonId: 'l02', front: 'Regra?', back: 'Resposta.' },
      ],
    })

    const result = validateModules([module])
    expect(result.valid).toBe(false)
    expect(result.errors.join('\n')).toContain(
      'Ciclo de pré-requisitos em de lições: l01 → l02 → l01',
    )
  })

  it('rejects TODO markers in published modules', () => {
    const module = moduleFixture()
    module.lessons[0]!.blocks.push({
      type: 'summary',
      text: 'TODO: revisar depois.',
    })
    const result = validateModules([module])
    expect(result.valid).toBe(false)
    expect(result.errors.join('\n')).toContain('contém marcador TODO:')
  })

  it('allows TODO markers in drafts', () => {
    const module = moduleFixture({ status: 'draft' })
    module.lessons[0]!.blocks.push({
      type: 'summary',
      text: 'TODO: completar.',
    })
    expect(validateModules([module]).valid).toBe(true)
  })
})
