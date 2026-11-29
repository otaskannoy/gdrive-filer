#!/usr/bin/env python3
"""Verify AGENTS.md devlog rules, Append-Only discipline, and handover.md sync."""

from __future__ import annotations

import argparse
import re
import subprocess
import sys
from pathlib import Path

MAX_DEVLOG_BYTES = 524_288  # 512 KiB
HANDOVER_WARN_LINES = 200
HANDOVER_WARN_BYTES = 16_384

DEVLOG_NAME_RE = re.compile(r"^devlog-(\d{4})\.md$")
SESSION_HEADER_RE = re.compile(r"^## (\[Session: .+?\] .+)$", re.M)
FACT_DEF_RE = re.compile(r"^\s*[-*]\s+(?:\*\*)?\[(FACT-[A-Za-z0-9-]+)\](?:\*\*)?", re.M)
EVIDENCE_TAG_RE = re.compile(
    r"\[(FACT-[A-Za-z0-9-]+|PROPOSAL|OPEN|DECISION|CORRECTION|RESOLVED:\s*[^\]]+)\]"
)

FORBIDDEN_PLACEHOLDERS = {
    "未確認",
    "不明",
    "該当なし",
    "なし",
    "n/a",
    "none",
    "-",
    "（未確認）",
    "（不明）",
}

SECRET_PATTERNS: list[tuple[str, re.Pattern[str]]] = [
    ("Google API key", re.compile(r"AIza[0-9A-Za-z_-]{20,}")),
    ("Google OAuth access token", re.compile(r"ya29\.[0-9A-Za-z_-]+")),
    ("Private key block", re.compile(r"-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----")),
    ("GitHub personal access token", re.compile(r"gh[pousr]_[0-9A-Za-z]{20,}")),
    ("Bearer token literal", re.compile(r"Authorization:\s*Bearer\s+[A-Za-z0-9._-]{20,}")),
    ("Email address", re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")),
]


def run_git(repo_root: Path, args: list[str]) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        ["git", *args],
        cwd=repo_root,
        capture_output=True,
        text=True,
        check=False,
    )


def find_devlogs(doc_dir: Path, errors: list[str]) -> list[tuple[int, Path]]:
    found: list[tuple[int, Path]] = []
    if not doc_dir.is_dir():
        errors.append(f"doc ディレクトリが存在しません: {doc_dir}")
        return found

    for path in sorted(doc_dir.iterdir()):
        match = DEVLOG_NAME_RE.match(path.name)
        if match and path.is_file():
            found.append((int(match.group(1)), path))

    found.sort(key=lambda item: item[0])
    if not found:
        errors.append("doc/devlog-XXXX.md が1件も見つかりません。")
        return found

    for idx, (num, path) in enumerate(found, start=1):
        if num != idx:
            errors.append(
                f"devlog 連番に欠番があります: 期待 devlog-{idx:04d}.md / 実際 {path.name}"
            )
    return found


def check_append_only_git(
    repo_root: Path,
    devlogs: list[tuple[int, Path]],
    active_path: Path,
    base_ref: str,
    errors: list[str],
    infos: list[str],
) -> None:
    if run_git(repo_root, ["rev-parse", "--verify", base_ref]).returncode != 0:
        infos.append(f"Git 基準 '{base_ref}' が存在しないため Append-Only 差分チェックをスキップしました。")
        return

    for _, path in devlogs:
        rel = path.relative_to(repo_root).as_posix()
        tracked = run_git(repo_root, ["ls-files", "--error-unmatch", rel]).returncode == 0
        if not tracked:
            infos.append(f"未追跡ファイルのため Git Append-Only 差分チェック対象外: {rel}")
            continue

        diff_res = run_git(repo_root, ["diff", "-U0", base_ref, "--", rel])
        if diff_res.returncode != 0:
            errors.append(f"git diff 実行失敗 ({rel}): {diff_res.stderr.strip()}")
            continue

        diff_text = diff_res.stdout
        if not diff_text.strip():
            continue

        if path != active_path:
            errors.append(f"凍結済みログ {rel} に変更があります（過去巻への追記・編集は禁止）。")
            continue

        for line in diff_text.splitlines():
            if line.startswith("@@"):
                hunk = re.match(r"^@@ -\d+(?:,(\d+))? \+\d+(?:,\d+)? @@", line)
                old_count = int(hunk.group(1)) if hunk and hunk.group(1) is not None else 1
                if old_count > 0:
                    errors.append(
                        f"Append-Only 違反 ({rel}): 既存行の削除または編集が検出されました ({line})"
                    )
                    break


