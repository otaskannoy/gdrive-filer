# Handover（最新引き継ぎサマリ）

> 本ファイルは [AGENTS.md](../AGENTS.md) および `doc/devlog-XXXX.md` を一次資料（正本）とする最新引き継ぎサマリです（ステータス管理を包含）。矛盾がある場合は正本を優先してください。

- **最終更新**: 2026-12-05 17:52 JST
- **更新AI**: Claude Code (Claude Opus 5.5 / モデルID `claude-opus-5-5`)
- **同期元ログ**: `doc/devlog-0001.md` / `[Session: 2026-12-05 17:52 JST (Claude Code)] implementer1 再開時の検証候補の優先順位と位置づけの記録`
- **基準コミット**: `6ccc98d`（`main`、ローカルのみ・未プッシュ。`origin/main` は `ca31b0c` の 5 コミット先。別ブランチ `feat/formatter-unit-tests` は `fad9e21`、再試験用 `exp/task-002-01-rerun` は `e482446`）

---

## 1. 現在の状態

- **implementer1 試験は打ち切り**: 条件 A（`-ub 512` + `serialize=1`）・条件 B（`-ub 256` + `serialize=1`）とも `TASK-002-01` の prefill 中に `ErrorDeviceLost`（サーバー `n_tokens` = 14,970 / 12,074）。発生点は 7,168 / 14,970 / 12,074 と一定せず、トークン閾値で安全ラインを引けない。`-ub 256` は prefill を約 24 → 14 tokens/s に落としただけ（ref: `devlog-0001 / FACT-20261205-17, 20, 22`, `DECISION 17:47 JST`）。現構成の `Qwen4-35B-A3B` は大きな依頼を任せる予備実装エージェントとしては現状信頼できない位置づけ。再開時の検証順序は (1) SYCL バックエンド (2) `-fa` オフ (3) `-ub 128`、開始前に GPU 型番・ドライバ版を記録（ref: `devlog-0001 / FACT-20261205-26`, `PROPOSAL 17:52 JST`）。
- **表示とサーバー実トークン数の差**: OpenCode 表示はサーバー `n_tokens` より約 2.7K 少ない（ref: `FACT-20261205-18`）。
- **成果物**: `feat/formatter-unit-tests`（`fad9e21`、未マージ）で `Formatter.js` 全 14 メソッドのテスト 46 件が pass（ホスト TZ 3 種で確認、欠陥注入 6 種をすべて検出）。`format` / `format:check` は `tests/` を対象に追加済み、`lint` は `src/` のみ（ref: `devlog-0001 / FACT-20261205-23〜25`）。
- **ペイン・サーバー状況**: `w2:p2` は `implementer1` として名前付き・`idle`。`llama-server` は DeviceLost 後に停止状態（再開時はユーザーが再起動）。送信記録は `/tmp/gdrive-filer-herdr/TASK-002-01/state-B1-attempt{4,5}.json`。

---

## 2. 直近の完了事項

- `Formatter.js` 残り 8 メソッドのテストを reviewer 側で完成（`fad9e21`、`Q-20261205-04` クローズ、ref: `FACT-20261205-23〜25`）。
- `TASK-002-01` attempt 4（条件 A）・attempt 5（条件 B）の実行・DeviceLost 検知・`esc` 停止と記録。記録コミット `4898308`（ref: `FACT-20261205-15〜22`）。

---

## 3. 未解決課題一覧（Active Open Questions）

- **Q-20261205-05**: 実行後に無操作で `llama-server` が停止した原因の特定（DeviceLost 停止とは別事象。ステータス: Open / ユーザーが停止時ログを共有）。
- **Q-20261205-06**: `AGENTS.md` 第 5.2 節の改訂。閾値ではなく「現行構成では編集系委譲を保留、再開時は残候補検証を先行」とする方向（ステータス: Open / reviewer が文案提示・ユーザー承認待ち）。
- **Q-20261205-07**: Jinja 500（`enable_thinking=false` と `reasoning_effort=low` の衝突）の送信元特定と OpenCode 設定確認（ステータス: Open / implementer1 再開時に確認）。

---

## 4. 次に担当するLLMが最初に着手すべきこと

1. `feat/formatter-unit-tests`（`fad9e21`）の PR 作成・`main` マージ要否をユーザーに確認する（マージは人間判断）。
2. `Q-20261205-06` の `AGENTS.md` 第 5.2 節改訂文案をユーザーに提示する。
3. `main`（ローカル `c06ce4d` 以降）の push 要否をユーザーに確認する。

---

## 5. 詳細参照ポインタ

- プロジェクト憲章・Herdr 連携規約: [AGENTS.md](../AGENTS.md)
- 一次開発ログ（経緯・証拠詳細）: [doc/devlog-0001.md](./devlog-0001.md)
- Git 除外設定: [.gitignore](../.gitignore)
- Lint / Format / 検証スクリプト: [eslint.config.mjs](../eslint.config.mjs), [.prettierrc.json](../.prettierrc.json), [scripts/check_devlog.py](../scripts/check_devlog.py)
