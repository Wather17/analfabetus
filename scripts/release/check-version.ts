import { readFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { pathToFileURL } from 'node:url'

const semverPattern =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|[0-9A-Za-z-]*[A-Za-z-][0-9A-Za-z-]*)(?:\.(?:0|[1-9]\d*|[0-9A-Za-z-]*[A-Za-z-][0-9A-Za-z-]*))*))?(?:\+([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/

export type ManifestVersions = {
  'package.json': string
  'src-tauri/tauri.conf.json': string
  'src-tauri/Cargo.toml': string
}

export function isValidSemver(version: string): boolean {
  return semverPattern.test(version)
}

export function parseTagArgument(args: string[]): string | undefined {
  let tag: string | undefined
  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index]
    if (argument === undefined) continue
    if (argument === '--tag') {
      const value = args[index + 1]
      if (!value || value.startsWith('--')) {
        throw new Error('A opção --tag exige uma versão, por exemplo v0.1.0.')
      }
      if (tag !== undefined)
        throw new Error('A opção --tag foi informada mais de uma vez.')
      tag = value
      index += 1
    } else if (argument.startsWith('--tag=')) {
      const value = argument.slice('--tag='.length)
      if (!value) throw new Error('A opção --tag exige uma versão.')
      if (tag !== undefined)
        throw new Error('A opção --tag foi informada mais de uma vez.')
      tag = value
    } else {
      throw new Error(`Argumento não reconhecido: ${argument}`)
    }
  }
  return tag
}

export function readCargoPackageVersion(contents: string): string {
  let inPackageSection = false
  for (const line of contents.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
      inPackageSection = trimmed === '[package]'
      continue
    }
    if (!inPackageSection) continue
    const match = trimmed.match(/^version\s*=\s*"([^"]+)"\s*(?:#.*)?$/)
    if (match?.[1]) return match[1]
  }
  throw new Error(
    'src-tauri/Cargo.toml: versão não encontrada na seção [package].',
  )
}

export function validateVersions(
  versions: ManifestVersions,
  tag?: string,
): string[] {
  const errors: string[] = []
  for (const [file, version] of Object.entries(versions)) {
    if (!isValidSemver(version)) {
      errors.push(`${file}: versão semver inválida "${version}".`)
    }
  }

  const uniqueVersions = new Set(Object.values(versions))
  if (uniqueVersions.size > 1) {
    errors.push(
      `Versões divergentes: ${Object.entries(versions)
        .map(([file, version]) => `${file}=${version}`)
        .join(', ')}.`,
    )
  }

  if (tag !== undefined) {
    if (!tag.startsWith('v')) {
      errors.push(`Tag inválida "${tag}": a tag deve começar com "v".`)
    } else {
      const tagVersion = tag.slice(1)
      if (!isValidSemver(tagVersion)) {
        errors.push(
          `Tag inválida "${tag}": use v seguido de uma versão semver válida.`,
        )
      } else if (uniqueVersions.size === 1 && !uniqueVersions.has(tagVersion)) {
        errors.push(
          `Tag ${tag} diverge da versão dos manifestos (${[...uniqueVersions][0]}).`,
        )
      }
    }
  }
  return errors
}

export async function readManifestVersions(
  root: string,
): Promise<ManifestVersions> {
  const packageJson = JSON.parse(
    await readFile(path.join(root, 'package.json'), 'utf8'),
  ) as { version?: unknown }
  const tauriConfig = JSON.parse(
    await readFile(path.join(root, 'src-tauri/tauri.conf.json'), 'utf8'),
  ) as { version?: unknown }
  const cargoToml = await readFile(
    path.join(root, 'src-tauri/Cargo.toml'),
    'utf8',
  )
  if (typeof packageJson.version !== 'string') {
    throw new Error('package.json: campo version ausente ou inválido.')
  }
  if (typeof tauriConfig.version !== 'string') {
    throw new Error(
      'src-tauri/tauri.conf.json: campo version ausente ou inválido.',
    )
  }
  return {
    'package.json': packageJson.version,
    'src-tauri/tauri.conf.json': tauriConfig.version,
    'src-tauri/Cargo.toml': readCargoPackageVersion(cargoToml),
  }
}

async function main() {
  try {
    const tag = parseTagArgument(process.argv.slice(2))
    const versions = await readManifestVersions(process.cwd())
    const errors = validateVersions(versions, tag)
    if (errors.length > 0) {
      for (const error of errors) console.error(`- ${error}`)
      process.exitCode = 1
      return
    }
    console.log(
      `Versão ${versions['package.json']} consistente nos três manifestos${tag ? ` e na tag ${tag}` : ''}.`,
    )
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error))
    process.exitCode = 1
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
  await main()
}
