import { z } from 'zod'

const nonEmptyText = z
  .string()
  .trim()
  .min(1, 'Este campo não pode ficar vazio.')
const entityId = z.string().trim().min(1, 'O ID não pode ficar vazio.')

export const ModuleStatusSchema = z.enum(['draft', 'published'])
export type ModuleStatus = z.infer<typeof ModuleStatusSchema>

export const ObjectiveBlockSchema = z
  .object({ type: z.literal('objective'), text: nonEmptyText })
  .strict()

export const TheoryBlockSchema = z
  .object({ type: z.literal('theory'), text: nonEmptyText })
  .strict()

export const ExampleBlockSchema = z
  .object({
    type: z.literal('example'),
    wrong: nonEmptyText,
    correct: nonEmptyText,
    explanation: nonEmptyText,
  })
  .strict()

export const PitfallBlockSchema = z
  .object({ type: z.literal('pitfall'), text: nonEmptyText })
  .strict()

export const SummaryBlockSchema = z
  .object({ type: z.literal('summary'), text: nonEmptyText })
  .strict()

export const LessonBlockSchema = z.discriminatedUnion('type', [
  ObjectiveBlockSchema,
  TheoryBlockSchema,
  ExampleBlockSchema,
  PitfallBlockSchema,
  SummaryBlockSchema,
])
export type LessonBlock = z.infer<typeof LessonBlockSchema>

export const MultipleChoiceExerciseSchema = z
  .object({
    id: entityId,
    lessonId: entityId,
    type: z.literal('multiple_choice'),
    prompt: nonEmptyText,
    options: z
      .array(z.object({ id: entityId, text: nonEmptyText }).strict())
      .min(2),
    correctOptionId: entityId,
    explanation: nonEmptyText,
  })
  .strict()
  .superRefine((exercise, context) => {
    const optionIds = exercise.options.map((option) => option.id)
    if (new Set(optionIds).size !== optionIds.length) {
      context.addIssue({
        code: 'custom',
        path: ['options'],
        message: 'As opções de uma questão precisam ter IDs únicos.',
      })
    }
    if (!optionIds.includes(exercise.correctOptionId)) {
      context.addIssue({
        code: 'custom',
        path: ['correctOptionId'],
        message: 'A opção correta precisa corresponder a uma opção existente.',
      })
    }
  })

export const FillBlankExerciseSchema = z
  .object({
    id: entityId,
    lessonId: entityId,
    type: z.literal('fill_blank'),
    prompt: nonEmptyText,
    acceptedAnswers: z.array(nonEmptyText).min(1),
    caseSensitive: z.boolean().default(false),
    accentSensitive: z.boolean().default(true),
    hint: nonEmptyText.optional(),
    explanation: nonEmptyText,
  })
  .strict()

export const RewriteExerciseSchema = z
  .object({
    id: entityId,
    lessonId: entityId,
    type: z.literal('rewrite'),
    prompt: nonEmptyText,
    acceptedVariants: z.array(nonEmptyText).min(1),
    rubric: z.array(nonEmptyText).min(1),
    modelAnswer: nonEmptyText,
    explanation: nonEmptyText,
  })
  .strict()

export const ExerciseSchema = z.discriminatedUnion('type', [
  MultipleChoiceExerciseSchema,
  FillBlankExerciseSchema,
  RewriteExerciseSchema,
])
export type Exercise = z.infer<typeof ExerciseSchema>

export const FlashcardSchema = z
  .object({
    id: entityId,
    lessonId: entityId,
    front: nonEmptyText,
    back: nonEmptyText,
  })
  .strict()
export type Flashcard = z.infer<typeof FlashcardSchema>

export const LessonSchema = z
  .object({
    id: entityId,
    title: nonEmptyText,
    prerequisites: z.array(entityId).default([]),
    blocks: z.array(LessonBlockSchema).min(1),
    exercises: z.array(ExerciseSchema).min(1),
    flashcards: z.array(FlashcardSchema).min(1),
  })
  .strict()
export type Lesson = z.infer<typeof LessonSchema>

export const ModuleSchema = z
  .object({
    id: entityId,
    title: nonEmptyText,
    description: nonEmptyText.optional(),
    status: ModuleStatusSchema,
    prerequisites: z.array(entityId).default([]),
    lessons: z.array(LessonSchema).min(1),
  })
  .strict()
export type LearningModule = z.infer<typeof ModuleSchema>

export type ModuleValidationResult = {
  valid: boolean
  modules: LearningModule[]
  errors: string[]
}

