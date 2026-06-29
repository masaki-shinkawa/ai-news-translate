#!/bin/sh
set -eu

if ! command -v python3 >/dev/null 2>&1; then
  echo "エラー: python3 が見つかりません。Python 3.11 以上をインストールしてください。" >&2
  exit 1
fi

ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cd "$ROOT"

python3 - "$@" <<'PY'
from __future__ import annotations

import json
import os
import subprocess
import sys
from pathlib import Path


def fail(message: str) -> None:
    print(f"エラー: {message}", file=sys.stderr)
    raise SystemExit(1)


def run(cmd: list[str], cwd: Path) -> None:
    print("==> " + " ".join(cmd))
    subprocess.run(cmd, cwd=cwd, check=True)


def run_extra(root: Path) -> None:
    extra = root / ".harness/local/verify-extra.sh"
    if extra.exists():
        run(["sh", ".harness/local/verify-extra.sh"], root)


if sys.version_info < (3, 11):
    fail("Python 3.11 以上が必要です。")

root = Path.cwd()
manifest_path = root / ".harness/managed/manifest.json"
if not manifest_path.exists():
    fail(".harness/managed/manifest.json が見つかりません。Initialize を実行してください。")

with manifest_path.open(encoding="utf-8") as f:
    manifest = json.load(f)

kind = manifest.get("harnessKind")
args = sys.argv[1:]

if kind == "monorepo-root":
    workspaces = manifest.get("workspaces", [])
    if not args:
        args = ["--all"]
    if "--all" in args and len(args) > 1:
        fail("--all と workspace path は併用できません。")
    targets = workspaces if args == ["--all"] else args
    unknown = [p for p in targets if p not in workspaces]
    if unknown:
        fail("manifest に存在しない workspace path です: " + ", ".join(unknown))
    for rel in targets:
        ws = root / rel
        run(["sh", "scripts/verify.sh"], ws)
    run_extra(root)
    raise SystemExit(0)

if args:
    fail("single/workspace verify は引数を受け取りません。")

local_profile_path = root / ".harness/local/profile"
if local_profile_path.exists():
    profile = local_profile_path.read_text(encoding="utf-8").strip()
    managed = manifest.get("managedProfile")
    if managed and profile != managed:
        print(f"警告: Local Profile '{profile}' が Managed Profile '{managed}' より優先されます。", file=sys.stderr)
else:
    profile = manifest.get("managedProfile")

if not profile:
    fail("有効 Profile を解決できません。")

profile_dir = root / ".harness/managed/profiles" / profile
profile_verify = profile_dir / "verify.sh"
if not profile_verify.exists():
    available_root = root / ".harness/managed/profiles"
    available = sorted(p.name for p in available_root.iterdir() if p.is_dir()) if available_root.exists() else []
    fail(f"Profile '{profile}' が存在しません。利用可能: {', '.join(available)}")

run(["sh", str(profile_verify.relative_to(root))], root)
run_extra(root)
PY
