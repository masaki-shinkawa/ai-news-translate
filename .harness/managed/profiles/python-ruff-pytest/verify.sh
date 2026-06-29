#!/bin/sh
set -eu

ran=0
if command -v ruff >/dev/null 2>&1; then
  echo "==> ruff check ."
  ruff check .
  ran=1
else
  echo "警告: ruff が見つからないため ruff check を skip します。" >&2
fi

if command -v pytest >/dev/null 2>&1; then
  echo "==> pytest"
  pytest
  ran=1
else
  echo "警告: pytest が見つからないため pytest を skip します。" >&2
fi

if [ "$ran" -eq 0 ]; then
  echo "警告: ruff または pytest を導入すると標準検証を実行できます。" >&2
fi