function formatZodIssue(issue: z.core.$ZodIssue): string {
  const path = issue.path.length > 0 ? issue.path.join('.') : 'módulo'
  return `${path}: ${issue.message}`
}

function detectCycles(
  graphName: string,
  graph: Map<string, string[]>,
): string[] {
  const errors: string[] = []
  const visited = new Set<string>()
  const active = new Set<string>()
  const stack: string[] = []

  const visit = (id: string) => {
    if (visited.has(id)) return
    if (active.has(id)) {
      const start = stack.indexOf(id)
      errors.push(
        `Ciclo de pré-requisitos em ${graphName}: ${[...stack.slice(start), id].join(' → ')}.`,
      )
      return
    }

    active.add(id)
    stack.push(id)
    for (const prerequisite of graph.get(id) ?? []) {
      if (graph.has(prerequisite)) visit(prerequisite)
    }
    stack.pop()
    active.delete(id)
    visited.add(id)
  }

  for (const id of graph.keys()) visit(id)
  return errors
}

function containsTodo(value: unknown): boolean {
  if (typeof value === 'string') return /TODO:/i.test(value)
  if (Array.isArray(value)) return value.some(containsTodo)
  if (value !== null && typeof value === 'object') {
    return Object.values(value).some(containsTodo)
  }
  return false
}

export function validateModules(input: unknown[]): ModuleValidationResult {
  const errors: string[] = []
  const modules: LearningModule[] = []

  input.forEach((candidate, index) => {
    const parsed = ModuleSchema.safeParse(candidate)
    if (parsed.success) {
      modules.push(parsed.data)
    } else {
      errors.push(
        ...parsed.error.issues.map(
          (issue) => `Módulo na posição ${index + 1}: ${formatZodIssue(issue)}`,
        ),
      )
    }
  })

  const moduleById = new Map(modules.map((module) => [module.id, module]))
  const ids = new Map<string, string>()
  const registerId = (id: string, location: string) => {
    const previousLocation = ids.get(id)
    if (previousLocation) {
      errors.push(`ID duplicado "${id}" em ${previousLocation} e ${location}.`)
    } else {
      ids.set(id, location)
    }
  }

  for (const module of modules) {
    registerId(module.id, `módulo ${module.id}`)
    for (const prerequisite of module.prerequisites) {
      if (!moduleById.has(prerequisite)) {
        errors.push(
          `Módulo "${module.id}" referencia pré-requisito inexistente "${prerequisite}".`,
        )
      }
    }
  }
  errors.push(
    ...detectCycles(
      'de módulos',
      new Map(modules.map((module) => [module.id, module.prerequisites])),
    ),
  )

  const lessonById = new Map<
    string,
    { module: LearningModule; lesson: Lesson }
  >()
  for (const module of modules) {
    for (const lesson of module.lessons) {
      registerId(lesson.id, `lição ${lesson.id}`)
      lessonById.set(lesson.id, { module, lesson })
      for (const prerequisite of lesson.prerequisites) {
        if (
          !lessonById.has(prerequisite) &&
          !modules.some((item) =>
            item.lessons.some((entry) => entry.id === prerequisite),
          )
        ) {
          errors.push(
            `Lição "${lesson.id}" referencia pré-requisito inexistente "${prerequisite}".`,
          )
        }
      }
      for (const exercise of lesson.exercises) {
        registerId(exercise.id, `exercício ${exercise.id}`)
        if (exercise.lessonId !== lesson.id) {
          errors.push(
            `Exercício "${exercise.id}" informa lessonId "${exercise.lessonId}", mas está dentro de "${lesson.id}".`,
          )
        }
      }
      for (const flashcard of lesson.flashcards) {
        registerId(flashcard.id, `flashcard ${flashcard.id}`)
        if (flashcard.lessonId !== lesson.id) {
          errors.push(
            `Flashcard "${flashcard.id}" informa lessonId "${flashcard.lessonId}", mas está dentro de "${lesson.id}".`,
          )
        }
      }
    }
    if (module.status === 'published' && containsTodo(module)) {
      errors.push(`Módulo publicado "${module.id}" contém marcador TODO:.`)
    }
  }

  const allLessons = modules.flatMap((module) => module.lessons)
  errors.push(
    ...detectCycles(
      'de lições',
      new Map(allLessons.map((lesson) => [lesson.id, lesson.prerequisites])),
    ),
  )

  return { valid: errors.length === 0, modules, errors }
}
