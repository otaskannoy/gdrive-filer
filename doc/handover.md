# Handover（最新引き継ぎサマリ）

> 本ファイルは [AGENTS.md](../AGENTS.md) および `doc/devlog-XXXX.md` を一次資料（正本）とする最新引き継ぎサマリです（ステータス管理を包含）。矛盾がある場合は正本を優先してください。

- **最終更新**: 2026-12-08 22:44 JST
- **更新AI**: Antigravity (Gemini 4 Neon (High))
- **同期元ログ**: `doc/devlog-0001.md` / `[Session: 2026-12-08 22:44 JST (Antigravity)] FMV 64K＋nps既定（GGML_VK_MAX_NODES_PER_SUBMIT未設定）構成での比較ベンチマーク`
- **基準コミット**: `f6da5c8`（`main`、`origin/main` と一致。実験ブランチ `exp/task-002-01-fmv-64k-nps-default` は `bcd8d4f`、`exp/task-002-01-fmv-64k` は `adb2a96`、`exp/task-002-01-rerun` は `9e52082`）

---

## 1. 現在の状態

- **プロダクト状況**: 重複警告マーク（#14）・記帳明細通知（#13）・JST 統一（PR #17）・書類タイトル付きリネーム（PR #19）・通知メールのレシートフォルダリンク（PR #20）は `main`・GAS・実機確認まで完了。レシートファイル名金額への「円」付与は `main` マージ（`36887fe`）・`origin/main` プッシュ・`clasp push`（9 ファイル）まで完了し、GAS 実機確認待ち（ref: `devlog-0001 / FACT-20261207-06〜09`）。
- **テスト基盤**: `tests/formatter.test.js` で `Formatter.js` 全 14 メソッドを網羅（**48 件**、`npm test` で実行）。シート TZ ≠ スクリプト TZ の異常系を含み、ホスト TZ 3 種で pass、欠陥注入 6 種をすべて検出。`format` / `format:check` / `lint` はいずれも `tests/` を対象に含む（ref: `FACT-20261205-23〜25, 27〜28`, `FACT-20261207-08`）。
- **implementer1（ローカル LLM）**:
  - FMV 側（Intel Arc / Vulkan `b12977`, `n_ctx=65536`, `GGML_VK_DISABLE_COOPMAT=1`）で `GGML_VK_MAX_NODES_PER_SUBMIT` 未設定（`nps` 既定）の比較ベンチを実施。ベンチ 1（`bb0ca11`）は **10m 40s / `7.1 tok/s` / 18.4K (28%) / 圧縮 0 回**、ベンチ 2（`e482446`→`bcd8d4f`）は **20m 5s / `9.2 tok/s` / 27.1K (41%) / 圧縮 0 回** で、`ErrorDeviceLost` 0 回・独立検証全合格（前回 `nps=1` は 13m45s / `5.4 tok/s`、20m7s / `5.5 tok/s`）（ref: `FACT-20261208-01〜04`）。`AGENTS.md` 第 5.2 節の記載は従来の `nps=1` のまま維持。
  - Ryzen 7 PC の CUDA 構成では `TASK-002-01` を 1 回完走済み（31 分 21 秒、`16.7 tok/s`、実験ブランチ `9e52082` に保存のみ）（ref: `devlog-0001 / FACT-20261205-29〜32`, `Q-20261205-08`）。
  - `w2:p2` の名前はたびたび外れるため、送信前に `herdr agent rename w2:p2 implementer1` で確認する。また Qwen4 使用時は**タスク切替ごとに必ず `/new` を実行する**（ref: `FACT-20261206-08`）。
- **バックログ（Open Issues）**: 将来スケール課題の `#5` のみ。

---

## 2. 直近の完了事項

- FMV 64K＋`nps` 既定構成での比較ベンチマーク（`SMOKE-20261208-01`・`TASK-002-01-FMV-64K-NPSDEF`）を実施・検証し、成果物を `exp/task-002-01-fmv-64k-nps-default`（`bcd8d4f`）へ保存（ref: `FACT-20261208-01〜04`）。
- レシートファイル名金額への「円」付与を `main` へマージ（`36887fe`）・`origin/main` プッシュ・`clasp push`（9 ファイル）完了（ref: `FACT-20261207-06〜09`）。

---

## 3. 未解決課題一覧（Active Open Questions）

- **Q-20261205-05**: 実行後に無操作で `llama-server` が停止した原因の特定（DeviceLost 停止とは別事象。ステータス: Open / ユーザーが停止時ログを共有）。
- **Q-20261205-08**: Ryzen 7 PC（CUDA）構成の `AGENTS.md` 反映可否（ステータス: Open / ユーザーから起動オプション・GPU・ドライバ版・サーバーログを受領して記録、必要に応じ再現確認）。
- **Q-20261205-07**: Jinja 500（`enable_thinking=false` と `reasoning_effort=low` の衝突）の送信元特定と OpenCode 設定確認（ステータス: Open / implementer1 再開時に確認）。

---

## 4. 次に担当するLLMが最初に着手すべきこと

1. FMV 64K＋`nps` 既定構成の比較結果を踏まえ、必要に応じ `AGENTS.md` 第 5.2 節の `GGML_VK_MAX_NODES_PER_SUBMIT` 記載更新や本セッション記録（`doc/devlog-0001.md`, `doc/handover.md`）のコミットを行う。
2. ユーザーによる GAS 実機（`runReceiptBatch`）での「円付きファイル名」「既存円なしファイルの非再処理」「Excel 記帳」の確認結果を記録する。
3. `Q-20261205-08` の Ryzen（CUDA）構成情報を受領・記録し、必要に応じ再現確認を行う。

---

## 5. 詳細参照ポインタ

- プロジェクト憲章・Herdr 連携規約: [AGENTS.md](../AGENTS.md)
- 一次開発ログ（経緯・証拠詳細）: [doc/devlog-0001.md](./devlog-0001.md)
- テスト: [tests/formatter.test.js](../tests/formatter.test.js)
- Lint / Format / 検証スクリプト: [eslint.config.mjs](../eslint.config.mjs), [.prettierrc.json](../.prettierrc.json), [scripts/check_devlog.py](../scripts/check_devlog.py)
