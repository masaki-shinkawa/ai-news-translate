#!/bin/sh
set -eu

if [ ! -f package.json ]; then
  echo "警告: package.json がないため TypeScript checks を実行できません。" >&2
  exit 0
fi

RUNNER="npm run"
if [ -f pnpm-lock.yaml ]; then
  RUNNER="pnpm run"
elif [ -f yarn.lock ]; then
  RUNNER="yarn"
fi

ran=0
for script in lint typecheck test build; do
  if python3 - "$script" <<'PY'
import json, sys
name = sys.argv[1]
with open("package.json", encoding="utf-8") as f:
    data = json.load(f)
sys.exit(0 if name in data.get("scripts", {}) else 1)
PY
  then
    echo "==> $RUNNER $script"
    $RUNNER "$script"
    ran=1
  fi
done

if [ "$ran" -eq 0 ]; then
  echo "警告: lint/typecheck/test/build scripts がありません。必要な npm scripts の追加を検討してください。" >&2
fi
