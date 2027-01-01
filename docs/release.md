# Release e instalação Linux

O workflow `Linux Release` gera pacotes `.deb` e `.AppImage` para Linux x86_64 e um `SHA256SUMS.txt` com os nomes-base dos artefatos. O `.deb` pode ser instalado ou atualizado pelo script abaixo; o AppImage pode ser executado diretamente.

## Instalação Linux

Em Ubuntu, Debian ou Linux Mint x86_64, com `curl`, execute:

```sh
curl -fsSL https://raw.githubusercontent.com/Wather17/analfabetus/main/scripts/install.sh | sh
```

O instalador resolve a release mais recente, baixa o checksum e o `.deb`, verifica SHA-256 e então instala/atualiza com `apt-get`. Se a mesma versão já estiver instalada, não baixa o pacote nem executa `apt-get`.

Para verificar a versão disponível sem baixar pacote ou instalar:

```sh
curl -fsSL https://raw.githubusercontent.com/Wather17/analfabetus/main/scripts/install.sh | sh -s -- --check
```

Para testar download e integridade sem instalar, não é necessário `sudo`:

```sh
curl -fsSL https://raw.githubusercontent.com/Wather17/analfabetus/main/scripts/install.sh | DRY_RUN=1 sh
```

Para escolher uma versão específica ou forçar a reinstalação:

```sh
curl -fsSL https://raw.githubusercontent.com/Wather17/analfabetus/main/scripts/install.sh | VERSION=vX.Y.Z sh
curl -fsSL https://raw.githubusercontent.com/Wather17/analfabetus/main/scripts/install.sh | FORCE=1 sh
```

O instalador dá suporte a `x86_64` (pacote Debian `amd64`). Ele requer `curl`, `sha256sum`, `dpkg-query` e `apt-get` na instalação; para usuário sem root, também requer `sudo`. `--check` e `DRY_RUN=1` não executam `apt-get` nem exigem `sudo`.

Para remover o programa:

```sh
sudo apt remove analfabetus
```

A remoção do pacote não apaga o progresso do usuário. O banco SQLite é mantido na pasta de dados da aplicação, normalmente `~/.local/share/com.analfabetus.app/`.

## Publicar uma versão

1. Atualize para a mesma versão semver os campos `version` de `package.json`, `src-tauri/tauri.conf.json` e `[package].version` de `src-tauri/Cargo.toml`.
2. Confira a consistência:

   ```sh
   npm ci
   npm run release:check-version
   ```

3. Crie e envie uma tag que corresponda aos manifestos. Uma tag de prerelease, por exemplo `vX.Y.Z-rc.1`, gera uma GitHub prerelease:

   ```sh
   git tag vX.Y.Z
   git push origin vX.Y.Z
   ```

O workflow valida a tag contra os três manifestos, compila no Ubuntu 22.04 e publica `.deb`, `.AppImage` e `SHA256SUMS.txt` na GitHub Release. Se `scripts/install.sh` estiver presente no commit da tag, ele também é anexado. Para atualizar assets de uma release já existente, o workflow substitui somente assets com os mesmos nomes.

Para testar o empacotamento sem publicar release, depois que o workflow estiver na `main`, execute `Linux Release` com `dry_run=true` (padrão) em **Actions → Linux Release → Run workflow**. O resultado é um artifact `linux-release-assets` temporário, sem criar ou alterar uma GitHub Release. A opção `dry_run=false` só publica quando executada sobre uma tag `v*` válida.

## Testar o instalador localmente

Na raiz do clone, os testes usam um servidor HTTP local e comandos de sistema simulados:

```sh
sh -n scripts/install.sh
npm run test:run -- scripts/install.test.ts
```

O fluxo simula instalação, atualização, checksum e modos de consulta/dry-run; não instala pacotes no sistema.
