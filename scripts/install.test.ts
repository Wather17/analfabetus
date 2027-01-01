import { createHash } from 'node:crypto'
import { spawn } from 'node:child_process'
import {
  chmod,
  mkdtemp,
  mkdir,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises'
import { createServer, type Server } from 'node:http'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

const packageName = 'analfabetus_0.1.0_amd64.deb'
const packageBytes = Buffer.from('offline test Debian package')
const packageHash = createHash('sha256').update(packageBytes).digest('hex')
const temporaryDirectories: string[] = []
let server: Server
let baseUrl: string
let requestPaths: string[]
let checksumMode: 'valid' | 'missing' | 'duplicate' | 'mismatch'
let releaseTag: string
let stubsDirectory: string
let aptLog: string
let sudoLog: string

async function tempDirectory(): Promise<string> {
  const directory = await mkdtemp(
    path.join(tmpdir(), 'analfabetus-install-test-'),
  )
  temporaryDirectories.push(directory)
  return directory
}

function checksumContents(): string {
  const hash = checksumMode === 'mismatch' ? '0'.repeat(64) : packageHash
  if (checksumMode === 'missing')
    return `${'a'.repeat(64)}  Analfabetus_0.1.0_arm64.deb\n`
  const line = `${hash}  ${packageName}\n`
  return checksumMode === 'duplicate' ? `${line}${line}` : line
}

async function runInstaller(
  args: string[] = [],
  overrides: Record<string, string> = {},
): Promise<{ code: number; stdout: string; stderr: string }> {
  return await new Promise((resolve, reject) => {
    const child = spawn(path.resolve('scripts/install.sh'), args, {
      env: {
        ...process.env,
        PATH: `${stubsDirectory}${path.delimiter}${process.env.PATH ?? ''}`,
        ANALFABETUS_RELEASES_BASE: baseUrl,
        APT_LOG: aptLog,
        SUDO_LOG: sudoLog,
        ...overrides,
      },
    })
    let stdout = ''
    let stderr = ''
    child.stdout.setEncoding('utf8').on('data', (chunk: string) => {
      stdout += chunk
    })
    child.stderr.setEncoding('utf8').on('data', (chunk: string) => {
      stderr += chunk
    })
    child.on('error', reject)
    child.on('close', (code) => resolve({ code: code ?? 1, stdout, stderr }))
  })
}

async function logContents(file: string): Promise<string> {
  try {
    return await readFile(file, 'utf8')
  } catch {
    return ''
  }
}

beforeEach(async () => {
  requestPaths = []
  checksumMode = 'valid'
  releaseTag = 'v0.1.0'
  const root = await tempDirectory()
  stubsDirectory = path.join(root, 'bin')
  await mkdir(stubsDirectory)
  aptLog = path.join(root, 'apt.log')
  sudoLog = path.join(root, 'sudo.log')
  const stubs: Record<string, string> = {
    uname:
      '#!/bin/sh\ncase "$1" in -s) printf "%s\\n" "${TEST_OS:-Linux}" ;; -m) printf "%s\\n" "${TEST_ARCH:-x86_64}" ;; esac\n',
    id: '#!/bin/sh\nprintf "%s\\n" "${TEST_UID:-0}"\n',
    'dpkg-query':
      '#!/bin/sh\nif [ -n "${DPKG_VERSION:-}" ]; then printf "install ok installed\\t%s\\n" "$DPKG_VERSION"; else exit 1; fi\n',
    'apt-get':
      '#!/bin/sh\nfor last do :; done\n[ -f "$last" ] || { printf "missing deb: %s\\n" "$last" >&2; exit 1; }\nprintf "%s\\n" "$*" >> "$APT_LOG"\n',
    sudo: '#!/bin/sh\nprintf "%s\\n" "$*" >> "$SUDO_LOG"\n"$@"\n',
  }
  for (const [name, contents] of Object.entries(stubs)) {
    const file = path.join(stubsDirectory, name)
    await writeFile(file, contents)
    await chmod(file, 0o755)
  }

  server = createServer((request, response) => {
    const requestPath = request.url ?? '/'
    requestPaths.push(requestPath)
    if (requestPath === '/releases/latest') {
      response.writeHead(302, { location: `/releases/tag/${releaseTag}` })
      response.end()
      return
    }
    if (requestPath === `/releases/tag/${releaseTag}`) {
      response.writeHead(200, { 'content-type': 'text/html' })
      response.end('release page')
      return
    }
    if (requestPath === `/releases/download/${releaseTag}/SHA256SUMS.txt`) {
      response.writeHead(200, { 'content-type': 'text/plain' })
      response.end(checksumContents())
      return
    }
    if (requestPath === `/releases/download/${releaseTag}/${packageName}`) {
      response.writeHead(200, { 'content-type': 'application/octet-stream' })
      response.end(packageBytes)
      return
    }
    response.writeHead(404)
    response.end('not found')
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  if (!address || typeof address === 'string')
    throw new Error('HTTP test server did not start')
  baseUrl = `http://127.0.0.1:${address.port}/releases`
})

afterEach(async () => {
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  )
  await Promise.all(
    temporaryDirectories
      .splice(0)
      .map((directory) => rm(directory, { recursive: true, force: true })),
  )
})

describe('Linux installer', () => {
  it('installs a first package and upgrades an older installed version', async () => {
    const firstInstall = await runInstaller()
    expect(firstInstall.code).toBe(0)
    expect(firstInstall.stdout).toContain('instalado/atualizado com sucesso')
    expect(await logContents(aptLog)).toContain('install -y -- ')
    expect(await logContents(aptLog)).toContain(packageName)

    await writeFile(aptLog, '')
    const upgrade = await runInstaller([], { DPKG_VERSION: '0.0.9' })
    expect(upgrade.code).toBe(0)
    expect(upgrade.stdout).toContain('Instalando Analfabetus 0.1.0')
    expect(await logContents(aptLog)).toContain('install -y -- ')
    expect(await logContents(aptLog)).toContain(packageName)
  })

  it('honors FORCE=1 when the installed version already matches', async () => {
    const result = await runInstaller([], {
      DPKG_VERSION: '0.1.0',
      FORCE: '1',
    })
    expect(result.code).toBe(0)
    expect(await logContents(aptLog)).toContain(packageName)
  })

  it('uses sudo for installation when the user is not root', async () => {
    const result = await runInstaller([], { TEST_UID: '1000' })
    expect(result.code).toBe(0)
    expect(await logContents(sudoLog)).toContain('apt-get install -y --')
    expect(await logContents(aptLog)).toContain(packageName)
  })

  it('does not download the package or call apt-get when already current', async () => {
    const result = await runInstaller([], { DPKG_VERSION: '0.1.0' })
    expect(result.code).toBe(0)
    expect(result.stdout).toContain('já está atualizado')
    expect(requestPaths).toEqual(['/releases/latest', '/releases/tag/v0.1.0'])
    expect(await logContents(aptLog)).toBe('')
  })

  it.each([
    ['missing', 'exatamente um pacote _amd64.deb'],
    ['duplicate', 'exatamente um pacote _amd64.deb'],
    ['mismatch', 'verificação SHA-256 do pacote falhou'],
  ] as const)(
    'rejects %s checksums without installing',
    async (mode, message) => {
      checksumMode = mode
      const result = await runInstaller()
      expect(result.code).not.toBe(0)
      expect(result.stderr).toContain(message)
      expect(await logContents(aptLog)).toBe('')
    },
  )

  it('rejects unsupported operating systems, architectures, and versions clearly', async () => {
    const nonLinux = await runInstaller([], { TEST_OS: 'Darwin' })
    expect(nonLinux.code).not.toBe(0)
    expect(nonLinux.stderr).toContain('somente em Linux')

    const unsupportedArch = await runInstaller([], { TEST_ARCH: 'aarch64' })
    expect(unsupportedArch.code).not.toBe(0)
    expect(unsupportedArch.stderr).toContain('arquitetura não suportada')

    const invalidVersion = await runInstaller([], { VERSION: '0.1.0' })
    expect(invalidVersion.code).not.toBe(0)
    expect(invalidVersion.stderr).toContain('VERSION inválida')
  })

  it('--check compares versions without downloading assets or requiring sudo', async () => {
    const result = await runInstaller(['--check'], {
      DPKG_VERSION: '0.0.9',
      TEST_UID: '1000',
    })
    expect(result.code).toBe(0)
    expect(result.stdout).toContain('Atualização disponível')
    expect(requestPaths).toEqual(['/releases/latest', '/releases/tag/v0.1.0'])
    expect(await logContents(aptLog)).toBe('')
    expect(await logContents(sudoLog)).toBe('')
  })

  it('dry-run downloads and verifies the checksum without sudo or apt-get', async () => {
    const result = await runInstaller([], { DRY_RUN: '1', TEST_UID: '1000' })
    expect(result.code).toBe(0)
    expect(result.stdout).toContain('checksum verificado; nada foi instalado')
    expect(requestPaths).toContain(`/releases/download/v0.1.0/${packageName}`)
    expect(await logContents(aptLog)).toBe('')
    expect(await logContents(sudoLog)).toBe('')
  })

  it('uses a requested valid prerelease tag', async () => {
    releaseTag = 'v0.1.0-rc.1'
    const result = await runInstaller([], { VERSION: releaseTag, DRY_RUN: '1' })
    expect(result.code).toBe(0)
    expect(requestPaths).toContain(
      `/releases/download/${releaseTag}/SHA256SUMS.txt`,
    )
  })

  it('rejects non-local HTTP release overrides and unsupported arguments', async () => {
    const insecureBase = await runInstaller([], {
      ANALFABETUS_RELEASES_BASE: 'http://example.com/releases',
    })
    expect(insecureBase.code).not.toBe(0)
    expect(insecureBase.stderr).toContain('deve usar HTTPS')

    const badArgument = await runInstaller(['--unknown'])
    expect(badArgument.code).not.toBe(0)
    expect(badArgument.stderr).toContain('opção desconhecida')
  })

  it('shows help without contacting the network', async () => {
    const result = await runInstaller(['--help'])
    expect(result.code).toBe(0)
    expect(result.stdout).toContain('Uso: install.sh')
    expect(requestPaths).toEqual([])
  })
})
