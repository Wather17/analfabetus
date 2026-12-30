import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import YAML from 'yaml'
import { afterEach, describe, expect, it } from 'vitest'
import { validateModules } from '../../src/content/schema'
import { parseIngestArgs, runIngest } from './ingest'
import {
  buildDraftModule,
  extractPdfText,
  normalizePdfText,
  parseMarkdownSections,
} from './parsers'

const fixtureDir = path.resolve('scripts/content/__fixtures__')
const temporaryDirectories: string[] = []

async function tempDirectory(): Promise<string> {
  const directory = await mkdtemp(path.join(tmpdir(), 'analfabetus-ingest-'))
  temporaryDirectories.push(directory)
  return directory
}

afterEach(async () => {
  await Promise.all(
    temporaryDirectories
      .splice(0)
      .map((directory) => rm(directory, { recursive: true, force: true })),
  )
})

describe('content ingest parsers', () => {
  it('splits Markdown at h1, h2, and h3 headings and keeps each clean body', async () => {
    const markdown = await readFile(path.join(fixtureDir, 'sample.md'), 'utf8')
    const sections = parseMarkdownSections(markdown)

    expect(sections).toEqual([
      {
        title: 'Comunicação profissional',
        content: 'Texto de abertura do material.',
      },
      {
        title: 'Concordância no trabalho',
        content: 'Use os dados atualizados no relatório.',
      },
      {
        title: 'Revisão final',
        content: 'Confira o nome e a data antes de enviar.',
      },
    ])
  })

  it('does not treat headings inside fenced examples as lesson boundaries', () => {
    expect(
      parseMarkdownSections('## Regra\n\n```md\n### texto\n```\n\nFim.'),
    ).toEqual([{ title: 'Regra', content: '```md\n### texto\n```\n\nFim.' }])
  })

  it('preserves source text that appears before the first heading', () => {
    expect(parseMarkdownSections('Introdução\n\n## Tema\n\nCorpo.')).toEqual([
      { title: 'Tema', content: 'Introdução\n\nCorpo.' },
    ])
  })

  it('asks for headings when Markdown cannot be segmented', () => {
    expect(() => parseMarkdownSections('Texto sem títulos.')).toThrow(
      'precisa conter pelo menos um título',
    )
  })

  it('normalizes PDF whitespace and extracts text locally from a PDF fixture', async () => {
    expect(normalizePdfText('  linha\t  um\r\n\r\n\r\nlinha\u00a0dois  ')).toBe(
      'linha um\n\nlinha dois',
    )
    await expect(
      extractPdfText(path.join(fixtureDir, 'sample.pdf')),
    ).resolves.toContain('Texto sintetico para extracao offline.')
  })

  it('reports a clear error for a PDF without an extractable text layer', async () => {
    await expect(
      extractPdfText(path.join(fixtureDir, 'empty.pdf')),
    ).rejects.toThrow('não contém texto extraível')
  })

  it('builds a schema-valid draft that retains source text and TODO review markers', () => {
    const draft = buildDraftModule({
      id: 'm-sample',
      title: 'Comunicação',
      sections: [
        { title: 'Clareza', content: 'Texto preservado do material.' },
      ],
    })
    expect(validateModules([draft]).valid).toBe(true)
    expect(draft.status).toBe('draft')
    expect(draft.lessons[0]?.blocks[1]).toEqual({
      type: 'theory',
      text: 'Texto preservado do material.',
    })
    expect(JSON.stringify(draft)).toContain('TODO:')
  })

  it('parses CLI flags and rejects unsupported formats and unsafe module IDs', () => {
    expect(
      parseIngestArgs([
        '--input',
        'fonte.md',
        '--module',
        'm-sample',
        '--format',
        'json',
        '--force',
      ]),
    ).toMatchObject({
      input: 'fonte.md',
      moduleId: 'm-sample',
      format: 'json',
      force: true,
    })
    expect(() =>
      parseIngestArgs(['--input', 'fonte.md', '--module', '../fora']),
    ).toThrow('letras minúsculas, números e hífens')
    expect(() =>
      parseIngestArgs([
        '--input',
        'fonte.md',
        '--module',
        'm-sample',
        '--format',
        'xml',
      ]),
    ).toThrow('yaml')
  })
})

describe('content ingest CLI workflow', () => {
  it('writes a default YAML draft under content/drafts and refuses to overwrite it', async () => {
    const cwd = await tempDirectory()
    const input = path.join(cwd, 'source.markdown')
    await writeFile(input, '# Guia\n\nTexto de origem.\n')

    const outputPath = await runIngest({ input, moduleId: 'm-guia' }, cwd)
    const parsed: unknown = YAML.parse(await readFile(outputPath, 'utf8'))
    expect(outputPath).toBe(path.join(cwd, 'content/drafts/m-guia.yaml'))
    expect(validateModules([parsed]).valid).toBe(true)
    await expect(runIngest({ input, moduleId: 'm-guia' }, cwd)).rejects.toThrow(
      '--force',
    )
    await expect(
      runIngest({ input, moduleId: 'm-guia', force: true }, cwd),
    ).resolves.toBe(outputPath)
    await expect(
      readFile(path.join(cwd, 'content/modules/m-guia.yaml')),
    ).rejects.toThrow()
  })

  it('writes JSON and accepts the force flag when an output already exists', async () => {
    const cwd = await tempDirectory()
    const input = path.join(fixtureDir, 'sample.md')
    const outputDir = path.join(cwd, 'drafts')
    await mkdir(outputDir)
    const outputPath = path.join(outputDir, 'm-sample.json')
    await writeFile(outputPath, 'old contents')

    await expect(
      runIngest(
        { input, moduleId: 'm-sample', format: 'json', outDir: outputDir },
        cwd,
      ),
    ).rejects.toThrow('já existe')
    await runIngest(
      {
        input,
        moduleId: 'm-sample',
        format: 'json',
        outDir: outputDir,
        force: true,
      },
      cwd,
    )
    const parsed = JSON.parse(await readFile(outputPath, 'utf8')) as {
      status: string
    }
    expect(parsed.status).toBe('draft')
  })

  it('reports unsupported extensions and missing files in Portuguese', async () => {
    const cwd = await tempDirectory()
    await expect(
      runIngest({ input: path.join(cwd, 'fonte.docx'), moduleId: 'm-a' }, cwd),
    ).rejects.toThrow('Extensão ".docx" não suportada')
    await expect(
      runIngest({ input: path.join(cwd, 'ausente.md'), moduleId: 'm-a' }, cwd),
    ).rejects.toThrow('Não foi possível ler o arquivo "ausente.md"')
  })

  it('extracts a PDF and writes a JSON draft', async () => {
    const cwd = await tempDirectory()
    const outputPath = await runIngest(
      {
        input: path.join(fixtureDir, 'sample.pdf'),
        moduleId: 'm-pdf',
        format: 'json',
        outDir: 'drafts',
      },
      cwd,
    )
    const parsed = JSON.parse(await readFile(outputPath, 'utf8')) as {
      lessons: Array<{ blocks: Array<{ text?: string }> }>
    }
    expect(parsed.lessons[0]?.blocks[1]?.text).toContain(
      'Texto sintetico para extracao offline.',
    )
  })
})
