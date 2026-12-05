# Handover（最新引き継ぎサマリ）

> 本ファイルは [AGENTS.md](../AGENTS.md) および `doc/devlog-XXXX.md` を一次資料（正本）とする最新引き継ぎサマリです（ステータス管理を包含）。矛盾がある場合は正本を優先してください。

- **最終更新**: 2026-12-05 18:01 JST
- **更新AI**: Claude Code (Claude Opus 5.5 / モデルID `claude-opus-5-5`)
- **同期元ログ**: `doc/devlog-0001.md` / `[Session: 2026-12-05 18:01 JST (Claude Code)] Formatter テストの main マージと AGENTS.md 第5.2節の DeviceLost 制約改訂（Q-20261205-06クローズ）`
- **基準コミット**: `a5744b5`（`main`、`feat/formatter-unit-tests` のマージコミット。ローカルのみ・未プッシュ。`origin/main` は `ca4e72d`）

---

## 1. 現在の状態

- **プロダクト状況**: 重複警告マーク（#14）・記帳明細通知（#13）・JST 統一（PR #17）・書類タイトル付きリネーム（PR #19）・通知メールのレシートフォルダリンク（PR #20）は `main`・GAS・実機確認まで完了。
- **テスト基盤**: `tests/formatter.test.js` で `Formatter.js` 全 14 メソッドを網羅（46 件、`npm test` で実行）。シート TZ ≠ スクリプト TZ の異常系を含み、ホスト TZ 3 種で pass、欠陥注入 6 種をすべて検出。`format` / `format:check` は `tests/` を対象に含む。`lint` は `src/` のみ（ref: `devlog-0001 / FACT-20261205-23〜25, 27`）。
- **implementer1（ローカル LLM）**: 現構成（`Qwen4-35B-A3B` / Vulkan）は初回 prefill 中の `ErrorDeviceLost` を防げず、編集系タスクの委譲は保留。制約と再開時の検証順序は [AGENTS.md](../AGENTS.md) 第 5.2 節に反映済み（ref: `devlog-0001 / DECISION 18:01 JST`）。`llama-server` は停止中。`w2:p2` は `implementer1` の名前付きで `idle`。
- **バックログ（Open Issues）**: 将来スケール課題の `#5` のみ。

---

## 2. 直近の完了事項

- `feat/formatter-unit-tests` を `main` へ直接マージ（`a5744b5`、ユーザー指示）（ref: `FACT-20261205-27`）。
- `AGENTS.md` 第 5.2 節を条件 A・B の検証結果に合わせて改訂（`Q-20261205-06` クローズ）。

---

## 3. 未解決課題一覧（Active Open Questions）

- **Q-20261205-05**: 実行後に無操作で `llama-server` が停止した原因の特定（DeviceLost 停止とは別事象。ステータス: Open / ユーザーが停止時ログを共有）。
- **Q-20261205-07**: Jinja 500（`enable_thinking=false` と `reasoning_effort=low` の衝突）の送信元特定と OpenCode 設定確認（ステータス: Open / implementer1 再開時に確認）。

---

## 4. 次に担当するLLMが最初に着手すべきこと

1. `main`（ローカル `a5744b5` 以降）の push 要否をユーザーに確認する。
2. `eslint.config.mjs` に `tests/**/*.js`（Node.js 環境）を追加して `lint` 対象を広げる改善の要否を確認する（ref: `devlog-0001 / PROPOSAL 17:50 JST`）。
3. `implementer1` を再開する場合は [AGENTS.md](../AGENTS.md) 第 5.2 節の検証順序に従う。

---

## 5. 詳細参照ポインタ

- プロジェクト憲章・Herdr 連携規約: [AGENTS.md](../AGENTS.md)
- 一次開発ログ（経緯・証拠詳細）: [doc/devlog-0001.md](./devlog-0001.md)
- テスト: [tests/formatter.test.js](../tests/formatter.test.js)
- Lint / Format / 検証スクリプト: [eslint.config.mjs](../eslint.config.mjs), [.prettierrc.json](../.prettierrc.json), [scripts/check_devlog.py](../scripts/check_devlog.py)
