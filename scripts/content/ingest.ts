import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { pathToFileURL } from 'node:url'
import YAML from 'yaml'
import {
  buildDraftModule,
  defaultModuleTitle,
  extractPdfText,
  parseMarkdownSections,
  type MarkdownSection,
} from './parsers'

export type IngestOptions = {
  input: string
  moduleId: string
  title?: string
  outDir?: string
  format?: 'yaml' | 'json'
  force?: boolean
}

export function parseIngestArgs(args: string[]): IngestOptions {
  const options: IngestOptions = { input: '', moduleId: '' }
  const valueFlags = new Map<string, keyof IngestOptions>([
    ['--input', 'input'],
    ['--module', 'moduleId'],
    ['--title', 'title'],
    ['--out', 'outDir'],
    ['--format', 'format'],
  ])

  for (let index = 0; index < args.length; index += 1) {
    const flag = args[index]
    if (flag === '--force') {
      options.force = true
      continue
    }
    if (flag === '--help' || flag === '-h') {
      throw new Error(
        'Uso: npm run content:ingest -- --input <arquivo.md|arquivo.markdown|arquivo.pdf> --module <id> [--title <título>] [--out content/drafts/] [--format yaml|json] [--force]',
      )
    }

    const option = valueFlags.get(flag)
    if (!option) throw new Error(`Opção não reconhecida: ${flag}`)
    const value = args[index + 1]
    if (!value || value.startsWith('--')) {
      throw new Error(`Informe um valor para ${flag}.`)
    }
    if (option === 'format') {
      if (value !== 'yaml' && value !== 'json') {
        throw new Error('O formato precisa ser "yaml" ou "json".')
      }
      options.format = value
    } else {
      options[option] = value
    }
    index += 1
  }

  if (!options.input) throw new Error('Informe --input <arquivo>.')
  if (!options.moduleId) throw new Error('Informe --module <id>.')
  if (!/^[a-z0-9][a-z0-9-]*$/.test(options.moduleId)) {
    throw new Error(
      'O ID do módulo deve conter apenas letras minúsculas, números e hífens, começando por letra ou número.',
    )
  }
  if (options.title !== undefined && !options.title.trim()) {
    throw new Error('O título não pode ficar vazio.')
  }
  return options
}

async function readMarkdown(inputPath: string): Promise<string> {
  try {
    return await readFile(inputPath, 'utf8')
  } catch (error) {
    throw new Error(
      `Não foi possível ler o arquivo "${path.basename(inputPath)}": ${error instanceof Error ? error.message : String(error)}`,
    )
  }
}

function moduleSections(
  inputPath: string,
  markdownOrPdfText: string,
  extension: string,
): MarkdownSection[] {
  if (extension === '.md' || extension === '.markdown') {
    return parseMarkdownSections(markdownOrPdfText)
  }
  return [{ title: defaultModuleTitle(inputPath), content: markdownOrPdfText }]
}

export async function runIngest(
  options: IngestOptions,
  cwd = process.cwd(),
): Promise<string> {
  const inputPath = path.resolve(cwd, options.input)
  const extension = path.extname(inputPath).toLowerCase()
  if (!['.md', '.markdown', '.pdf'].includes(extension)) {
    throw new Error(
      `Extensão "${extension || '(sem extensão)'}" não suportada. Use .md, .markdown ou .pdf.`,
    )
  }

  const source =
    extension === '.pdf'
      ? await extractPdfText(inputPath)
      : await readMarkdown(inputPath)
  const sections = moduleSections(inputPath, source, extension)
  const defaultTitle = sections[0]?.title ?? defaultModuleTitle(inputPath)
  const module = buildDraftModule({
    id: options.moduleId,
    title: options.title?.trim() || defaultTitle,
    sections,
  })

  const format = options.format ?? 'yaml'
  const outputDir = path.resolve(cwd, options.outDir ?? 'content/drafts')
  const outputPath = path.join(outputDir, `${options.moduleId}.${format}`)
  await mkdir(outputDir, { recursive: true })
  const contents =
    format === 'json'
      ? `${JSON.stringify(module, null, 2)}\n`
      : YAML.stringify(module)

  try {
    await writeFile(outputPath, contents, {
      encoding: 'utf8',
      flag: options.force ? 'w' : 'wx',
    })
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') {
      throw new Error(
        `O arquivo de saída "${outputPath}" já existe. Use --force para substituí-lo.`,
      )
    }
    throw new Error(
      `Não foi possível gravar o rascunho "${outputPath}": ${error instanceof Error ? error.message : String(error)}`,
    )
  }
  return outputPath
}

async function main(): Promise<void> {
  try {
    const outputPath = await runIngest(parseIngestArgs(process.argv.slice(2)))
    console.log(`Rascunho criado: ${outputPath}`)
  } catch (error) {
    console.error(
      error instanceof Error
        ? error.message
        : `Falha na ingestão: ${String(error)}`,
    )
    process.exitCode = 1
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  await main()
}
