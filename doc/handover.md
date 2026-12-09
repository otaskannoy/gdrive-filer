# Handover（最新引き継ぎサマリ）

> 本ファイルは [AGENTS.md](../AGENTS.md) および `doc/devlog-XXXX.md` を一次資料（正本）とする最新引き継ぎサマリです（ステータス管理を包含）。矛盾がある場合は正本を優先してください。

- **最終更新**: 2026-12-09 21:01 JST
- **更新AI**: Antigravity (Gemini 4 Neon (High))
- **同期元ログ**: `doc/devlog-0001.md` / `[Session: 2026-12-09 21:01 JST (Antigravity)] Issue #21: 15MB超〜50MB以下の書類PDF先頭ページ部分抽出（@cantoo/pdf-lib@2.11.1同梱）実装・検証`
- **基準コミット**: `28bd084`（`main`、ローカル先行 1 コミット、`origin/main` は `f6da5c8`）。現在作業ブランチは `feat/issue-21-pdf-partial-extract`（ローカルコミット追加予定）

---

## 1. 現在の状態

- **プロダクト状況**:
  - レシートファイル名金額への「円」付与（`36887fe`）まで `main`・`origin/main`・`clasp push` 完了（GAS 実機確認待ち）（ref: `FACT-20261207-06〜09`）。
  - **Issue #21（大型書類 PDF 部分抽出）**: `feat/issue-21-pdf-partial-extract` で実装・単体／統合テスト完了（`main` マージ・`clasp push`・GAS 実機確認待ち）。15MB〜50MB の書類 PDF を `@cantoo/pdf-lib@2.11.1`（`src/vendor/pdf-lib.min.js` 無改変同梱、SHA-256 `2294a0bb8742d8948ae2d49a60cb6a3600c0b5deae6de198e57fb368d1b79ba9`）で先頭 `3→2→1` ページ部分抽出し、`GeminiService.analyzeDocument` へ渡して元ファイルをリネームする（レシート経路・15MB 未満・50MB 超・暗号化 PDF の既存保護を維持）（ref: `FACT-20261209-01〜04`）。
- **テスト基盤**: `npm test` で **57 件（18 スイート）** を実行（`tests/formatter.test.js` 48 件＋`tests/pdf-partial-extract.test.js` 9 件、厳格 GAS V8 相当 `vm` 環境上の実 `@cantoo/pdf-lib` 検証含む）。`format:check` / `lint` は `src/vendor/` を除外して対象全体を検証（ref: `FACT-20261209-02〜04`）。
- **implementer1（ローカル LLM）**:
  - FMV 側（Intel Arc / Vulkan `b12977`, `n_ctx=65536`, `GGML_VK_DISABLE_COOPMAT=1`）で `nps` 既定比較ベンチ完走済み（ベンチ 1: 10m 40s / `7.1 tok/s`、ベンチ 2: 20m 5s / `9.2 tok/s`、圧縮 0 回・`ErrorDeviceLost` 0 回、`exp/task-002-01-fmv-64k-nps-default` `bcd8d4f`）（ref: `FACT-20261208-01〜04`）。`w2:p2` 名前確認と**タスク切替 `/new` 必須**を厳守（ref: `FACT-20261206-08`）。
- **バックログ（Open Issues）**: `#21`（実装済み・実機確認／マージ後にクローズ予定）、`#5`（将来スケール課題）。

---

## 2. 直近の完了事項

- Issue #21（15MB 超〜50MB 以下書類 PDF 部分抽出）を `feat/issue-21-pdf-partial-extract` へ実装・全 57 テスト／Lint／Format 合格・`README.md` / `AGENTS.md` 更新（ref: `FACT-20261209-01〜04`）。
- 2026-12-08 ベンチ記録を `main`（`28bd084`）へコミット（ref: `FACT-20261208-01〜04`）。

---

## 3. 未解決課題一覧（Active Open Questions）

- **Q-20261205-05**: 実行後に無操作で `llama-server` が停止した原因の特定（DeviceLost 停止とは別事象。ステータス: Open / ユーザーが停止時ログを共有）。
- **Q-20261205-08**: Ryzen 7 PC（CUDA）構成の `AGENTS.md` 反映可否（ステータス: Open / ユーザーから起動オプション・GPU・ドライバ版・サーバーログを受領して記録、必要に応じ再現確認）。
- **Q-20261205-07**: Jinja 500（`enable_thinking=false` と `reasoning_effort=low` の衝突）の送信元特定と OpenCode 設定確認（ステータス: Open / implementer1 再開時に確認）。

---

## 4. 次に担当するLLMが最初に着手すべきこと

1. ユーザーの承認を得て `feat/issue-21-pdf-partial-extract` を `main` へマージ・`origin/main` へプッシュ・`clasp push` し、GAS 実機で 15MB〜50MB の書類 PDF（通常・暗号化・50MB 超）とレシートバッチの動作確認後、Issue `#21` をクローズする。
2. `runReceiptBatch` 実機確認結果（円付きファイル名・Excel 記帳）および `Q-20261205-08` の Ryzen（CUDA）構成情報を必要に応じて記録する。

---

## 5. 詳細参照ポインタ

- プロジェクト憲章・Herdr 連携規約: [AGENTS.md](../AGENTS.md)
- 一次開発ログ（経緯・証拠詳細）: [doc/devlog-0001.md](./devlog-0001.md)
- テスト: [tests/formatter.test.js](../tests/formatter.test.js), [tests/pdf-partial-extract.test.js](../tests/pdf-partial-extract.test.js)
- Lint / Format / 検証スクリプト: [eslint.config.mjs](../eslint.config.mjs), [.prettierrc.json](../.prettierrc.json), [.prettierignore](../.prettierignore), [scripts/check_devlog.py](../scripts/check_devlog.py)
