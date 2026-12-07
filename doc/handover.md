# Handover（最新引き継ぎサマリ）

> 本ファイルは [AGENTS.md](../AGENTS.md) および `doc/devlog-XXXX.md` を一次資料（正本）とする最新引き継ぎサマリです（ステータス管理を包含）。矛盾がある場合は正本を優先してください。

- **最終更新**: 2026-12-07 21:50 JST
- **更新AI**: Antigravity (Gemini 4 Neon (High))
- **同期元ログ**: `doc/devlog-0001.md` / `[Session: 2026-12-07 21:50 JST (Antigravity)] AGENTS.md 第 5.2 節の FMV 64K 改訂と Q-20261206-01 クローズ`
- **基準コミット**: `bb0ca11`（`main` 上にローカルコミット追加予定。実験ブランチ `exp/task-002-01-fmv-64k` は `adb2a96`、`exp/task-002-01-rerun` は `9e52082`）

---

## 1. 現在の状態

- **プロダクト状況**: 重複警告マーク（#14）・記帳明細通知（#13）・JST 統一（PR #17）・書類タイトル付きリネーム（PR #19）・通知メールのレシートフォルダリンク（PR #20）は `main`・GAS・実機確認まで完了。
- **テスト基盤**: `tests/formatter.test.js` で `Formatter.js` 全 14 メソッドを網羅（46 件、`npm test` で実行）。シート TZ ≠ スクリプト TZ の異常系を含み、ホスト TZ 3 種で pass、欠陥注入 6 種をすべて検出。`format` / `format:check` / `lint` はいずれも `tests/` を対象に含む（ref: `devlog-0001 / FACT-20261205-23〜25, 27〜28`）。
- **implementer1（ローカル LLM）**:
  - FMV 側（Intel Arc / Vulkan `b12977`）は `n_ctx=65536` ＋ Intel ドライバ `32.0.101.9175` ＋ `GGML_VK_MAX_NODES_PER_SUBMIT=1` ＋ `GGML_VK_DISABLE_COOPMAT=1`（`serialize` off）構成で、読み取り系（`SMOKE-20261207-01`: 13m 45s / `5.4 tok/s`）・編集系（`TASK-002-01-FMV-64K`: 20m 7s / `5.5 tok/s`）とも Compaction 0 回・`ErrorDeviceLost` 0 回で完走・独立検証合格。これを受け [AGENTS.md](../AGENTS.md) 第 5.2 節を改訂し、タスク切替 `/new` 必須＋小粒度分割を前提に **編集系委譲を再開**（長時間稼働時のメモリ安定性は実運用中に継続確認）（ref: `FACT-20261207-01〜05`）。
  - Ryzen 7 PC の CUDA 構成では `TASK-002-01` を 1 回完走済み（31 分 21 秒、`16.7 tok/s`、実験ブランチ `9e52082` に保存のみ）（ref: `devlog-0001 / FACT-20261205-29〜32`, `Q-20261205-08`）。
  - `w2:p2` の名前はたびたび外れるため、送信前に `herdr agent rename w2:p2 implementer1` で確認する。また Qwen4 使用時は**タスク切替ごとに必ず `/new` を実行する**（ref: `FACT-20261206-08`）。
- **バックログ（Open Issues）**: 将来スケール課題の `#5` のみ。

---

## 2. 直近の完了事項

- [AGENTS.md](../AGENTS.md) 第 5.1〜5.2 節を FMV 64K 確定構成・編集系委譲再開・新タイムアウト基準（読み取り 20〜25 分／編集・検証 30〜40 分）へ改訂し、`Q-20261206-01` をクローズ（ref: `FACT-20261207-05`）。
- FMV 側 `implementer1`（64K 構成）で読み取り系・編集系 `TASK-002-01` をともに Compaction 0 回で完走検証し、成果物を `exp/task-002-01-fmv-64k`（`adb2a96`）へ保存（ref: `FACT-20261207-01〜04`）。
- Qwen4 のタスク切替ごと `/new` 必須ルールを [AGENTS.md](../AGENTS.md) 第 5.2・5.3 節へ明文化（`3f2a995`）（ref: `FACT-20261206-08`）。

---

## 3. 未解決課題一覧（Active Open Questions）

- **Q-20261205-05**: 実行後に無操作で `llama-server` が停止した原因の特定（DeviceLost 停止とは別事象。ステータス: Open / ユーザーが停止時ログを共有）。
- **Q-20261205-08**: Ryzen 7 PC（CUDA）構成の `AGENTS.md` 反映可否（ステータス: Open / ユーザーから起動オプション・GPU・ドライバ版・サーバーログを受領して記録、必要に応じ再現確認）。
- **Q-20261205-07**: Jinja 500（`enable_thinking=false` と `reasoning_effort=low` の衝突）の送信元特定と OpenCode 設定確認（ステータス: Open / implementer1 再開時に確認）。

---

## 4. 次に担当するLLMが最初に着手すべきこと

1. Issue `#5` や今後の実装タスクについて、改訂済み [AGENTS.md](../AGENTS.md) 第 5 章のルール（タスク切替 `/new` 必須・小粒度分割・64K 構成）に沿って `implementer1` を運用する（長時間稼働のメモリ状況は適宜確認）。
2. `Q-20261205-08` の Ryzen（CUDA）構成情報を受領・記録し、必要に応じ再現確認を行う。

---

## 5. 詳細参照ポインタ

- プロジェクト憲章・Herdr 連携規約: [AGENTS.md](../AGENTS.md)
- 一次開発ログ（経緯・証拠詳細）: [doc/devlog-0001.md](./devlog-0001.md)
- テスト: [tests/formatter.test.js](../tests/formatter.test.js)
- Lint / Format / 検証スクリプト: [eslint.config.mjs](../eslint.config.mjs), [.prettierrc.json](../.prettierrc.json), [scripts/check_devlog.py](../scripts/check_devlog.py)
