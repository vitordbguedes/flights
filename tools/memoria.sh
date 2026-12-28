#!/usr/bin/env bash
# A memória do agente mora em um ramo só de dados, separado do código.
#
#   tools/memoria.sh ler <arquivo> <destino>    copia do ramo; sem o ramo, não faz nada
#   tools/memoria.sh gravar <arquivo>...        grava os arquivos na raiz do ramo
set -euo pipefail

BRANCH="${FLIGHTS_DATA_BRANCH:-dados}"

fetch() {
  git fetch --quiet --depth=1 origin "refs/heads/$BRANCH:refs/remotes/origin/$BRANCH"
}

exists() {
  git ls-remote --exit-code --heads origin "$BRANCH" >/dev/null
}

read_file() {
  local name="$1" target="$2"
  if ! exists; then
    echo "sem o ramo $BRANCH: primeira execução ou vigia desligada"
    return
  fi
  fetch
  if ! git cat-file -e "origin/$BRANCH:$name" 2>/dev/null; then
    echo "$name ainda não existe no ramo $BRANCH"
    return
  fi
  mkdir -p "$(dirname "$target")"
  git show "origin/$BRANCH:$name" >"$target"
}

write_files() {
  # O índice temporário monta o commit sem tocar no código que está na pasta.
  local index parent tree commit
  index="$(mktemp -u)"
  export GIT_INDEX_FILE="$index"
  trap 'rm -f "$GIT_INDEX_FILE"' EXIT
  parent=""
  if exists; then
    fetch
    parent="$(git rev-parse "origin/$BRANCH")"
    git read-tree "$parent"
  fi
  for file in "$@"; do
    git update-index --add --cacheinfo "100644,$(git hash-object -w "$file"),$(basename "$file")"
  done
  tree="$(git write-tree)"
  if [[ -n "$parent" && "$tree" == "$(git rev-parse "$parent^{tree}")" ]]; then
    echo "nada mudou"
    return
  fi
  export GIT_AUTHOR_NAME="Vigia" GIT_AUTHOR_EMAIL="github-actions[bot]@users.noreply.github.com"
  export GIT_COMMITTER_NAME="$GIT_AUTHOR_NAME" GIT_COMMITTER_EMAIL="$GIT_AUTHOR_EMAIL"
  commit="$(git commit-tree "$tree" ${parent:+-p "$parent"} -m "Leitura de $(date -u +%Y-%m-%dT%H:%MZ)")"
  git push --quiet origin "$commit:refs/heads/$BRANCH"
}

case "${1:-}" in
  ler) read_file "$2" "$3" ;;
  gravar)
    shift
    write_files "$@"
    ;;
  *)
    grep '^#   ' "$0" >&2
    exit 2
    ;;
esac
