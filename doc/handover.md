# Handover（最新引き継ぎサマリ）

> 本ファイルは [AGENTS.md](../AGENTS.md) および `doc/devlog-XXXX.md` を一次資料（正本）とする最新引き継ぎサマリです（ステータス管理を包含）。矛盾がある場合は正本を優先してください。

- **最終更新**: 2026-12-05 09:14 JST
- **更新AI**: Antigravity (Gemini系モデル / 正確なビルド・バージョン番号は実行環境から取得できないため記載不可)
- **同期元ログ**: `doc/devlog-0001.md` / `[Session: 2026-12-05 09:14 JST (Antigravity)] Herdr運用ルール設定のコミット・プッシュ（Q-20261205-01クローズ）`
- **基準コミット**: `a988767` の次コミットとして `origin/main` へプッシュ（対象: `AGENTS.md`, `.gitignore`, `doc/devlog-0001.md`, `doc/handover.md`）

---

## 1. 現在の状態

- **開発体制（Herdr 連携）**: `herdr 0.9.5` 上の OpenCode ペイン `implementer1`（`Qwen4-35B-A3B` `-fa auto` / `-c 32768` / 思考オフ）を用いた読み取り専用スモークテスト `SMOKE-001` が完全成功し、`AGENTS.md` 第 5 章へ運用ルールを追加、`.gitignore` へ `.herdr-tmp/` を追加して `origin/main` へ反映済み（`Q-20261205-01` クローズ）。
- **プロダクト状況**: 重複警告マーク（Issue #14 / PR #15）・記帳明細通知タスク（Issue #13 / PR #16）・JST 統一修正（PR #17）・書類タイトル付きリネーム（PR #19）・通知メールへのレシートフォルダリンク追加（PR #20）のすべてが `main`・GAS（9 ファイル）・実機動作確認まで完了。
- **バックログ（Open Issues）**: 将来スケール課題の `#5` のみ。

---

## 2. 直近の完了事項・確定決定

- PR #20（通知メールへのレシートフォルダリンク追加）の実機確認完了記録を `a988767` として `origin/main` へ反映し、`Q-20261204-02` をクローズ（ref: `devlog-0001 / FACT-20261204-03, FACT-20261204-04`）。
- `implementer1`（`Qwen4-35B-A3B`）での `SMOKE-001` 疎通確認を経て、外部モデル（NEON）トークン節約・正確性最優先の Herdr マルチエージェント運用ルールを [AGENTS.md](../AGENTS.md) 第 5 章へ採用・`.gitignore` に `.herdr-tmp/` を追加し、`origin/main` へ反映して `Q-20261205-01` をクローズ（ref: `devlog-0001 / FACT-20261205-01〜03`, `[DECISION]`, `RESOLVED: Q-20261205-01`）。

---

## 3. 未解決課題一覧（Active Open Questions）

現在、アクティブな未解決課題はありません（`Q-20261205-01` はクローズ済み）。

---

## 4. 次に担当するLLMが最初に着手すべきこと

1. 追加改修を `implementer1` と進める場合は、[AGENTS.md](../AGENTS.md) 第 5 章（特に 1〜2 ファイル単位の依頼分割・タスクごとの OpenCode セッション新規切替・作業ツリー外一時記録の隔離・`reviewer` による独立差分確認と共有ログ更新）および第 4 章（`npm run format:check`, `npm run lint`, `python3 -B scripts/check_devlog.py`, 人間による `clasp push --force` と実機確認）に従う。
2. 新たな未確定事項が生じた場合は `doc/devlog-XXXX.md` に `Q-YYYYMMDD-##` 形式で起票し、解決時に `[RESOLVED: Q-...]` とあわせて本ファイルの第 3 節を更新する。

---

## 5. 詳細参照ポインタ

- プロジェクト憲章・Herdr 連携規約: [AGENTS.md](../AGENTS.md)
- 一次開発ログ（経緯・証拠詳細）: [doc/devlog-0001.md](./devlog-0001.md)
- Git 除外設定: [.gitignore](../.gitignore)
- Lint / Format / 検証スクリプト: [eslint.config.mjs](../eslint.config.mjs), [.prettierrc.json](../.prettierrc.json), [scripts/check_devlog.py](../scripts/check_devlog.py)
