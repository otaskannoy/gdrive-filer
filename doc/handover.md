# Handover（最新引き継ぎサマリ）

> 本ファイルは [AGENTS.md](../AGENTS.md) および `doc/devlog-XXXX.md` を一次資料（正本）とする最新引き継ぎサマリです（ステータス管理を包含）。矛盾がある場合は正本を優先してください。

- **最終更新**: 2026-12-05 17:47 JST
- **更新AI**: Claude Code (Claude Opus 5.5 / モデルID `claude-opus-5-5`)
- **同期元ログ**: `doc/devlog-0001.md` / `[Session: 2026-12-05 17:47 JST (Claude Code)] 条件B（-ub 256）でのErrorDeviceLost再発と implementer1 試験打ち切り`
- **基準コミット**: `4898308`（`main`、ローカルのみ・未プッシュ。`origin/main` は `ca31b0c` の 3 コミット先。別ブランチ `feat/formatter-unit-tests` は `ae5e5e2`、再試験用 `exp/task-002-01-rerun` は `e482446`）

---

## 1. 現在の状態

- **implementer1 試験は打ち切り**: 条件 A（`-ub 512` + `serialize=1`）・条件 B（`-ub 256` + `serialize=1`）とも `TASK-002-01` の prefill 中に `ErrorDeviceLost`（サーバー `n_tokens` = 14,970 / 12,074）。発生点は 7,168 / 14,970 / 12,074 と一定せず、トークン閾値で安全ラインを引けない。`-ub 256` は prefill を約 24 → 14 tokens/s に落としただけ（ref: `devlog-0001 / FACT-20261205-17, 20, 22`, `DECISION 17:47 JST`）。再開時の残候補は `-ub 128`・`-fa` オフ・SYCL。
- **表示とサーバー実トークン数の差**: OpenCode 表示はサーバー `n_tokens` より約 2.7K 少ない（ref: `FACT-20261205-18`）。
- **成果物**: `feat/formatter-unit-tests`（`ae5e5e2`）に `tests/formatter.test.js` 計 21 件。残りメソッドのテストは reviewer（Claude Code）が実装中。`npm run format:check` は `tests/` 未対象（ref: `FACT-20261205-14`）。
- **ペイン・サーバー状況**: `w2:p2` は `implementer1` として名前付き・`idle`。`llama-server` は DeviceLost 後に停止状態（再開時はユーザーが再起動）。送信記録は `/tmp/gdrive-filer-herdr/TASK-002-01/state-B1-attempt{4,5}.json`。

---

## 2. 直近の完了事項

- `TASK-002-01` attempt 4（条件 A）・attempt 5（条件 B）の実行・DeviceLost 検知・`esc` 停止と記録。記録コミット `4898308`（ref: `FACT-20261205-15〜22`）。

---

## 3. 未解決課題一覧（Active Open Questions）

- **Q-20261205-04**: 条件 A・B 反証済み。reviewer 側で `feat/formatter-unit-tests` の残りテストを仕上げる（ステータス: Open / 実装中）。
- **Q-20261205-05**: 実行後に無操作で `llama-server` が停止した原因の特定（DeviceLost 停止とは別事象。ステータス: Open / ユーザーが停止時ログを共有）。
- **Q-20261205-06**: `AGENTS.md` 第 5.2 節の改訂。閾値ではなく「現行構成では編集系委譲を保留、再開時は残候補検証を先行」とする方向（ステータス: Open / reviewer が文案提示・ユーザー承認待ち）。
- **Q-20261205-07**: Jinja 500（`enable_thinking=false` と `reasoning_effort=low` の衝突）の送信元特定と OpenCode 設定確認（ステータス: Open / implementer1 再開時に確認）。

---

## 4. 次に担当するLLMが最初に着手すべきこと

1. `feat/formatter-unit-tests` の残りテストの完成状況を確認し、`npm test` / `npm run format:check` / `npm run lint` を通す。
2. `Q-20261205-06` の `AGENTS.md` 第 5.2 節改訂文案をユーザーに提示する。
3. `main`（ローカル `4898308` 以降）の push 要否をユーザーに確認する。

---

## 5. 詳細参照ポインタ

- プロジェクト憲章・Herdr 連携規約: [AGENTS.md](../AGENTS.md)
- 一次開発ログ（経緯・証拠詳細）: [doc/devlog-0001.md](./devlog-0001.md)
- Git 除外設定: [.gitignore](../.gitignore)
- Lint / Format / 検証スクリプト: [eslint.config.mjs](../eslint.config.mjs), [.prettierrc.json](../.prettierrc.json), [scripts/check_devlog.py](../scripts/check_devlog.py)
