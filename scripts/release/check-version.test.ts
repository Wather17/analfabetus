import { describe, expect, it } from 'vitest'
import {
  isValidSemver,
  parseTagArgument,
  readCargoPackageVersion,
  validateVersions,
  type ManifestVersions,
} from './check-version'

const matchingVersions: ManifestVersions = {
  'package.json': '0.1.0',
  'src-tauri/tauri.conf.json': '0.1.0',
  'src-tauri/Cargo.toml': '0.1.0',
}

describe('release version validation', () => {
  it('accepts matching semver versions', () => {
    expect(validateVersions(matchingVersions)).toEqual([])
  })

  it('reports each file and version when manifests diverge', () => {
    const errors = validateVersions({
      ...matchingVersions,
      'src-tauri/Cargo.toml': '0.2.0',
    })
    expect(errors.join('\n')).toContain('package.json=0.1.0')
    expect(errors.join('\n')).toContain('src-tauri/Cargo.toml=0.2.0')
  })

  it('rejects invalid semantic versions, including leading zeroes', () => {
    expect(isValidSemver('1.2.3')).toBe(true)
    expect(isValidSemver('1.2.3-beta.1')).toBe(true)
    expect(isValidSemver('01.2.3')).toBe(false)
    expect(isValidSemver('1.2')).toBe(false)
    expect(
      validateVersions({
        ...matchingVersions,
        'src-tauri/Cargo.toml': 'not-semver',
      }).join('\n'),
    ).toContain('src-tauri/Cargo.toml: versão semver inválida')
  })

  it('accepts both tag argument forms and prerelease tags', () => {
    expect(parseTagArgument(['--tag', 'v0.1.0'])).toBe('v0.1.0')
    expect(parseTagArgument(['--tag=v0.1.0-beta.1'])).toBe('v0.1.0-beta.1')
    expect(validateVersions(matchingVersions, 'v0.1.0')).toEqual([])
    expect(
      validateVersions(
        {
          ...matchingVersions,
          'package.json': '0.1.0-beta.1',
          'src-tauri/tauri.conf.json': '0.1.0-beta.1',
          'src-tauri/Cargo.toml': '0.1.0-beta.1',
        },
        'v0.1.0-beta.1',
      ),
    ).toEqual([])
  })

  it('rejects invalid, mismatched, and missing tag values', () => {
    expect(validateVersions(matchingVersions, '0.1.0').join('\n')).toContain(
      'deve começar com "v"',
    )
    expect(validateVersions(matchingVersions, 'v0.2.0').join('\n')).toContain(
      'diverge da versão dos manifestos',
    )
    expect(validateVersions(matchingVersions, 'v1.2').join('\n')).toContain(
      'semver válida',
    )
    expect(() => parseTagArgument(['--tag'])).toThrow('exige uma versão')
    expect(() => parseTagArgument(['--unknown'])).toThrow(
      'Argumento não reconhecido',
    )
  })

  it('reads only the version declared in the Cargo [package] section', () => {
    expect(
      readCargoPackageVersion(`
[package]
name = "analfabetus"
version = "0.1.0"

[dependencies]
version = "9.9.9"
`),
    ).toBe('0.1.0')
    expect(() =>
      readCargoPackageVersion('[dependencies]\nserde = "1"'),
    ).toThrow('seção [package]')
  })
})
