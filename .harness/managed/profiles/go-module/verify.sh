#!/bin/sh
set -eu

if command -v go >/dev/null 2>&1 && [ -f go.mod ]; then
  echo "==> go test ./..."
  go test ./...
else
  echo "警告: go.mod または go command が見つからないため go test を skip します。" >&2
fi
