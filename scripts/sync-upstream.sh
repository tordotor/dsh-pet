#!/usr/bin/env bash
# Синхронизация русской ветки с upstream (PC2005-cloud/dsh-pet).
# Запускать из корня форка; при конфликтах Git остановится и покажет файлы.
set -euo pipefail

if ! git remote get-url upstream >/dev/null 2>&1; then
  git remote add upstream https://github.com/PC2005-cloud/dsh-pet.git
fi

if [[ -n "$(git status --porcelain)" ]]; then
  echo "Рабочее дерево грязное — закоммить или спрячь изменения." >&2
  exit 1
fi

git fetch upstream
echo "--- upstream/main ---"
git log --oneline -1 upstream/main
echo "--- локальные коммиты поверх ---"
git log --oneline upstream/main..HEAD | head -20
echo
echo "Запускаю rebase..."
git rebase upstream/main
echo "Готово. Проверь сборку: pnpm install && npm run bundle && npm run build:desktop-core"
