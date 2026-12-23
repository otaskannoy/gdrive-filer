# Handover（最新引き継ぎサマリ）

> 本ファイルは [AGENTS.md](../AGENTS.md) および `doc/devlog-XXXX.md` を一次資料（正本）とする最新引き継ぎサマリです（ステータス管理を包含）。矛盾がある場合は正本を優先してください。

- **最終更新**: 2026-12-23 21:14 JST
- **更新AI**: Claude Code (Claude Opus 5.6)
- **同期元ログ**: `doc/devlog-0001.md` / `[Session: 2026-12-23 21:14 JST (Claude Code)] PR #31 再レビュー（Gemini / Muse）指摘への対応`
- **基準コミット**: `66131ee`（`main` / `origin/main` 一致）。現在作業ブランチは `feat/issue-30-points-used`（PR #31 作成済み・Gemini / Muse レビュー指摘対応済み、マージ待ち）

---

## 1. 現在の状態

- **プロダクト状況**: Issue `#28` までの実装は `main` へマージ済み。**Issue `#30`（ポイント利用時の差し引き後支払額の登録）** を `feat/issue-30-points-used` で実装済み（ref: `FACT-20261223-01〜02`）。
- **テスト基盤**: `npm test` **126 件（31 スイート）** 全件 PASS、`npm run lint` エラーなし、`npm run format:check` 合格（ref: `FACT-20261223-07`）。
- **バックログ（Open Issues）**: `#30` のみ。`#5`・`#21`・`#25`・`#28` はクローズ済み（ref: `FACT-20261223-01`）。

---

## 2. 直近の完了事項

- Issue `#30` の方針確定・実装・テスト 11 件追加・`README.md` / `AGENTS.md` 4.3 節更新（ref: `FACT-20261223-02〜07`）。

---

## 3. 未解決課題一覧（Active Open Questions）

- **Q-20261205-05**: 実行後に無操作で `llama-server` が停止した原因の特定（DeviceLost 停止とは別事象。ステータス: Open / ユーザーが停止時ログを共有）。
- **Q-20261205-08**: Ryzen 7 PC（CUDA）構成の `AGENTS.md` 反映可否（ステータス: Open / ユーザーから起動オプション・GPU・ドライバ版・サーバーログを受領して記録、必要に応じ再現確認）。
- **Q-20261223-01**: 実際のポイント利用レシートで Gemini が税込合計・利用額・支払額を正しく読み分けるか（ステータス: Open / `clasp push` 後に GAS 実機で現物と突合）。

---

## 4. 次に担当するLLMが最初に着手すべきこと

1. PR #31 のマージ状況を確認する（マージは人間が実施）。
2. マージ・`clasp push`（人間）後、一部利用・全額利用・付与と残高のみの各レシートで `runReceiptBatch` を実行し、ファイル名・Excel 金額・「主な品目」が現物と一致することを確認して Issue `#30` をクローズする。

---

## 5. 詳細参照ポインタ

- プロジェクト憲章・Herdr 連携規約: [AGENTS.md](../AGENTS.md)
- 一次開発ログ（経緯・証拠詳細）: [doc/devlog-0001.md](./devlog-0001.md)
- テスト: [tests/company-normalizer.test.js](../tests/company-normalizer.test.js), [tests/formatter.test.js](../tests/formatter.test.js), [tests/notification.test.js](../tests/notification.test.js), [tests/pdf-partial-extract.test.js](../tests/pdf-partial-extract.test.js), [tests/receipt-points.test.js](../tests/receipt-points.test.js), [tests/report.test.js](../tests/report.test.js)
- Lint / Format / 検証スクリプト: [eslint.config.mjs](../eslint.config.mjs), [.prettierrc.json](../.prettierrc.json), [.prettierignore](../.prettierignore), [scripts/check_devlog.py](../scripts/check_devlog.py)
