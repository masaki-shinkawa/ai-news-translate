#!/usr/bin/env python3
from __future__ import annotations

import hashlib
import json
import re
import subprocess
import sys
from pathlib import Path


BEGIN_MANAGED = "<!-- HARNESS:BEGIN MANAGED -->"
END_MANAGED = "<!-- HARNESS:END MANAGED -->"


def warn(message: str) -> int:
    print(f"警告: {message}", file=sys.stderr)
    return 0


def git_root() -> Path | None:
    try:
        out = subprocess.check_output(["git", "rev-parse", "--show-toplevel"], text=True, stderr=subprocess.DEVNULL)
        return Path(out.strip())
    except Exception:
        return None


def sha256_lf(text: str) -> str:
    return hashlib.sha256(text.replace("\r\n", "\n").replace("\r", "\n").encode("utf-8")).hexdigest()


def file_hash(path: Path) -> str:
    return sha256_lf(path.read_text(encoding="utf-8"))


def managed_block_hash(path: Path) -> str:
    text = path.read_text(encoding="utf-8")
    pattern = re.escape(BEGIN_MANAGED) + r"(.*?)" + re.escape(END_MANAGED)
    match = re.search(pattern, text, flags=re.S)
    if not match:
        raise ValueError("Managed Block が見つかりません")
    return sha256_lf(match.group(1))


def canonical_hash(entry: object) -> str:
    data = json.dumps(entry, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    return sha256_lf(data)


def load_hook_entries(root: Path) -> dict[tuple[str, str], object]:
    hooks_path = root / ".codex/hooks.json"
    data = json.loads(hooks_path.read_text(encoding="utf-8"))
    result: dict[tuple[str, str], object] = {}
    hooks = data.get("hooks", {}) if isinstance(data, dict) else {}
    for event, entries in hooks.items():
        if not isinstance(entries, list):
            continue
        for entry in entries:
            command = extract_command(entry)
            if command and ".codex/hooks/harness/" in command:
                command_path = command_path_from_command(command)
                result[(str(event), command_path)] = entry
    return result


def extract_command(entry: object) -> str | None:
    if not isinstance(entry, dict):
        return None
    command = entry.get("command")
    if isinstance(command, str):
        return command
    hooks = entry.get("hooks")
    if isinstance(hooks, list):
        for hook in hooks:
            if isinstance(hook, dict) and isinstance(hook.get("command"), str):
                return hook["command"]
    return None


def command_path_from_command(command: str) -> str:
    match = re.search(r"(\.codex/hooks/harness/[^\s'\"]+)", command)
    return match.group(1) if match else command


def add_problem(problems: list[str], label: str, message: str) -> None:
    problems.append(message if label == "." else f"{label}: {message}")


def check_manifest(installed_root: Path, manifest: dict[str, object], problems: list[str], label: str) -> None:
    for item in manifest.get("managedFiles", []):
        if not isinstance(item, dict):
            add_problem(problems, label, "Managed File check failed: manifest item is not an object")
            continue
        path = installed_root / str(item.get("path", ""))
        try:
            actual = file_hash(path)
            if actual != item["sha256"]:
                add_problem(problems, label, f"Managed File drift: {item['path']}")
        except Exception as exc:
            add_problem(problems, label, f"Managed File check failed: {item.get('path')}: {exc}")

    for item in manifest.get("managedBlocks", []):
        if not isinstance(item, dict):
            add_problem(problems, label, "Managed Block check failed: manifest item is not an object")
            continue
        path = installed_root / str(item.get("path", ""))
        try:
            actual = managed_block_hash(path)
            if actual != item["sha256"]:
                add_problem(problems, label, f"Managed Block drift: {item['path']}:{item.get('name', 'MANAGED')}")
        except Exception as exc:
            add_problem(problems, label, f"Managed Block check failed: {item.get('path')}: {exc}")

    if manifest.get("managedHookEntries"):
        try:
            entries = load_hook_entries(installed_root)
            for item in manifest.get("managedHookEntries", []):
                if not isinstance(item, dict):
                    add_problem(problems, label, "Harness-owned Hook Entry check failed: manifest item is not an object")
                    continue
                key = (item["event"], item["commandPath"])
                entry = entries.get(key)
                if entry is None:
                    add_problem(problems, label, f"Harness-owned Hook Entry missing: {item['event']} {item['commandPath']}")
                elif canonical_hash(entry) != item["sha256"]:
                    add_problem(problems, label, f"Harness-owned Hook Entry drift: {item['event']} {item['commandPath']}")
        except json.JSONDecodeError:
            add_problem(problems, label, ".codex/hooks.json is invalid JSON")
        except Exception as exc:
            add_problem(problems, label, f"Harness-owned Hook Entry check failed: {exc}")


def check_tree(root: Path, manifest: dict[str, object], problems: list[str]) -> None:
    check_manifest(root, manifest, problems, ".")
    if manifest.get("harnessKind") != "monorepo-root":
        return
    workspaces = manifest.get("workspaces", [])
    if not isinstance(workspaces, list):
        add_problem(problems, ".", "workspace drift check failed: manifest workspaces is not an array")
        return
    for rel in workspaces:
        label = str(rel)
        manifest_path = root / label / ".harness/managed/manifest.json"
        try:
            workspace_manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        except Exception as exc:
            add_problem(problems, label, f"manifest を読めません: {exc}")
            continue
        if not isinstance(workspace_manifest, dict):
            add_problem(problems, label, "manifest は JSON object である必要があります。")
            continue
        check_manifest(root / label, workspace_manifest, problems, label)


def main() -> int:
    if sys.version_info < (3, 11):
        return warn("hook は Python 3.11 以上を推奨します。drift check をスキップします。")
    root = git_root()
    if root is None:
        return warn("Git root を検出できないため drift check をスキップします。")
    manifest_path = root / ".harness/managed/manifest.json"
    if not manifest_path.exists():
        return 0
    try:
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    except Exception as exc:
        return warn(f"manifest を読めません: {exc}")
    if not isinstance(manifest, dict):
        return warn("manifest は JSON object である必要があります。")

    problems: list[str] = []
    check_tree(root, manifest, problems)

    for problem in problems:
        warn(problem)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
