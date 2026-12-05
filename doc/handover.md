# Handover（最新引き継ぎサマリ）

> 本ファイルは [AGENTS.md](../AGENTS.md) および `doc/devlog-XXXX.md` を一次資料（正本）とする最新引き継ぎサマリです（ステータス管理を包含）。矛盾がある場合は正本を優先してください。

- **最終更新**: 2026-12-05 10:56 JST
- **更新AI**: Antigravity (Gemini系モデル / 正確なビルド・バージョン番号は実行環境から取得できないため記載不可)
- **同期元ログ**: `doc/devlog-0001.md` / `[Session: 2026-12-05 10:56 JST (Antigravity)] TASK-002-01初回prefill停止（n_tokens=7168）の記録と15Kルールの訂正`
- **基準コミット**: `d4b0aaa`（未コミット差分あり: `AGENTS.md`, `doc/devlog-0001.md`, `doc/handover.md` / 別ブランチ `feat/formatter-unit-tests` にテスト最小骨子コミット `e482446` を温存）

---

## 1. 現在の状態

- **開発体制（Herdr 連携）**: `/new` 直後の極小追記依頼 `TASK-002-01` でも初回 prefill 中の **`n_tokens = 7,168`（`progress = 0.44`）** で `ggml_vulkan: device lost on Vulkan0`（`ErrorDeviceLost`）が再発したため、「15K 未満のタスク分割＋`-b 1024 -ub 512` で `ErrorDeviceLost` を制御できる」との前提を訂正済み（ref: `devlog-0001 / FACT-20261205-08〜09, [CORRECTION]`）。
- **プロダクト・作業ブランチ状況**:
  - `main`（`d4b0aaa`）: PR #15〜#20 まで本番反映・実機確認済み。Open Issues は `#5` のみ。
  - `feat/formatter-unit-tests`（`e482446`）: `package.json`（`scripts.test`）と `tests/formatter.test.js` の最小骨子（`isAlreadyRenamed` / `extractExtension` の 5 件、`npm test` / `format:check` / `lint` 全通過）をコミット済み・作業ツリー無傷。

---

## 2. 直近の完了事項・訂正事項

- `TASK-002-01` の実測を受け、[AGENTS.md](../AGENTS.md) 第 5.2 / 5.3 節および `doc/devlog-0001.md` を以下内容で訂正した（ref: `devlog-0001 / FACT-20261205-08〜09, [CORRECTION], [DECISION]`）:
  1. 15K 未満・小粒度分割・`/new` 切替は Compaction 回避策として維持するが、`ErrorDeviceLost` 対策にはならない（主因は総トークン量ではなく 1 ディスパッチあたりの GPU 占有時間［1024 tok あたり 36〜42 秒 ≒ `-ub 512` 1 回 18〜21 秒］である可能性が高い）。
  2. `ErrorDeviceLost` 後は `llama-server` プロセスが毒性状態（後続 `n_tokens = 439` で即死）となるため再起動必須。OpenCode リトライ停止には `herdr agent send-keys implementer1 esc esc`（2 連打）を使用する。
  3. `Qwen4-35B-A3B` 維持のまま `-ub 256`（駄目なら `-ub 128`）で占有時間を短縮する効果は未検証。

---

## 3. 未解決課題一覧（Active Open Questions）

- **Q-20261205-03**: 本訂正記録（`AGENTS.md`, `doc/devlog-0001.md`, `doc/handover.md`）の `main` コミット・プッシュ要否（ステータス: Open / 次アクション: ユーザー確認待ち）。
- **Q-20261205-04**: `Qwen4-35B-A3B` での `-ub 256`（→ `-ub 128`）最小再現検証（`TASK-002-01` 相当）と、`feat/formatter-unit-tests`（`e482446`）残りテスト完成の実施順序（ステータス: Open / 次アクション: ユーザー確認待ち）。

---

## 4. 次に担当するLLMが最初に着手すべきこと

1. 本訂正差分（`AGENTS.md`, `doc/devlog-0001.md`, `doc/handover.md`）の `main` コミット・プッシュ指示があれば実施し、`Q-20261205-03` を解決記録する。
2. ユーザー方針（`Q-20261205-04`）に従い、`feat/formatter-unit-tests`（`e482446`）の残り `Formatter.js` テストを `reviewer` 側で完成させるか、または `llama-server` 設定変更（`-ub 256` 等）後の別枠再現検証を行う。

---

## 5. 詳細参照ポインタ

- プロジェクト憲章・Herdr 連携規約: [AGENTS.md](../AGENTS.md)
- 一次開発ログ（経緯・証拠詳細）: [doc/devlog-0001.md](./devlog-0001.md)
- Git 除外設定: [.gitignore](../.gitignore)
- Lint / Format / 検証スクリプト: [eslint.config.mjs](../eslint.config.mjs), [.prettierrc.json](../.prettierrc.json), [scripts/check_devlog.py](../scripts/check_devlog.py)
