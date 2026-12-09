# Handover（最新引き継ぎサマリ）

> 本ファイルは [AGENTS.md](../AGENTS.md) および `doc/devlog-XXXX.md` を一次資料（正本）とする最新引き継ぎサマリです（ステータス管理を包含）。矛盾がある場合は正本を優先してください。

- **最終更新**: 2026-12-09 21:18 JST
- **更新AI**: Antigravity (Gemini 4 Neon (High))
- **同期元ログ**: `doc/devlog-0001.md` / `[Session: 2026-12-09 21:18 JST (Antigravity)] PR #22 レビュー指摘対応（大型PDF 1実行上限2件・.prettierignore復元）`
- **基準コミット**: `28bd084`（`main`、ローカル先行 1 コミット、`origin/main` は `f6da5c8`）。現在作業ブランチは `feat/issue-21-pdf-partial-extract`（PR #22 へレビュー対応コミット追加予定）

---

## 1. 現在の状態

- **プロダクト状況**:
  - レシートファイル名金額への「円」付与（`36887fe`）まで `main`・`origin/main`・`clasp push` 完了（GAS 実機確認待ち）（ref: `FACT-20261207-06〜09`）。
  - **Issue #21 / PR #22（大型書類 PDF 部分抽出）**: `feat/issue-21-pdf-partial-extract` でレビュー統合判定（`#issuecomment-7550616345`）のマージ条件対応まで完了。15MB〜50MB の書類 PDF を `@cantoo/pdf-lib@2.11.1`（`src/vendor/pdf-lib.min.js` 無改変同梱、SHA-256 `2294a0bb8742d8948ae2d49a60cb6a3600c0b5deae6de198e57fb368d1b79ba9`）で先頭 `3→2→1` ページ部分抽出し、`MAX_PDF_PARTIAL_FILES_PER_RUN = 2`（1 実行上限 2 件）で通常書類の飢餓を防止する（レシート経路・15MB 未満・50MB 超は従来どおり）（ref: `FACT-20261209-01〜06`）。
- **テスト基盤**: `npm test` で **59 件（18 スイート）** を実行（`tests/formatter.test.js` 48 件＋`tests/pdf-partial-extract.test.js` 11 件、厳格 GAS V8 相当 `vm` 環境上の実 `@cantoo/pdf-lib` 検証および飢餓防止テスト含む）。`.prettierignore` は従来 3 行＋ `src/vendor/` の 4 行構成（ref: `FACT-20261209-02〜06`）。
- **implementer1（ローカル LLM）**:
  - FMV 側（Intel Arc / Vulkan `b12977`, `n_ctx=65536`, `GGML_VK_DISABLE_COOPMAT=1`）で `nps` 既定比較ベンチ完走済み（ベンチ 1: 10m 40s / `7.1 tok/s`、ベンチ 2: 20m 5s / `9.2 tok/s`、圧縮 0 回・`ErrorDeviceLost` 0 回、`exp/task-002-01-fmv-64k-nps-default` `bcd8d4f`）（ref: `FACT-20261208-01〜04`）。`w2:p2` 名前確認と**タスク切替 `/new` 必須**を厳守（ref: `FACT-20261206-08`）。
- **バックログ（Open Issues）**: `#21`（PR #22 マージ・実機確認後にクローズ予定）、`#5`（将来スケール課題）。

---

## 2. 直近の完了事項

- PR #22 レビュー指摘対応（`MAX_PDF_PARTIAL_FILES_PER_RUN = 2` 飢餓対策・`.prettierignore` 復元・飢餓防止テスト追加・ドキュメント／PR チェックリスト更新）を完了（ref: `FACT-20261209-05〜06`）。
- Issue #21（15MB 超〜50MB 以下書類 PDF 部分抽出）を `feat/issue-21-pdf-partial-extract` へ実装・PR #22 作成（ref: `FACT-20261209-01〜04`）。

---

## 3. 未解決課題一覧（Active Open Questions）

- **Q-20261205-05**: 実行後に無操作で `llama-server` が停止した原因の特定（DeviceLost 停止とは別事象。ステータス: Open / ユーザーが停止時ログを共有）。
- **Q-20261205-08**: Ryzen 7 PC（CUDA）構成の `AGENTS.md` 反映可否（ステータス: Open / ユーザーから起動オプション・GPU・ドライバ版・サーバーログを受領して記録、必要に応じ再現確認）。
- **Q-20261205-07**: Jinja 500（`enable_thinking=false` と `reasoning_effort=low` の衝突）の送信元特定と OpenCode 設定確認（ステータス: Open / implementer1 再開時に確認）。

---

## 4. 次に担当するLLMが最初に着手すべきこと

1. PR #22 の `main` マージ・`clasp push` 後、GAS 実機で「50MB 級 PDF の 6 分以内完走（時間・メモリ）」「処理不能な大型 PDF が溜まっても通常書類が処理されること」「`async` トリガー完了後のロック解放順」「レシートバッチの 15MB 以上スキップ維持」を確認し、実測結果に応じて `MAX_PDF_PARTIAL_SOURCE_BYTES` を確定した上で `#21` をクローズする。
2. `runReceiptBatch` 実機確認結果（円付きファイル名・Excel 記帳）および `Q-20261205-08` の Ryzen（CUDA）構成情報を必要に応じて記録する。

---

## 5. 詳細参照ポインタ

- プロジェクト憲章・Herdr 連携規約: [AGENTS.md](../AGENTS.md)
- 一次開発ログ（経緯・証拠詳細）: [doc/devlog-0001.md](./devlog-0001.md)
- テスト: [tests/formatter.test.js](../tests/formatter.test.js), [tests/pdf-partial-extract.test.js](../tests/pdf-partial-extract.test.js)
- Lint / Format / 検証スクリプト: [eslint.config.mjs](../eslint.config.mjs), [.prettierrc.json](../.prettierrc.json), [.prettierignore](../.prettierignore), [scripts/check_devlog.py](../scripts/check_devlog.py)
