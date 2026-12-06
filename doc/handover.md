# Handover（最新引き継ぎサマリ）

> 本ファイルは [AGENTS.md](../AGENTS.md) および `doc/devlog-XXXX.md` を一次資料（正本）とする最新引き継ぎサマリです（ステータス管理を包含）。矛盾がある場合は正本を優先してください。

- **最終更新**: 2026-12-06 17:43 JST
- **更新AI**: Antigravity (Gemini 4 Neon (High))
- **同期元ログ**: `doc/devlog-0001.md` / `[Session: 2026-12-06 17:43 JST (Antigravity)] FMV 二重対策環境での TASK-002-01-FMV（attempt 7相当）82分タイムアウト・Compaction再帰の記録`
- **基準コミット**: `3f2a995`（`main` はローカル先行 1 コミット、`origin/main` は `a58ee41`。実験ブランチ `exp/task-002-01-rerun` は `9e52082`）

---

## 1. 現在の状態

- **プロダクト状況**: 重複警告マーク（#14）・記帳明細通知（#13）・JST 統一（PR #17）・書類タイトル付きリネーム（PR #19）・通知メールのレシートフォルダリンク（PR #20）は `main`・GAS・実機確認まで完了。
- **テスト基盤**: `tests/formatter.test.js` で `Formatter.js` 全 14 メソッドを網羅（46 件、`npm test` で実行）。シート TZ ≠ スクリプト TZ の異常系を含み、ホスト TZ 3 種で pass、欠陥注入 6 種をすべて検出。`format` / `format:check` / `lint` はいずれも `tests/` を対象に含む（ref: `devlog-0001 / FACT-20261205-23〜25, 27〜28`）。
- **implementer1（ローカル LLM）**:
  - FMV 側（`FMV-WU2-K3` / Intel Arc 140T / Vulkan `b12977`）は Intel ドライバ `32.0.101.9175` ＋ `GGML_VK_MAX_NODES_PER_SUBMIT=1`（`serialize` off）の二重対策を採用。`SMOKE-20261206-01` は `4.7 tok/s`（23 分 27 秒）で完走（ref: `FACT-20261206-01〜07`）。続く編集系 `TASK-002-01-FMV`（`e482446` ベース、`/new` 済み）では **83 分間 `ErrorDeviceLost` 0 回** で安定稼働したが、初回 `edit` の `oldString` 不一致→再読込→`Compaction`（`20.2K in`）再帰と生成速度（`3.8 tok/s`）により 82 分経過後もディスク未書込でタイムアウト・中断（ref: `FACT-20261206-09〜11`）。[AGENTS.md](../AGENTS.md) 第 5.2 節の編集系再開可否・次方針はユーザー判断待ち（`Q-20261206-01`）。
  - Ryzen 7 PC の CUDA 構成では `TASK-002-01` を 1 回完走済み（31 分 21 秒、`16.7 tok/s`、実験ブランチ `9e52082` に保存のみ）（ref: `devlog-0001 / FACT-20261205-29〜32`, `Q-20261205-08`）。
  - `w2:p2` の名前はたびたび外れるため、送信前に `herdr agent rename w2:p2 implementer1` で確認する。また Qwen4 使用時は**タスク切替ごとに必ず `/new` を実行する**（ref: `FACT-20261206-08`）。
- **バックログ（Open Issues）**: 将来スケール課題の `#5` のみ。

---

## 2. 直近の完了事項

- FMV 二重対策環境で `TASK-002-01-FMV` を試験（83 分無停止・`ErrorDeviceLost` 0 回を確認、Compaction 再帰でタイムアウト中断・原因回収・クリーンアップ完了）（ref: `FACT-20261206-09〜11`）。
- Qwen4 のタスク切替ごと `/new` 必須ルールを [AGENTS.md](../AGENTS.md) 第 5.2・5.3 節へ明文化し、`main`（`3f2a995`）へコミット（ref: `FACT-20261206-08`）。
- `feat/formatter-unit-tests` を `main` へ直接マージ（`a5744b5`、ユーザー指示）（ref: `FACT-20261205-27`）。

---

## 3. 未解決課題一覧（Active Open Questions）

- **Q-20261206-01**: FMV 二重対策環境での編集系運用方針と [AGENTS.md](../AGENTS.md) 第 5.2 節改訂（83 分無停止は確認済み。4 グループ一括は Compaction 再帰で未完了のため、極小分割再試験 / Ryzen CUDA へ編集集約 / `-MaxNodesPerSubmit 0` 比較のユーザー判断待ち）。
- **Q-20261205-05**: 実行後に無操作で `llama-server` が停止した原因の特定（DeviceLost 停止とは別事象。ステータス: Open / ユーザーが停止時ログを共有）。
- **Q-20261205-08**: Ryzen 7 PC（CUDA）構成の `AGENTS.md` 反映可否（ステータス: Open / ユーザーから起動オプション・GPU・ドライバ版・サーバーログを受領して記録、必要に応じ再現確認）。
- **Q-20261205-07**: Jinja 500（`enable_thinking=false` と `reasoning_effort=low` の衝突）の送信元特定と OpenCode 設定確認（ステータス: Open / implementer1 再開時に確認）。

---

## 4. 次に担当するLLMが最初に着手すべきこと

1. `Q-20261206-01` について、ユーザーの判断（極小 1〜2 グループ編集の再試験 / 編集系は Ryzen CUDA 運用 / FMV `-MaxNodesPerSubmit 0` 比較）を受け、`AGENTS.md` 第 5.2 節を実態に合わせて更新する。
2. `main`（`origin/main` より先行）の push 要否と `Q-20261205-08` の Ryzen（CUDA）構成情報をユーザーに確認する。

---

## 5. 詳細参照ポインタ

- プロジェクト憲章・Herdr 連携規約: [AGENTS.md](../AGENTS.md)
- 一次開発ログ（経緯・証拠詳細）: [doc/devlog-0001.md](./devlog-0001.md)
- テスト: [tests/formatter.test.js](../tests/formatter.test.js)
- Lint / Format / 検証スクリプト: [eslint.config.mjs](../eslint.config.mjs), [.prettierrc.json](../.prettierrc.json), [scripts/check_devlog.py](../scripts/check_devlog.py)
