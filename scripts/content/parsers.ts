import { basename, extname } from 'node:path'
import { readFile } from 'node:fs/promises'
import { extractText } from 'unpdf'
import type { LearningModule, Lesson } from '../../src/content/schema'

export type MarkdownSection = { title: string; content: string }

function cleanBody(lines: string[]): string {
  return lines
    .map((line) => line.replace(/[ \t]+$/g, ''))
    .join('\n')
    .replace(/^\s*\n+|\n+\s*$/g, '')
}

export function parseMarkdownSections(markdown: string): MarkdownSection[] {
  const source = markdown.replace(/\r\n?/g, '\n')
  const sections: MarkdownSection[] = []
  let current: { title: string; lines: string[] } | null = null
  let fence: { marker: '`' | '~'; length: number } | null = null
  let preamble: string[] = []

  for (const line of source.split('\n')) {
    const fenceMatch = line.match(/^\s*(`{3,}|~{3,})(.*)$/)
    if (fenceMatch && !fence) {
      fence = {
        marker: fenceMatch[1][0] as '`' | '~',
        length: fenceMatch[1].length,
      }
      ;(current?.lines ?? preamble).push(line)
      continue
    }
    if (
      fence &&
      fenceMatch &&
      fenceMatch[1][0] === fence.marker &&
      fenceMatch[1].length >= fence.length &&
      !fenceMatch[2].trim()
    ) {
      ;(current?.lines ?? preamble).push(line)
      fence = null
      continue
    }

    const heading = fence ? null : line.match(/^#{1,3}\s+(.+?)\s*#*\s*$/)
    if (heading) {
      if (current)
        sections.push({
          title: current.title,
          content: cleanBody(current.lines),
        })
      current = {
        title: heading[1].trim(),
        lines: sections.length === 0 ? cleanBody(preamble).split('\n') : [],
      }
      preamble = []
    } else if (current) {
      current.lines.push(line)
    } else {
      preamble.push(line)
    }
  }

  if (current)
    sections.push({ title: current.title, content: cleanBody(current.lines) })
  if (sections.length === 0) {
    throw new Error(
      'O Markdown precisa conter pelo menos um título #, ## ou ### para segmentar as lições.',
    )
  }
  return sections
}

export function normalizePdfText(text: string): string {
  return text
    .replace(/\r\n?/g, '\n')
    .replace(/\f/g, '\n')
    .replace(/\u00a0/g, ' ')
    .replace(/[\t ]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

export async function extractPdfText(inputPath: string): Promise<string> {
  let bytes: Uint8Array
  try {
    bytes = new Uint8Array(await readFile(inputPath))
  } catch (error) {
    throw new Error(
      `Não foi possível ler o PDF "${basename(inputPath)}": ${error instanceof Error ? error.message : String(error)}`,
    )
  }

  let extracted: string
  try {
    const result = await extractText(bytes, { mergePages: true })
    extracted = result.text
  } catch (error) {
    throw new Error(
      `Não foi possível extrair texto do PDF "${basename(inputPath)}": ${error instanceof Error ? error.message : String(error)}`,
    )
  }

  const normalized = normalizePdfText(extracted)
  if (!normalized) {
    throw new Error(
      `O PDF "${basename(inputPath)}" não contém texto extraível. PDFs digitalizados como imagem estão fora do escopo; OCR não é executado.`,
    )
  }
  return normalized
}

function slugify(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
    .replace(/-+$/g, '')
}

function buildDraftLesson(
  moduleId: string,
  section: MarkdownSection,
  index: number,
): Lesson {
  const lessonId = `${moduleId}-l${String(index + 1).padStart(2, '0')}-${slugify(section.title) || `licao-${index + 1}`}`
  const exerciseId = `${lessonId}-ex01`
  return {
    id: lessonId,
    title: section.title,
    prerequisites: [],
    blocks: [
      {
        type: 'objective',
        text: 'TODO: revisar e escrever o objetivo pedagógico.',
      },
      {
        type: 'theory',
        text: section.content || 'TODO: escrever a teoria da micro-lição.',
      },
      {
        type: 'example',
        wrong: 'TODO: escrever um exemplo incorreto.',
        correct: 'TODO: escrever a versão corrigida.',
        explanation: 'TODO: explicar a correção.',
      },
      { type: 'pitfall', text: 'TODO: descrever uma pegadinha comum.' },
    ],
    exercises: [
      {
        id: exerciseId,
        lessonId,
        type: 'rewrite',
        prompt: 'TODO: escrever o enunciado do exercício.',
        acceptedVariants: ['TODO: revisar uma resposta aceita.'],
        rubric: ['TODO: definir critérios de avaliação.'],
        modelAnswer: 'TODO: escrever a resposta-modelo.',
        explanation: 'TODO: explicar o raciocínio do gabarito.',
      },
    ],
    flashcards: [
      {
        id: `${lessonId}-fc01`,
        lessonId,
        front: 'TODO: escrever uma pergunta de revisão.',
        back: 'TODO: escrever uma resposta curta.',
      },
    ],
  }
}

export function buildDraftModule(input: {
  id: string
  title: string
  sections: MarkdownSection[]
}): LearningModule {
  if (input.sections.length === 0) {
    throw new Error('Não há seções para montar o rascunho do módulo.')
  }
  return {
    id: input.id,
    title: input.title,
    status: 'draft',
    prerequisites: [],
    lessons: input.sections.map((section, index) =>
      buildDraftLesson(input.id, section, index),
    ),
  }
}

export function defaultModuleTitle(inputPath: string): string {
  return basename(inputPath, extname(inputPath)).replace(/[-_]+/g, ' ')
}
