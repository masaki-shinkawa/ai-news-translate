#!/usr/bin/env python3
from __future__ import annotations

import json
import re
import shlex
import sys


def warn(message: str) -> int:
    print(f"警告: {message}", file=sys.stderr)
    return 0


def deny(message: str) -> int:
    print(f"拒否: {message}", file=sys.stderr)
    return 1


def read_command() -> str:
    try:
        payload = json.load(sys.stdin)
    except Exception:
        return ""
    if isinstance(payload, dict):
        for key in ("command", "cmd"):
            value = payload.get(key)
            if isinstance(value, str):
                return value
        tool_input = payload.get("tool_input")
        if isinstance(tool_input, dict):
            value = tool_input.get("command")
            if isinstance(value, str):
                return value
    return ""


def shell_words(command: str) -> list[str]:
    try:
        return shlex.split(command)
    except ValueError:
        return []


def has_pipeline_to_interpreter(command: str) -> bool:
    return bool(re.search(r"\b(curl|wget)\b[^|]*\|\s*(sh|bash|zsh|python|node)\b", command))


def has_curl_subshell(command: str) -> bool:
    return bool(re.search(r"\b(bash|sh|zsh)\s+-c\s+['\"]?\$\((curl|wget)\b", command))


def sends_secret(command: str) -> bool:
    if not re.search(r"\b(curl|wget)\b", command):
        return False
    return bool(re.search(r"(@|--data-binary\s+@|--form\s+[^ ]*=@)(\.env|\.ssh/|\.aws/|\.npmrc|\.pypirc|\.netrc|\.git/config)", command))


def deny_reason(command: str) -> str | None:
    compact = " ".join(command.split())
    words = shell_words(command)

    if re.search(r"\brm\s+(-[^\s]*r[^\s]*f|-f[^\s]*r|-r[^\s]*f)\s+(/|/\*|\.?/\*|\*)\b", compact):
        return "広範囲の再帰削除は実行できません。"
    if re.search(r"\brm\s+(-[^\s]*r|-r)\s+\*", compact) or re.search(r"\brm\s+(-[^\s]*f|-f)?\s*(\*|\.?/\*)\b", compact):
        return "glob を対象にした削除は実行できません。"
    if re.search(r"\bfind\b.+\s-delete\b", compact):
        return "find -delete は実行できません。"
    if re.search(r"\brm\s+.*(\.git|\.codex|\.harness)(\s|$|/)", compact):
        return "重要ディレクトリの削除は実行できません。"
    if re.search(r"\bgit\s+reset\s+--hard\b", compact):
        return "git reset --hard は実行できません。"
    if re.search(r"\bgit\s+clean\s+-(fdx|fxd|dfx|dxf|xfd|xdf|fd)\b", compact):
        return "git clean -fd / -fdx は実行できません。"
    if re.search(r"\bchmod\s+-R\s+777\b", compact):
        return "chmod -R 777 は実行できません。"
    if re.search(r"\bchown\s+-R\b", compact):
        return "chown -R は実行できません。"
    if has_pipeline_to_interpreter(compact) or has_curl_subshell(compact):
        return "外部コードを直接 shell / runtime に流し込むコマンドは実行できません。"
    if sends_secret(compact):
        return "secret / local file を外部送信する可能性があるため実行できません。"
    if words[:2] == ["git", "clean"] and any(w in {"-fd", "-fdx"} for w in words[2:]):
        return "git clean -fd / -fdx は実行できません。"
    return None


def warning_reason(command: str) -> str | None:
    compact = " ".join(command.split())
    if re.search(r"\b(ssh|scp|rsync|nc|socat)\b", compact):
        return "外部接続または転送を含むコマンドです。必要性と送信先を確認してください。"
    if any(token in compact for token in ("; ", " && ", " || ", "`", "$(", "<(", ">(", "\n")):
        return "複雑な shell command です。意図した範囲だけに作用するか確認してください。"
    return None


def main() -> int:
    if sys.version_info < (3, 11):
        return warn("hook は Python 3.11 以上を推奨します。安全のためチェックをスキップします。")
    command = read_command()
    if not command:
        return 0
    reason = deny_reason(command)
    if reason:
        return deny(reason)
    reason = warning_reason(command)
    if reason:
        return warn(reason)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
