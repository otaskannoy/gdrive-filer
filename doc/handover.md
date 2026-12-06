# Handover（最新引き継ぎサマリ）

> 本ファイルは [AGENTS.md](../AGENTS.md) および `doc/devlog-XXXX.md` を一次資料（正本）とする最新引き継ぎサマリです（ステータス管理を包含）。矛盾がある場合は正本を優先してください。

- **最終更新**: 2026-12-06 16:08 JST
- **更新AI**: Antigravity (Gemini 4 Neon (High))
- **同期元ログ**: `doc/devlog-0001.md` / `[Session: 2026-12-06 16:08 JST (Antigravity)] Qwen4 タスク切替時の /new 必須ルールを AGENTS.md へ昇格`
- **基準コミット**: `a58ee41`（`main` は `origin/main` と同期済み。実験ブランチ `exp/task-002-01-rerun` は `9e52082`）

---

## 1. 現在の状態

- **プロダクト状況**: 重複警告マーク（#14）・記帳明細通知（#13）・JST 統一（PR #17）・書類タイトル付きリネーム（PR #19）・通知メールのレシートフォルダリンク（PR #20）は `main`・GAS・実機確認まで完了。
- **テスト基盤**: `tests/formatter.test.js` で `Formatter.js` 全 14 メソッドを網羅（46 件、`npm test` で実行）。シート TZ ≠ スクリプト TZ の異常系を含み、ホスト TZ 3 種で pass、欠陥注入 6 種をすべて検出。`format` / `format:check` / `lint` はいずれも `tests/` を対象に含む（ref: `devlog-0001 / FACT-20261205-23〜25, 27〜28`）。
- **implementer1（ローカル LLM）**:
  - FMV 側（`FMV-WU2-K3` / Intel Arc 140T / Vulkan `b12977`）の `ErrorDeviceLost` は他プロセスによる GPU 同時使用時の prefill が引き金と判明し、Intel ドライバ `32.0.101.9175` ＋ `GGML_VK_MAX_NODES_PER_SUBMIT=1`（`serialize` off、生成目安 約 4.5 tok/s）の二重対策を既定採用（ref: `devlog-0001 / FACT-20261206-05〜07`）。`SMOKE-20261206-01` は `n_prompt_tokens: 16332` を越え `4.7 tok/s`（23 分 27 秒）で停止なく完走・全項目一致（ref: `FACT-20261206-01〜04`）。[AGENTS.md](../AGENTS.md) 第 5.2 節の改訂と編集系タスク再現確認はユーザー確認待ち（`Q-20261206-01`）。
  - Ryzen 7 PC の CUDA 構成では `TASK-002-01` を 1 回完走済み（31 分 21 秒、`16.7 tok/s`、実験ブランチ `9e52082` に保存のみ）（ref: `devlog-0001 / FACT-20261205-29〜32`, `Q-20261205-08`）。
  - `w2:p2` の名前はたびたび外れるため、送信前に `herdr agent rename w2:p2 implementer1` で確認する。また Qwen4 を使用する場合は、**タスクを切り替えるたびに必ず `/new` を実行してから**新しい依頼を送信する（ref: `devlog-0001 / FACT-20261206-08`）。
- **バックログ（Open Issues）**: 将来スケール課題の `#5` のみ。

---

## 2. 直近の完了事項

- Qwen4（`implementer1`）のタスク切替ごとの `/new` 必須ルールを [AGENTS.md](../AGENTS.md) 第 5.2・5.3 節へ明文化（ref: `FACT-20261206-08`）。
- FMV 側 `implementer1` の起動設定・`ErrorDeviceLost` 検証知見（新ドライバ `32.0.101.9175` ＋ `GGML_VK_MAX_NODES_PER_SUBMIT=1`）をログへ記録（ref: `FACT-20261206-05〜07`）。
- FMV 側 `implementer1` で `SMOKE-20261206-01` を停止なく完走し、回答内容・`npm test` 46/46・`git status` クリーンを検証（ref: `FACT-20261206-01〜04`）。
- `feat/formatter-unit-tests` を `main` へ直接マージ（`a5744b5`、ユーザー指示）（ref: `FACT-20261205-27`）。
- Ryzen（CUDA）構成で `TASK-002-01` を完走。成果物は実験ブランチ `9e52082` に保存のみ（ref: `FACT-20261205-30〜31`）。

---

## 3. 未解決課題一覧（Active Open Questions）

- **Q-20261206-01**: FMV 側二重対策（`4.7 tok/s`）を踏まえた編集系小タスク再現確認と、[AGENTS.md](../AGENTS.md) 第 5.2 節（制約・タイムアウト基準見直し）の改訂要否（ステータス: Open / ユーザー確認待ち）。
- **Q-20261205-05**: 実行後に無操作で `llama-server` が停止した原因の特定（DeviceLost 停止とは別事象。ステータス: Open / ユーザーが停止時ログを共有）。
- **Q-20261205-08**: Ryzen 7 PC（CUDA）構成の `AGENTS.md` 反映可否（ステータス: Open / ユーザーから起動オプション・GPU・ドライバ版・サーバーログを受領して記録、必要に応じ再現確認）。
- **Q-20261205-07**: Jinja 500（`enable_thinking=false` と `reasoning_effort=low` の衝突）の送信元特定と OpenCode 設定確認（ステータス: Open / implementer1 再開時に確認）。

---

## 4. 次に担当するLLMが最初に着手すべきこと

1. `Q-20261206-01` について、ユーザーの承認・指示に基づき、実験ブランチでの編集系小タスク（`TASK-002-01` 相当）再現確認または [AGENTS.md](../AGENTS.md) 第 5.2 節の改訂を行う。
2. `Q-20261205-08` の Ryzen（CUDA）構成情報を受領・記録し、必要に応じ再現確認を行う。

---

## 5. 詳細参照ポインタ

- プロジェクト憲章・Herdr 連携規約: [AGENTS.md](../AGENTS.md)
- 一次開発ログ（経緯・証拠詳細）: [doc/devlog-0001.md](./devlog-0001.md)
- テスト: [tests/formatter.test.js](../tests/formatter.test.js)
- Lint / Format / 検証スクリプト: [eslint.config.mjs](../eslint.config.mjs), [.prettierrc.json](../.prettierrc.json), [scripts/check_devlog.py](../scripts/check_devlog.py)
