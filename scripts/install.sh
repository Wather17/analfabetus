#!/usr/bin/env sh
set -eu

APP_NAME=analfabetus
REPOSITORY=Wather17/analfabetus
DEFAULT_RELEASES_BASE="https://github.com/$REPOSITORY/releases"
RELEASES_BASE=${ANALFABETUS_RELEASES_BASE:-$DEFAULT_RELEASES_BASE}
CHECK_ONLY=0
TEMP_DIR=

usage() {
  cat <<'EOF'
Uso: install.sh [--help | --check]

Instala ou atualiza o Analfabetus pelo pacote .deb Linux x86_64.

Opções:
  --help    mostra esta ajuda
  --check   compara a versão instalada com a release mais recente, sem instalar

Variáveis:
  VERSION=vX.Y.Z  instala uma versão específica
  FORCE=1         reinstala mesmo quando a versão já está atualizada
  DRY_RUN=1       baixa e verifica o pacote, sem instalar
EOF
}

fail() {
  printf 'Erro: %s\n' "$*" >&2
  exit 1
}

need_command() {
  command -v "$1" >/dev/null 2>&1 || fail "comando obrigatório não encontrado: $1"
}

valid_version() {
  printf '%s\n' "$1" |
    grep -Eq '^v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)(-((0|[1-9][0-9]*|[0-9A-Za-z-]*[A-Za-z-][0-9A-Za-z-]*)(\.(0|[1-9][0-9]*|[0-9A-Za-z-]*[A-Za-z-][0-9A-Za-z-]*))*))?(\+[0-9A-Za-z-]+(\.[0-9A-Za-z-]+)*)?$'
}

cleanup() {
  if [ -n "$TEMP_DIR" ]; then
    rm -rf "$TEMP_DIR"
  fi
}

installed_version() {
  installed_info=$(dpkg-query -W -f='${Status}\t${Version}\n' "$APP_NAME" 2>/dev/null) || return 0
  printf '%s\n' "$installed_info" |
    awk -F '\t' '$1 == "install ok installed" { print $2; exit }'
}

resolve_version() {
  if [ -n "${VERSION:-}" ]; then
    valid_version "$VERSION" || fail "VERSION inválida: use vX.Y.Z ou uma prerelease semver válida."
    printf '%s\n' "$VERSION"
    return
  fi

  latest_url=$(
    curl -fsSL --proto-redir "$CURL_REDIRECT_PROTOCOLS" \
      -o /dev/null -w '%{url_effective}' "$RELEASES_BASE/latest"
  ) ||
    fail 'não foi possível consultar a release mais recente.'
  latest_url=${latest_url%%\?*}
  latest_tag=${latest_url##*/}
  valid_version "$latest_tag" ||
    fail "o redirecionamento da release mais recente não apontou para uma tag semver v* válida."
  printf '%s\n' "$latest_tag"
}

install_package() {
  if [ "$(id -u)" -eq 0 ]; then
    apt-get install -y -- "./$1"
  else
    sudo apt-get install -y -- "./$1"
  fi
}

case ${1:-} in
  --help)
    [ "$#" -eq 1 ] || fail 'use --help sem outros argumentos.'
    usage
    exit 0
    ;;
  --check)
    [ "$#" -eq 1 ] || fail 'use --check sem outros argumentos.'
    CHECK_ONLY=1
    ;;
  '')
    ;;
  *)
    fail "opção desconhecida: $1 (use --help para ver as opções)."
    ;;
esac

case "$RELEASES_BASE" in
  https://*) CURL_REDIRECT_PROTOCOLS='=https' ;;
  http://localhost|http://localhost:*|http://127.0.0.1|http://127.0.0.1:*)
    CURL_REDIRECT_PROTOCOLS='=http'
    ;;
  *)
    fail 'ANALFABETUS_RELEASES_BASE deve usar HTTPS (HTTP só é permitido em localhost/127.0.0.1).'
    ;;
