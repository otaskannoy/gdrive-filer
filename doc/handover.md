# Handover（最新引き継ぎサマリ）

> 本ファイルは [AGENTS.md](../AGENTS.md) および `doc/devlog-XXXX.md` を一次資料（正本）とする最新引き継ぎサマリです（ステータス管理を包含）。矛盾がある場合は正本を優先してください。

- **最終更新**: 2026-12-05 10:36 JST
- **更新AI**: Antigravity (Gemini系モデル / 正確なビルド・バージョン番号は実行環境から取得できないため記載不可)
- **同期元ログ**: `doc/devlog-0001.md` / `[Session: 2026-12-05 10:36 JST (Antigravity)] Herdr小粒度分割ルールの確定反映・コミット（Q-20261205-02クローズ）`
- **基準コミット**: `db4fa29` の次コミットとして `origin/main` へプッシュ（対象: `AGENTS.md`, `doc/devlog-0001.md`, `doc/handover.md`）

---

## 1. 現在の状態

- **開発体制（Herdr 連携）**: `SMOKE-001`（読み取り専用）に続き、`implementer1`（OpenCode + `Qwen4-35B-A3B`）で `TASK-001-01` を試行した際の `n_tokens = 18198` Vulkan 停止調査を踏まえ、`-b 1024 -ub 512` 維持既定＋1 セッション 15K 未満（3〜5 メソッド単位分割・チャンクごとの `/new` 切替）と `ETIMEDOUT` 時の `esc` 停止手順を [AGENTS.md](../AGENTS.md) 第 5.2 / 5.3 節へ確定反映済み（`Q-20261205-02` クローズ）。
- **プロダクト状況**: 重複警告マーク（Issue #14 / PR #15）・記帳明細通知タスク（Issue #13 / PR #16）・JST 統一修正（PR #17）・書類タイトル付きリネーム（PR #19）・通知メールへのレシートフォルダリンク追加（PR #20）のすべてが `main`・GAS（9 ファイル）・実機動作確認まで完了。
- **バックログ（Open Issues）**: 将来スケール課題の `#5` のみ（`Formatter.js` テスト基盤の最小骨子整備と `implementer1` 小粒度再評価に着手）。

---

## 2. 直近の完了事項・確定決定

- `SMOKE-001` 完了後に `AGENTS.md` 第 5 章へ Herdr マルチエージェント運用ルールを採用し、`db4fa29` として `origin/main` へ反映済み（ref: `devlog-0001 / FACT-20261205-01〜03`, `RESOLVED: Q-20261205-01`）。
- `TASK-001-01` の調査・確定方針を受け、`AGENTS.md` 第 5.2 節（15K 未満目安・3〜5 メソッド単位分割・`/new` 切替・`-b 1024 -ub 512` 維持既定と `-ub 256/128` 効果未検証明記）および第 5.3 節第 4 項（`--source visible` 確認・`ETIMEDOUT` リトライ時の `esc` 停止手順）を更新して `origin/main` へ反映し、`Q-20261205-02` をクローズ（ref: `devlog-0001 / FACT-20261205-04〜07`, `RESOLVED: Q-20261205-02`）。

---

## 3. 未解決課題一覧（Active Open Questions）

現在、アクティブな未解決課題はありません（`Q-20261205-02` はクローズ済み）。

---

## 4. 次に担当するLLMが最初に着手すべきこと

1. `implementer1` へ実装・テスト追記を委譲する場合は、`/new` でセッションを初期化したうえで、[AGENTS.md](../AGENTS.md) 第 5 章（特に 15K 未満・3〜5 メソッド単位への小粒度分割・作業ツリー外一時退避）に従って依頼する。
2. 変更完了時は第 4 章の検証（`npm run format:check`, `npm run lint`, `python3 -B scripts/check_devlog.py`）を実施する。

---

## 5. 詳細参照ポインタ

- プロジェクト憲章・Herdr 連携規約: [AGENTS.md](../AGENTS.md)
- 一次開発ログ（経緯・証拠詳細）: [doc/devlog-0001.md](./devlog-0001.md)
- Git 除外設定: [.gitignore](../.gitignore)
- Lint / Format / 検証スクリプト: [eslint.config.mjs](../eslint.config.mjs), [.prettierrc.json](../.prettierrc.json), [scripts/check_devlog.py](../scripts/check_devlog.py)
