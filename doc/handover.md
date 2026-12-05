# Handover（最新引き継ぎサマリ）

> 本ファイルは [AGENTS.md](../AGENTS.md) および `doc/devlog-XXXX.md` を一次資料（正本）とする最新引き継ぎサマリです（ステータス管理を包含）。矛盾がある場合は正本を優先してください。

- **最終更新**: 2026-12-05 17:19 JST
- **更新AI**: Claude Code (Claude Opus 5.5 / モデルID `claude-opus-5-5`)
- **同期元ログ**: `doc/devlog-0001.md` / `[Session: 2026-12-05 17:19 JST (Claude Code)] 条件A再試験（attempt 4）でのErrorDeviceLost再発と条件A反証・n_tokens基準への見直し`
- **基準コミット**: `2a2a957`（`main`、ローカルのみ・未プッシュ。`origin/main` は `ca31b0c` の 2 コミット先。未コミット差分: `doc/devlog-0001.md`, `doc/handover.md` / 別ブランチ `feat/formatter-unit-tests` は `ae5e5e2`、再試験用 `exp/task-002-01-rerun` は `e482446`）

---

## 1. 現在の状態

- **開発体制（Herdr 連携）**: 15K 未満分割は Compaction 回避策に留まり `ErrorDeviceLost` 対策にはならないことは [AGENTS.md](../AGENTS.md) 第 5.2 / 5.3 節へ反映済み（ref: `devlog-0001 / FACT-20261205-08〜10`）。
- **条件 A は反証済み**: `-b 1024 -ub 512` + `GGML_VK_SERIALIZE_SUBMISSIONS=1`（バナー `serialize=1` で反映確認済み）の再試験で、prefill 中に `ErrorDeviceLost`（サーバー `n_tokens = 14970` で打ち切り）。前回 15.5K 走行は偶然と解釈（ref: `devlog-0001 / FACT-20261205-15〜17`, `CORRECTION`）。
- **表示とサーバー実トークン数の差**: クラッシュ時 OpenCode 表示 `12.2K (37%)` に対しサーバー `n_tokens = 14970`（約 2.7K 差）。安全判断はサーバーログの `n_tokens` 基準とする提案（`Q-20261205-06`、ref: `FACT-20261205-18`）。
- **次の検証（合意済み）**: 条件 B = `-b 1024 -ub 256`・`serialize=1` 維持・依頼文同一で 1 回のみ。失敗時は打ち切り、reviewer 側でテスト仕上げ。`-ub 128`・`-fa` オフは残候補（ref: `devlog-0001 / DECISION 17:19 JST`）。旧計画の条件 B（`GGML_VK_MAX_NODES_PER_SUBMIT`）は見送り。
- **成果物**: `feat/formatter-unit-tests`（`ae5e5e2`）に `tests/formatter.test.js` 計 21 件（`npm test` 21/21 pass・lint 0）。`npm run format:check` は `tests/` 未対象（ref: `FACT-20261205-14`）。
- **ペイン状況**: `w2:p2` は `implementer1`（OpenCode / `Qwen4-35B-A3B`）として名前復旧済み。attempt 4 のセッションが残っているため再送前に `/new` が必要。送信記録は `/tmp/gdrive-filer-herdr/TASK-002-01/state-B1-attempt4.json`。

---

## 2. 直近の完了事項

- `TASK-002-01` attempt 4（条件 A、`16:57 JST` 送信）の実行・DeviceLost 検知・`esc` 停止と記録（ref: `FACT-20261205-16〜17`）。

---

## 3. 未解決課題一覧（Active Open Questions）

- **Q-20261205-04**: 条件 B（`-ub 256`）での `TASK-002-01` 再送。失敗時は試験打ち切り・reviewer 側でテスト仕上げ（ステータス: Open / ユーザーによる `-UBatchSize 256` 再起動待ち）。
- **Q-20261205-05**: 実行後に無操作で `llama-server` が停止した原因の特定（DeviceLost 停止とは別事象。ステータス: Open / ユーザーが停止時ログを共有）。
- **Q-20261205-06**: `AGENTS.md` 第 5.2 節の安全ライン（15K）をサーバーログ `n_tokens` 基準へ改訂する内容・閾値の確定（ステータス: Open / 条件 B の結果待ち）。

---

## 4. 次に担当するLLMが最初に着手すべきこと

1. ユーザーが `-UBatchSize 256` で `llama-server` を再起動したら、`/health` とバナー（`ub=256, serialize=1`）を確認し、`implementer1` へ `/new` → `request-B1.txt` 再送（待機 40 分・バックグラウンド待機で完了時刻記録）。
2. 試験中はサーバーログの `n_tokens` 推移と OpenCode 表示値を併記して記録する（`Q-20261205-06` の材料）。
3. `main`（ローカル `2a2a957` 以降）の push 要否をユーザーに確認する。

---

## 5. 詳細参照ポインタ

- プロジェクト憲章・Herdr 連携規約: [AGENTS.md](../AGENTS.md)
- 一次開発ログ（経緯・証拠詳細）: [doc/devlog-0001.md](./devlog-0001.md)
- Git 除外設定: [.gitignore](../.gitignore)
- Lint / Format / 検証スクリプト: [eslint.config.mjs](../eslint.config.mjs), [.prettierrc.json](../.prettierrc.json), [scripts/check_devlog.py](../scripts/check_devlog.py)
