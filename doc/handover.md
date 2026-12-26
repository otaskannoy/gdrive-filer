# Handover（最新引き継ぎサマリ）

> 本ファイルは [AGENTS.md](../AGENTS.md) および `doc/devlog-XXXX.md` を一次資料（正本）とする最新引き継ぎサマリです（ステータス管理を包含）。矛盾がある場合は正本を優先してください。

- **最終更新**: 2026-12-26 20:51 JST
- **更新AI**: Antigravity (Gemini Neon High)
- **同期元ログ**: `doc/devlog-0001.md` / `[Session: 2026-12-26 20:51 JST (Antigravity)] Issue #32 スキャン異常検出・再スキャン差し替え・通知／月次レポート対応および PR 作成`
- **基準コミット**: `59a8d24` 以降（ブランチ `feat/issue-32-scan-anomaly-detection`、Issue #32 実装・テスト・ドキュメント反映 PR 作成段階）

---

## 1. 現在の状態

- **プロダクト状況**: Issue `#32`（スキャン異常レシートの検出・9 列目 `警告` 列への `要確認:` 共存・`再_` 差し替え上書き・通知メール件名／本文警告・月次レポート異常値注記）の実装・テスト・ドキュメント反映を完了し、PR 作成へ進んでいる。実機確認は未実施（ref: `FACT-20261226-02〜04`, `Q-20261226-01`）。
- **テスト基盤**: `npm test` **187 件（44 スイート）** 全件 PASS、`npm run lint` エラーなし、`npm run format:check` 合格（ref: `FACT-20261226-04`）。
- **運用ルール**: `AGENTS.md` 第 6 章（6.1 コミット粒度・ログ規約、6.2 PR の Gemini レビュー 180 秒待機・更新時 `/gemini review` コメント運用）を追記済み（ref: `FACT-20261226-01`）。
- **バックログ（Open Issues）**: `#32`（PR 対応中）。

---

## 2. 直近の完了事項

- `AGENTS.md` 第 6 章追記および単独コミット `59a8d24`（ref: `FACT-20261226-01`）。
- Issue `#32` の詳細設計（Opus）・並列実装（Sonnet 1/2）・テスト作成（共通 `vm` ローダー＋単体／統合テスト 6 ファイル追加、Qwen4 4 ファイル＋Sonnet 1/2 各 1 ファイル）（ref: `FACT-20261226-02〜03`）。
- `README.md` / `AGENTS.md` 第 4 章への Issue `#32` 確定仕様反映。

---

## 3. 未解決課題一覧（Active Open Questions）

- **Q-20261205-05**: 実行後に無操作で `llama-server` が停止した原因の特定（DeviceLost 停止とは別事象。ステータス: Open / ユーザーが停止時ログを共有）。
- **Q-20261205-08**: Ryzen 7 PC（CUDA）構成の `AGENTS.md` 反映可否（ステータス: Open / ユーザーから起動オプション・GPU・ドライバ版・サーバーログを受領して記録、必要に応じ再現確認）。
- **Q-20261223-01**: 実際のポイント利用レシートで Gemini が税込合計・利用額・支払額を正しく読み分けるか（ステータス: Open / GAS 反映済み。次回以降の `runReceiptBatch` の結果を現物と突合）。
- **Q-20261226-01**: Issue `#32` の GAS 実機確認（正常・下半分隠し・全額ポイント払い 0 円除外・`再_` 差し替え上書き・存在しない `再_` 指定・月次レポート件数突合）（ステータス: Open / PR マージ・`clasp push` 後にユーザー環境で実施）。

---

## 4. 次に担当するLLMが最初に着手すべきこと

1. Issue `#32` の PR に対する Gemini Code Assist レビュー結果（作成後 180 秒待機して取得）を確認し、指摘があれば修正→push→`/gemini review` コメント→180 秒待機の手順で対応する（`AGENTS.md` 6.2）。
2. PR マージ・`clasp push` 後に、`Q-20261223-01` および `Q-20261226-01` の実機確認結果をユーザーへ確認する。

---

## 5. 詳細参照ポインタ

- プロジェクト憲章・Herdr 連携規約・コミット/PR 規約: [AGENTS.md](../AGENTS.md)
- 一次開発ログ（経緯・証拠詳細）: [doc/devlog-0001.md](./devlog-0001.md)
- テスト共通ヘルパー: [tests/helpers/load-gas.js](../tests/helpers/load-gas.js)
- テスト: [tests/company-normalizer.test.js](../tests/company-normalizer.test.js), [tests/excel-append-replace.test.js](../tests/excel-append-replace.test.js), [tests/excel-rescan.test.js](../tests/excel-rescan.test.js), [tests/formatter.test.js](../tests/formatter.test.js), [tests/notification-anomaly.test.js](../tests/notification-anomaly.test.js), [tests/notification.test.js](../tests/notification.test.js), [tests/pdf-partial-extract.test.js](../tests/pdf-partial-extract.test.js), [tests/receipt-batch-anomaly.test.js](../tests/receipt-batch-anomaly.test.js), [tests/receipt-points.test.js](../tests/receipt-points.test.js), [tests/report-anomaly.test.js](../tests/report-anomaly.test.js), [tests/report.test.js](../tests/report.test.js), [tests/scan-anomaly.test.js](../tests/scan-anomaly.test.js)
- Lint / Format / 検証スクリプト: [eslint.config.mjs](../eslint.config.mjs), [.prettierrc.json](../.prettierrc.json), [.prettierignore](../.prettierignore), [scripts/check_devlog.py](../scripts/check_devlog.py)
