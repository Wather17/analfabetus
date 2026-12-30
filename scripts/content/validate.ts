import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import YAML from 'yaml'
import { validateModules } from '../../src/content/schema.ts'

function readDirectoryArgument(args: string[]): string {
  const index = args.indexOf('--dir')
  if (index === -1) return path.resolve('content/modules')
  const directory = args[index + 1]
  if (!directory || directory.startsWith('--')) {
    throw new Error('Use --dir <path> para informar o diretório de conteúdo.')
  }
  return path.resolve(directory)
}

async function main() {
  let directory: string
  try {
    directory = readDirectoryArgument(process.argv.slice(2))
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error))
    process.exitCode = 1
    return
  }

  let entries
  try {
    entries = await readdir(directory, { withFileTypes: true })
  } catch (error) {
    console.error(`Não foi possível ler ${directory}: ${String(error)}`)
    process.exitCode = 1
    return
  }

  const files = entries
    .filter((entry) => entry.isFile() && /\.(json|yaml|yml)$/i.test(entry.name))
    .map((entry) => path.join(directory, entry.name))
    .sort()

  if (files.length === 0) {
    console.warn(`Aviso: nenhum módulo JSON/YAML encontrado em ${directory}.`)
    return
  }

  const modules: unknown[] = []
  let parseFailed = false
  for (const file of files) {
    try {
      const contents = await readFile(file, 'utf8')
      const parsed: unknown =
        path.extname(file).toLowerCase() === '.json'
          ? JSON.parse(contents)
          : YAML.parse(contents)
      modules.push(parsed)
    } catch (error) {
      parseFailed = true
      console.error(
        `${path.basename(file)}: falha ao ler o documento: ${String(error)}`,
      )
    }
  }

  const result = validateModules(modules)
  if (parseFailed || !result.valid) {
    for (const error of result.errors) console.error(`- ${error}`)
    process.exitCode = 1
    return
  }

  console.log(`${result.modules.length} módulo(s) validado(s) em ${directory}.`)
}

await main()
