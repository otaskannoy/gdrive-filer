# Handover（最新引き継ぎサマリ）

> 本ファイルは [AGENTS.md](../AGENTS.md) および `doc/devlog-XXXX.md` を一次資料（正本）とする最新引き継ぎサマリです（ステータス管理を包含）。矛盾がある場合は正本を優先してください。

- **最終更新**: 2026-12-07 22:49 JST
- **更新AI**: Antigravity (Gemini 4 Neon (High))
- **同期元ログ**: `doc/devlog-0001.md` / `[Session: 2026-12-07 22:49 JST (Antigravity)] レシートファイル名の金額末尾への「円」付与（implementer1 2チャンク実装・レビュー完了）`
- **基準コミット**: `226e481`（`main`。機能ブランチ `feat/receipt-filename-yen` にローカルコミット追加予定）

---

## 1. 現在の状態

- **プロダクト状況**: 重複警告マーク（#14）・記帳明細通知（#13）・JST 統一（PR #17）・書類タイトル付きリネーム（PR #19）・通知メールのレシートフォルダリンク（PR #20）は `main`・GAS・実機確認まで完了。加えて `feat/receipt-filename-yen` でレシートファイル名の金額末尾に「円」を付与（`YYYYMMDD-会社名-金額円.拡張子`、既存円なしファイル後方互換・書類形式維持）を実装・検証完了（`main` マージおよび `clasp push` はユーザー判断待ち）（ref: `devlog-0001 / FACT-20261207-06〜08`）。
- **テスト基盤**: `tests/formatter.test.js` で `Formatter.js` 全 14 メソッドを網羅（`feat/receipt-filename-yen` で **48 件**、`npm test` で実行）。シート TZ ≠ スクリプト TZ の異常系を含み、ホスト TZ 3 種で pass、欠陥注入 6 種をすべて検出。`format` / `format:check` / `lint` はいずれも `tests/` を対象に含む（ref: `FACT-20261205-23〜25, 27〜28`, `FACT-20261207-08`）。
- **implementer1（ローカル LLM）**:
  - FMV 側（Intel Arc / Vulkan `b12977`）は `n_ctx=65536` ＋二重対策（Intel ドライバ `32.0.101.9175` ＋ `GGML_VK_MAX_NODES_PER_SUBMIT=1` ＋ `GGML_VK_DISABLE_COOPMAT=1`）で運用再開済み。今回の 2 チャンク委譲（`TASK-003-01`: 16m 16s / `5.2 tok/s` / 19.5K、`TASK-003-02`: 30m 13s / `5.0 tok/s` / 33.3K）もともに Compaction 0 回・`ErrorDeviceLost` 0 回で完走した（ref: `FACT-20261207-01〜08`）。
  - Ryzen 7 PC の CUDA 構成では `TASK-002-01` を 1 回完走済み（31 分 21 秒、`16.7 tok/s`、実験ブランチ `9e52082` に保存のみ）（ref: `devlog-0001 / FACT-20261205-29〜32`, `Q-20261205-08`）。
  - `w2:p2` の名前はたびたび外れるため、送信前に `herdr agent rename w2:p2 implementer1` で確認する。また Qwen4 使用時は**タスク切替ごとに必ず `/new` を実行する**（ref: `FACT-20261206-08`）。
- **バックログ（Open Issues）**: 将来スケール課題の `#5` のみ。

---

## 2. 直近の完了事項

- `feat/receipt-filename-yen` でレシートファイル名金額への「円」付与（`src/Config.js`, `src/Formatter.js`, `tests/formatter.test.js` は `implementer1` 2 チャンク実装、`README.md`, `AGENTS.md` 4.2 更新は reviewer）を完了・全テスト 48/48 合格（ref: `FACT-20261207-06〜08`）。
- [AGENTS.md](../AGENTS.md) 第 5.1〜5.2 節を FMV 64K 確定構成・編集系委譲再開・新タイムアウト基準へ改訂し、`Q-20261206-01` をクローズ（`226e481`）（ref: `FACT-20261207-05`）。

---

## 3. 未解決課題一覧（Active Open Questions）

- **Q-20261205-05**: 実行後に無操作で `llama-server` が停止した原因の特定（DeviceLost 停止とは別事象。ステータス: Open / ユーザーが停止時ログを共有）。
- **Q-20261205-08**: Ryzen 7 PC（CUDA）構成の `AGENTS.md` 反映可否（ステータス: Open / ユーザーから起動オプション・GPU・ドライバ版・サーバーログを受領して記録、必要に応じ再現確認）。
- **Q-20261205-07**: Jinja 500（`enable_thinking=false` と `reasoning_effort=low` の衝突）の送信元特定と OpenCode 設定確認（ステータス: Open / implementer1 再開時に確認）。

---

## 4. 次に担当するLLMが最初に着手すべきこと

1. `feat/receipt-filename-yen` の `main` マージ・`git push`・`clasp push` 要否および GAS 実機でのリネーム確認をユーザーに案内・確認する。
2. `Q-20261205-08` の Ryzen（CUDA）構成情報を受領・記録し、必要に応じ再現確認を行う。

---

## 5. 詳細参照ポインタ

- プロジェクト憲章・Herdr 連携規約: [AGENTS.md](../AGENTS.md)
- 一次開発ログ（経緯・証拠詳細）: [doc/devlog-0001.md](./devlog-0001.md)
- テスト: [tests/formatter.test.js](../tests/formatter.test.js)
- Lint / Format / 検証スクリプト: [eslint.config.mjs](../eslint.config.mjs), [.prettierrc.json](../.prettierrc.json), [scripts/check_devlog.py](../scripts/check_devlog.py)
