# Setup Linux Mint 22.3

Este guia é para **desenvolvimento**. Para instalar o aplicativo pronto, sem Node ou Rust, use o [instalador Linux via curl](release.md#instalação-linux).

O Linux Mint 22.3 usa a base Ubuntu Noble (24.04), compatível com os pacotes WebKitGTK 4.1 usados pelo Tauri v2. Consulte as [notas oficiais do Mint 22.3](https://www.linuxmint.com/rel_zena.php) e os [pré-requisitos do Tauri](https://v2.tauri.app/start/prerequisites/) se a distribuição ou a versão do Tauri mudar.

## Dependências do desktop

No Terminal, instale os pacotes de sistema:

```bash
sudo apt update
sudo apt install -y \
  build-essential \
  curl \
  wget \
  file \
  libxdo-dev \
  libssl-dev \
  libayatana-appindicator3-dev \
  librsvg2-dev \
  libwebkit2gtk-4.1-dev \
  libgtk-3-dev
```

## Rust e Node.js

Instale Rust stable pelo rustup, conforme o [guia oficial de instalação](https://rust-lang.org/tools/install):

```bash
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
source "$HOME/.cargo/env"
rustup default stable
```

Instale Node.js 24 ou mais recente e npm usando o método de sua preferência. O projeto declara o requisito `node >= 24` no `package.json`.

## Baixar dependências e executar

Na raiz do clone:

```bash
npm ci
npm run dev
```

`npm run dev` inicia a interface web de desenvolvimento. Para abrir o shell nativo Tauri em modo dev, use:

```bash
npm run tauri -- dev
```

O comando nativo precisa das dependências apt acima e de Rust no `PATH`.

## Conferir o ambiente

```bash
node --version
npm --version
rustc --version
cargo --version
pkg-config --modversion webkit2gtk-4.1
```

Node deve mostrar v24 ou maior, `rustc` e `cargo` devem mostrar as versões stable instaladas e `pkg-config` deve retornar uma versão de WebKitGTK 4.1. Se o último comando disser que o pacote não foi encontrado, confira a instalação de `libwebkit2gtk-4.1-dev` antes de rodar o build Tauri.