def check_placeholder(value: str) -> bool:
    return value.strip().lower() in FORBIDDEN_PLACEHOLDERS


def check_session_block(
    rel_path: str,
    header_title: str,
    block: str,
    errors: list[str],
) -> None:
    p_ai = block.find("- **担当AI**:")
    p_theme = block.find("- **議論テーマ**:")
    p_pre = block.find("- **前提確認**:")

    if p_ai < 0 or p_theme < 0 or p_pre < 0:
        errors.append(
            f"{rel_path} ({header_title}): 必須3項目ヘッダ（担当AI / 議論テーマ / 前提確認）のいずれかが欠落しています。"
        )
        return

    if not (p_ai < p_theme < p_pre):
        errors.append(
            f"{rel_path} ({header_title}): 必須3項目ヘッダの順序が不正です（担当AI → 議論テーマ → 前提確認）。"
        )
        return

    ai_val = block[p_ai:].splitlines()[0].split(":", 1)[1].strip()
    theme_val = block[p_theme:].splitlines()[0].split(":", 1)[1].strip()

    if not ai_val or check_placeholder(ai_val):
        errors.append(f"{rel_path} ({header_title}): '担当AI' が空または禁止プレースホルダです。")
    if not theme_val or check_placeholder(theme_val):
        errors.append(f"{rel_path} ({header_title}): '議論テーマ' が空または禁止プレースホルダです。")

    pre_lines = block[p_pre:].splitlines()[1:]
    bullets: list[str] = []
    for line in pre_lines:
        if not line.strip():
            break
        bullet_match = re.match(r"^\s+[-*]\s+(.+)$", line)
        if bullet_match:
            bullets.append(bullet_match.group(1).strip())
        elif line.startswith("- **"):
            break
        else:
            break

    if not bullets:
        errors.append(f"{rel_path} ({header_title}): '前提確認' の箇条書きがありません。")
    elif any(check_placeholder(item) for item in bullets):
        errors.append(
            f"{rel_path} ({header_title}): '前提確認' に禁止プレースホルダ単独の項目があります。"
        )

    if not EVIDENCE_TAG_RE.search(block):
        errors.append(
            f"{rel_path} ({header_title}): 証拠分類タグ（[FACT-...], [PROPOSAL], [OPEN], [DECISION], [CORRECTION], [RESOLVED: ...]）がありません。"
        )


def check_devlogs_content(
    repo_root: Path,
    devlogs: list[tuple[int, Path]],
    active_path: Path,
    errors: list[str],
) -> str | None:
    seen_fact_ids: dict[str, str] = {}
    last_session_tag: str | None = None

    for _, path in devlogs:
        rel = path.relative_to(repo_root).as_posix()
        raw_bytes = path.read_bytes()
        if path == active_path and len(raw_bytes) >= MAX_DEVLOG_BYTES:
            errors.append(
                f"{rel} が {len(raw_bytes)} バイト（>= 512KB）に達しています。巻末サマリーを追記して次巻へローテーションしてください。"
            )

        text = raw_bytes.decode("utf-8")
        check_secrets(rel, text, errors)

        for m_fact in FACT_DEF_RE.finditer(text):
            fact_id = m_fact.group(1)
            if fact_id in seen_fact_ids:
                errors.append(
                    f"重複した FACT ID '{fact_id}' が見つかりました（初出: {seen_fact_ids[fact_id]}, 重複: {rel}）。"
                )
            else:
                seen_fact_ids[fact_id] = rel

        sessions = list(SESSION_HEADER_RE.finditer(text))
        for idx, match in enumerate(sessions):
            start = match.end()
            end = sessions[idx + 1].start() if idx + 1 < len(sessions) else len(text)
            check_session_block(rel, match.group(1), text[start:end], errors)

        if path == active_path and sessions:
            last_session_tag = sessions[-1].group(1)

    return last_session_tag


