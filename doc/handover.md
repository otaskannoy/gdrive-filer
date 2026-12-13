# Handover（最新引き継ぎサマリ）

> 本ファイルは [AGENTS.md](../AGENTS.md) および `doc/devlog-XXXX.md` を一次資料（正本）とする最新引き継ぎサマリです（ステータス管理を包含）。矛盾がある場合は正本を優先してください。

- **最終更新**: 2026-12-13 17:18 JST
- **更新AI**: Antigravity (プランニング・レビュー・統合検証)
- **同期元ログ**: `doc/devlog-0001.md` / `[Session: 2026-12-13 17:18 JST (Antigravity)] Issue #28 実装（店舗・会社名表記正規化・名寄せ辞書）および implementer1 検証・レビュー修正`
- **基準コミット**: `abf3c5b`（`main` / `origin/main` 一致、PR #27 マージ・`clasp push` 完了）。現在作業ブランチは `feat/issue-28-company-normalizer`（レビュー・全検証済み、未コミット）

---

## 1. 現在の状態

- **プロダクト状況**:
  - PR #22（Issue `#21` 大型 PDF 部分抽出）、PR #23（書類リネーム「円」付与）、PR #26（Issue `#24` 通知集計サマリー、クローズ済み）、PR #27（Issue `#25` 月次レポートメールタスク）が `main`（`abf3c5b`）反映・`clasp push` 済み（ref: `FACT-20261213-06`, `FACT-20261213-11`）。
  - **Issue `#28`（店舗・会社名表記正規化・名寄せ辞書）**: `feat/issue-28-company-normalizer` にて `src/CompanyNormalizer.js`・`src/Config.js`・`src/ExcelService.js`（`readSheetRows`）・`src/ReportService.js`・`src/Main.js`（`checkConfig`）およびテスト・仕様書更新を実装完了（ref: `FACT-20261213-11〜13`）。
- **テスト基盤**: `npm test` で **115 件（30 スイート）** が全件 PASS（`company-normalizer.test.js` 15 件＋`formatter.test.js` 49 件＋`notification.test.js` 15 件＋`pdf-partial-extract.test.js` 11 件＋`report.test.js` 25 件）、`npm run lint` 0 エラー、`npm run format:check` 合格（ref: `FACT-20261213-13`）。
- **implementer1（ローカル LLM / 155H 新設定）**:
  - Issue `#28` では Chunk 1（14m17s / `11.9 tok/s` / `29.3K` / Compaction 0）・Chunk 2（13m08s / `12.1 tok/s` / `32.8K` / Compaction 0）が順調に完走。Chunk 3 はテスト文言の自己衝突デバッグにより `47.8K` で 1 回 Compaction を挟み 40 分タイムアウト直後に完了した。独立レビューで `(株)` 等正規表現エスケープ漏れ・`協同組合` 置換順・テスト不足を検出・修正済み（ref: `FACT-20261213-12〜13`）。
- **バックログ（Open Issues）**: `#28`（PR 作成・マージ・実機確認待ち）、`#25`（GAS 実機確認後クローズ待ち）、`#21`（GAS 実機確認・上限検証後クローズ待ち）、`#5`（将来スケール課題）。

---

## 2. 直近の完了事項

- Issue `#25` / PR #27 の `main` マージ（`abf3c5b`）および `clasp push`（12 ファイル）（ref: `FACT-20261213-11`）。
- Issue `#28` の要件確定コメント追記、コード実装（`CompanyNormalizer`＋`ExcelService.readSheetRows`＋`ReportService` 連携＋`checkConfig`）、バグ修正・テスト拡充（計 115/115 pass）およびドキュメント更新（ref: `FACT-20261213-11〜13`）。

---

## 3. 未解決課題一覧（Active Open Questions）

- **Q-20261205-05**: 実行後に無操作で `llama-server` が停止した原因の特定（DeviceLost 停止とは別事象。ステータス: Open / ユーザーが停止時ログを共有）。
- **Q-20261205-08**: Ryzen 7 PC（CUDA）構成の `AGENTS.md` 反映可否（ステータス: Open / ユーザーから起動オプション・GPU・ドライバ版・サーバーログを受領して記録、必要に応じ再現確認）。

---

## 4. 次に担当するLLMが最初に着手すべきこと

1. ユーザー承認を得て `feat/issue-28-company-normalizer` のコミット・プッシュ・PR 作成を行い、レビュー・マージ後に `clasp push` を実施する。
2. GAS 実機で `checkConfig`・`runMonthlyReportTask`（名寄せ辞書あり／なし・未登録店舗ログ・前月比較）を確認し、Issue `#28`（および `#25`）をクローズする。
3. PR #22（Issue `#21`）および PR #23 の GAS 実機確認結果を確認し、`MAX_PDF_PARTIAL_SOURCE_BYTES` を確定した上で `#21` をクローズする。

---

## 5. 詳細参照ポインタ

- プロジェクト憲章・Herdr 連携規約: [AGENTS.md](../AGENTS.md)
- 一次開発ログ（経緯・証拠詳細）: [doc/devlog-0001.md](./devlog-0001.md)
- テスト: [tests/company-normalizer.test.js](../tests/company-normalizer.test.js), [tests/formatter.test.js](../tests/formatter.test.js), [tests/notification.test.js](../tests/notification.test.js), [tests/pdf-partial-extract.test.js](../tests/pdf-partial-extract.test.js), [tests/report.test.js](../tests/report.test.js)
- Lint / Format / 検証スクリプト: [eslint.config.mjs](../eslint.config.mjs), [.prettierrc.json](../.prettierrc.json), [.prettierignore](../.prettierignore), [scripts/check_devlog.py](../scripts/check_devlog.py)