esac
case "$RELEASES_BASE" in
  */) RELEASES_BASE=${RELEASES_BASE%/} ;;
esac

need_command uname
need_command curl
need_command dpkg-query

if [ "$(uname -s)" != Linux ]; then
  fail 'este instalador funciona somente em Linux.'
fi
case $(uname -m) in
  x86_64) ARCH=amd64 ;;
  *) fail "arquitetura não suportada: $(uname -m) (somente x86_64).";;
esac

if [ "$CHECK_ONLY" -eq 0 ]; then
  need_command sha256sum
  if [ "${DRY_RUN:-0}" != 1 ]; then
    need_command apt-get
    if [ "$(id -u)" -ne 0 ]; then
      need_command sudo
    fi
  fi
fi

trap cleanup 0
trap 'exit 1' HUP INT TERM

tag=$(resolve_version)
target_version=${tag#v}
current_version=$(installed_version || true)

if [ "$CHECK_ONLY" -eq 1 ]; then
  if [ -n "$current_version" ] && [ "$current_version" = "$target_version" ]; then
    printf 'Analfabetus já está atualizado (%s).\n' "$target_version"
  elif [ -n "$current_version" ]; then
    printf 'Atualização disponível: instalada %s, release %s.\n' "$current_version" "$target_version"
  else
    printf 'Analfabetus não está instalado. Release mais recente: %s.\n' "$target_version"
  fi
  exit 0
fi

if [ -n "$current_version" ] &&
  [ "$current_version" = "$target_version" ] &&
  [ "${FORCE:-0}" != 1 ]; then
  printf 'Analfabetus já está atualizado (%s); nada a fazer.\n' "$target_version"
  exit 0
fi

TEMP_DIR=$(mktemp -d "${TMPDIR:-/tmp}/analfabetus-install.XXXXXX") ||
  fail 'não foi possível criar um diretório temporário.'
checksum_url="$RELEASES_BASE/download/$tag/SHA256SUMS.txt"
curl -fsSL --proto-redir "$CURL_REDIRECT_PROTOCOLS" \
  "$checksum_url" -o "$TEMP_DIR/SHA256SUMS.txt" ||
  fail "não foi possível baixar SHA256SUMS.txt para $tag."

checksum_matches="$TEMP_DIR/selected-checksum.txt"
awk -v suffix="_${ARCH}.deb" '
  {
    filename = $2
    sub(/^\*/, "", filename)
    if (length(filename) >= length(suffix) &&
        substr(filename, length(filename) - length(suffix) + 1) == suffix) {
      print
      count++
    }
  }
  END {
    if (count != 1) exit 1
  }
' "$TEMP_DIR/SHA256SUMS.txt" > "$checksum_matches" ||
  fail "SHA256SUMS.txt deve conter exatamente um pacote _${ARCH}.deb."

deb_file=$(awk 'NR == 1 { name = $2; sub(/^\*/, "", name); print name }' "$checksum_matches")
case "$deb_file" in
  ''|*/*|.*) fail 'nome de pacote inválido em SHA256SUMS.txt.' ;;
esac
curl -fsSL --proto-redir "$CURL_REDIRECT_PROTOCOLS" \
  "$RELEASES_BASE/download/$tag/$deb_file" -o "$TEMP_DIR/$deb_file" ||
  fail "não foi possível baixar o pacote $deb_file."

(
  cd "$TEMP_DIR"
  sha256sum --check "$(basename "$checksum_matches")"
) || fail 'a verificação SHA-256 do pacote falhou; nada foi instalado.'

if [ "${DRY_RUN:-0}" = 1 ]; then
  printf 'DRY_RUN: pacote %s baixado e checksum verificado; nada foi instalado.\n' "$deb_file"
  exit 0
fi

printf 'Instalando Analfabetus %s...\n' "$target_version"
install_package "$TEMP_DIR/$deb_file"
printf 'Analfabetus %s instalado/atualizado com sucesso.\n' "$target_version"
