# Handover（最新引き継ぎサマリ）

> 本ファイルは [AGENTS.md](../AGENTS.md) および `doc/devlog-XXXX.md` を一次資料（正本）とする最新引き継ぎサマリです（ステータス管理を包含）。矛盾がある場合は正本を優先してください。

- **最終更新**: 2026-12-12 17:42 JST
- **更新AI**: Antigravity (実行モデル)
- **同期元ログ**: `doc/devlog-0001.md` / `[Session: 2026-12-12 17:42 JST (Antigravity)] 書類ファイル名金額への「円」付与`
- **基準コミット**: `1f9f252`（`main` / `origin/main` 一致、PR #22 マージ・`clasp push` 完了）。現在作業ブランチは `feat/document-filename-yen`（未コミット変更あり）

---

## 1. 現在の状態

- **プロダクト状況**:
  - PR #22（Issue #21: 15MB〜50MB 書類 PDF 部分抽出）は `main`（`1f9f252`）へマージ済み・11 ファイル `clasp push` 完了（GAS 実機確認待ち）（ref: `FACT-20261209-01〜06`, `FACT-20261212-01`）。
  - **書類リネーム金額への「円」付与**: `feat/document-filename-yen` にて `Formatter.buildUniqueFileName` を `YYYYMMDD-会社名-金額円-タイトル.拡張子` へ更新（未コミット）。`CONFIG.RENAMED_FILE_PATTERN` により既存円なし書類の後方互換を維持（ref: `FACT-20261212-02〜03`）。
- **テスト基盤**: `npm test` で **60 件（18 スイート）** を実行（`tests/formatter.test.js` 49 件＋`tests/pdf-partial-extract.test.js` 11 件、厳格 GAS V8 相当 `vm` 環境上の実 `@cantoo/pdf-lib` 検証および飢餓防止テスト含む）（ref: `FACT-20261209-02〜06`, `FACT-20261212-03`）。
- **implementer1（ローカル LLM）**:
  - FMV 側（Intel Arc / Vulkan `b12977`, `n_ctx=65536`, `GGML_VK_DISABLE_COOPMAT=1`）で `nps` 既定比較ベンチ完走済み（ベンチ 1: 10m 40s / `7.1 tok/s`、ベンチ 2: 20m 5s / `9.2 tok/s`、圧縮 0 回・`ErrorDeviceLost` 0 回、`exp/task-002-01-fmv-64k-nps-default` `bcd8d4f`）（ref: `FACT-20261208-01〜04`）。`w2:p2` 名前確認と**タスク切替 `/new` 必須**を厳守（ref: `FACT-20261206-08`）。
- **バックログ（Open Issues）**: `#21`（PR #22 マージ済み・実機確認後にクローズ予定）、`#5`（将来スケール課題）。

---

## 2. 直近の完了事項

- `feat/document-filename-yen` で書類リネームファイル名金額への「円」付与実装、単体／統合テスト更新、`README.md`・`AGENTS.md` 仕様反映、`npm test` (60/60)・`lint`・`format:check` 合格（ref: `FACT-20261212-01〜03`）。
- PR #22（Issue #21）の `main` マージ（`1f9f252`）および 11 ファイル `clasp push` を完了（ref: `FACT-20261212-01`）。

---

## 3. 未解決課題一覧（Active Open Questions）

- **Q-20261205-05**: 実行後に無操作で `llama-server` が停止した原因の特定（DeviceLost 停止とは別事象。ステータス: Open / ユーザーが停止時ログを共有）。
- **Q-20261205-08**: Ryzen 7 PC（CUDA）構成の `AGENTS.md` 反映可否（ステータス: Open / ユーザーから起動オプション・GPU・ドライバ版・サーバーログを受領して記録、必要に応じ再現確認）。
- **Q-20261205-07**: Jinja 500（`enable_thinking=false` と `reasoning_effort=low` の衝突）の送信元特定と OpenCode 設定確認（ステータス: Open / implementer1 再開時に確認）。

---

## 4. 次に担当するLLMが最初に着手すべきこと

1. ユーザー指示に応じて `feat/document-filename-yen` をコミットし、`main` マージ／`clasp push` の要否を確認・実行する。
2. GAS 実機で「`runDocumentBatch` による書類リネームへの『円』付与」「PR #22（Issue #21）の 50MB 級 PDF の 6 分以内完走・飢餓防止・`async` トリガーロック解放順・レシートバッチの 15MB 以上スキップ維持」を確認し、実測結果に応じて `MAX_PDF_PARTIAL_SOURCE_BYTES` を確定した上で `#21` をクローズする。
3. `runReceiptBatch` 実機確認結果（円付きファイル名・Excel 記帳）および `Q-20261205-08` の Ryzen（CUDA）構成情報を必要に応じて記録する。

---

## 5. 詳細参照ポインタ

- プロジェクト憲章・Herdr 連携規約: [AGENTS.md](../AGENTS.md)
- 一次開発ログ（経緯・証拠詳細）: [doc/devlog-0001.md](./devlog-0001.md)
- テスト: [tests/formatter.test.js](../tests/formatter.test.js), [tests/pdf-partial-extract.test.js](../tests/pdf-partial-extract.test.js)
- Lint / Format / 検証スクリプト: [eslint.config.mjs](../eslint.config.mjs), [.prettierrc.json](../.prettierrc.json), [.prettierignore](../.prettierignore), [scripts/check_devlog.py](../scripts/check_devlog.py)
