# Handover（最新引き継ぎサマリ）

> 本ファイルは [AGENTS.md](../AGENTS.md) および `doc/devlog-XXXX.md` を一次資料（正本）とする最新引き継ぎサマリです（ステータス管理を包含）。矛盾がある場合は正本を優先してください。

- **最終更新**: 2026-12-13 10:45 JST
- **更新AI**: Antigravity (実行モデル)
- **同期元ログ**: `doc/devlog-0001.md` / `[Session: 2026-12-13 10:45 JST (Antigravity)] Issue #24 実装（通知メール集計サマリー）・155H新設定でのimplementer1実務検証（Q-20261205-07クローズ）`
- **基準コミット**: `2dbdbbc`（`main` / `origin/main` 一致、PR #23 マージ・`clasp push` 完了）。現在作業ブランチは `feat/issue-24-notification-summary`（PR 作成予定）

---

## 1. 現在の状態

- **プロダクト状況**:
  - PR #23（書類リネーム金額「円」付与）まで `main`（`2dbdbbc`）へマージ済み・11 ファイル `clasp push` 完了（`runDocumentBatch` および PR #22 Issue #21 の GAS 実機確認待ち）（ref: `FACT-20261212-01〜03`, `FACT-20261213-01`）。
  - **Issue #24（通知メール集計サマリー）**: `feat/issue-24-notification-summary` にて `src/NotificationService.js`（`buildSummaries_` 追加、HTML・テキスト双方へ区分別・決済手段別集計出力）、`tests/notification.test.js`（15 件）、`README.md`・`AGENTS.md` 第 4.6 節の更新を完了し PR 作成済み（ref: `FACT-20261213-02〜05`）。
- **テスト基盤**: `npm test` で **75 件（21 スイート）** を実行（`tests/formatter.test.js` 49 件＋`tests/notification.test.js` 15 件＋`tests/pdf-partial-extract.test.js` 11 件）（ref: `FACT-20261213-04〜05`）。
- **implementer1（ローカル LLM / 155H 新設定）**:
  - OpenCode `2.5.1`（`--cache-ram 2048 --ctx-checkpoints 8`・`title` 停止・`"reasoning_effort": null`・電源モード「最適なパフォーマンス」）で Issue #24 の Chunk 1・2a・2b を **`11.6〜12.0 tok/s`・Compaction 0 回・HTTP 500 0 回・`ErrorDeviceLost` 0 回** で完走（`Q-20261205-07` クローズ）。64K 構成では **`49K (75%)` 付近が自動 Compaction 境界**であり、新規テストは共通 `vm` ヘルパー指定＋単体／統合分割が有効（ref: `FACT-20261213-02〜04`）。
- **バックログ（Open Issues）**: `#24`（PR レビュー・マージ・GAS 実機確認待ち）、`#25`（月次レポートメールタスク、未着手）、`#5`（将来スケール課題）。

---

## 2. 直近の完了事項

- Issue #24（通知メールへの区分別・決済手段別集計サマリー追加）を `feat/issue-24-notification-summary` へ実装・テスト補強（75/75 pass）・仕様更新し、PR を作成（ref: `FACT-20261213-01〜05`）。
- Issue `#24`・`#25` を起票し、155H 新設定での実務検証結果（`11.6〜12.0 tok/s`、`Q-20261205-07` クローズ、`49K` 境界知見）を `AGENTS.md` 第 5.2 節へ反映（ref: `FACT-20261213-01〜05`）。

---

## 3. 未解決課題一覧（Active Open Questions）

- **Q-20261205-05**: 実行後に無操作で `llama-server` が停止した原因の特定（DeviceLost 停止とは別事象。ステータス: Open / ユーザーが停止時ログを共有）。
- **Q-20261205-08**: Ryzen 7 PC（CUDA）構成の `AGENTS.md` 反映可否（ステータス: Open / ユーザーから起動オプション・GPU・ドライバ版・サーバーログを受領して記録、必要に応じ再現確認）。

---

## 4. 次に担当するLLMが最初に着手すべきこと

1. Issue #24 PR のレビュー・`main` マージ・`clasp push` を行い、GAS 実機で `runNotificationTask` の区分別・決済手段別集計 HTML/テキスト表示を確認した上で Issue `#24` をクローズする（その後 Issue `#25` 月次レポートタスクへ着手）。
2. PR #22（Issue `#21`）および PR #23 の GAS 実機確認（50MB 級 PDF の 6 分以内完走・飢餓防止・書類「円」付きリネーム）の結果を確認し、`MAX_PDF_PARTIAL_SOURCE_BYTES` を確定した上で `#21` をクローズする。
3. `Q-20261205-08` の Ryzen（CUDA）構成情報を必要に応じて記録する。

---

## 5. 詳細参照ポインタ

- プロジェクト憲章・Herdr 連携規約: [AGENTS.md](../AGENTS.md)
- 一次開発ログ（経緯・証拠詳細）: [doc/devlog-0001.md](./devlog-0001.md)
- テスト: [tests/formatter.test.js](../tests/formatter.test.js), [tests/notification.test.js](../tests/notification.test.js), [tests/pdf-partial-extract.test.js](../tests/pdf-partial-extract.test.js)
- Lint / Format / 検証スクリプト: [eslint.config.mjs](../eslint.config.mjs), [.prettierrc.json](../.prettierrc.json), [.prettierignore](../.prettierignore), [scripts/check_devlog.py](../scripts/check_devlog.py)