def check_handover(
    repo_root: Path,
    handover_path: Path,
    active_path: Path,
    last_session_tag: str | None,
    errors: list[str],
    warnings: list[str],
) -> None:
    if not handover_path.is_file():
        errors.append("doc/handover.md が存在しません。")
        return

    raw_bytes = handover_path.read_bytes()
    text = raw_bytes.decode("utf-8")
    rel = handover_path.relative_to(repo_root).as_posix()
    check_secrets(rel, text, errors)

    line_count = len(text.splitlines())
    if line_count > HANDOVER_WARN_LINES:
        warnings.append(
            f"{rel} が {line_count} 行あります（目安 {HANDOVER_WARN_LINES} 行以内）。肥大化を避けるため整理を推奨します。"
        )
    if len(raw_bytes) > HANDOVER_WARN_BYTES:
        warnings.append(
            f"{rel} が {len(raw_bytes)} バイトあります（目安 {HANDOVER_WARN_BYTES} バイト以内）。整理を推奨します。"
        )

    required_keys = ["最終更新", "更新AI", "同期元ログ", "基準コミット"]
    meta: dict[str, str] = {}
    for key in required_keys:
        match = re.search(rf"^- \*\*{re.escape(key)}\*\*:\s*(.+)$", text, re.M)
        if not match:
            errors.append(f"{rel}: 必須メタ情報 '- **{key}**:' が欠落しています。")
            continue
        val = match.group(1).strip()
        if not val or check_placeholder(val):
            errors.append(f"{rel}: '- **{key}**:' が空または禁止プレースホルダです。")
        else:
            meta[key] = val

    sync_val = meta.get("同期元ログ", "")
    active_rel = active_path.relative_to(repo_root).as_posix()
    if sync_val:
        if active_rel not in sync_val:
            errors.append(
                f"{rel}: '同期元ログ' に現在の active log ({active_rel}) が記載されていません。"
            )
        if last_session_tag and last_session_tag not in sync_val:
            errors.append(
                f"{rel}: '同期元ログ' が active log の最新セッション ({last_session_tag}) と同期していません。"
            )


def check_secrets(rel_path: str, text: str, errors: list[str]) -> None:
    for label, pattern in SECRET_PATTERNS:
        if pattern.search(text):
            errors.append(f"{rel_path}: 機密情報の疑い ({label}) が検出されました。")


def main() -> int:
    parser = argparse.ArgumentParser(description="Verify gdrive-filer devlog and handover rules.")
    parser.add_argument(
        "--base",
        default="HEAD",
        help="Git revision used for Append-Only diff check (default: HEAD).",
    )
    args = parser.parse_args()

    repo_root = Path(__file__).resolve().parent.parent
    doc_dir = repo_root / "doc"
    handover_path = doc_dir / "handover.md"

    errors: list[str] = []
    warnings: list[str] = []
    infos: list[str] = []

    devlogs = find_devlogs(doc_dir, errors)
    if devlogs:
        active_path = devlogs[-1][1]
        check_append_only_git(repo_root, devlogs, active_path, args.base, errors, infos)
        last_session_tag = check_devlogs_content(repo_root, devlogs, active_path, errors)
        check_handover(repo_root, handover_path, active_path, last_session_tag, errors, warnings)

    for info in infos:
        print(f"[INFO] {info}")
    for warn in warnings:
        print(f"[WARN] {warn}")
    for err in errors:
        print(f"[ERROR] {err}", file=sys.stderr)

    if errors:
        print(f"FAILED: {len(errors)} error(s) found.", file=sys.stderr)
        return 1

    print(
        f"PASS: checked {len(devlogs)} devlog file(s) and doc/handover.md (0 errors, {len(warnings)} warning(s))."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
