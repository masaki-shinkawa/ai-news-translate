#!/bin/sh
set -eu

ran=0
if command -v composer >/dev/null 2>&1; then
  echo "==> composer validate --strict"
  composer validate --strict
  ran=1
else
  echo "警告: composer が見つからないため composer validate を skip します。" >&2
fi

if [ -f artisan ]; then
  echo "==> php artisan test"
  php artisan test
  ran=1
fi

if [ -x vendor/bin/pint ]; then
  echo "==> vendor/bin/pint --test"
  vendor/bin/pint --test
  ran=1
fi

if [ "$ran" -eq 0 ]; then
  echo "警告: composer / artisan / pint による標準チェックを実行できませんでした。" >&2
fi
