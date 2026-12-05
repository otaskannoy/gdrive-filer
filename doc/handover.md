# Handover（最新引き継ぎサマリ）

> 本ファイルは [AGENTS.md](../AGENTS.md) および `doc/devlog-XXXX.md` を一次資料（正本）とする最新引き継ぎサマリです（ステータス管理を包含）。矛盾がある場合は正本を優先してください。

- **最終更新**: 2026-12-05 11:20 JST
- **更新AI**: Antigravity (Claude Sonnet 5.5 系モデル / 正確なビルド・バージョン番号は実行環境から取得できないため記載不可)
- **同期元ログ**: `doc/devlog-0001.md` / `[Session: 2026-12-05 11:20 JST (Antigravity)] Vulkan DeviceLost 回避策の外部情報整理と検証計画（Q-20261205-03クローズ・Q-20261205-04更新）`
- **基準コミット**: `ca31b0c`（`origin/main` 一致。未コミット差分: `doc/devlog-0001.md`, `doc/handover.md` / 別ブランチ `feat/formatter-unit-tests` にテスト最小骨子コミット `e482446` を温存）

---

## 1. 現在の状態

- **開発体制（Herdr 連携）**: `/new` 直後の極小追記依頼 `TASK-002-01` でも初回 prefill 中の `n_tokens = 7,168` で `ErrorDeviceLost` が再発したため、15K 未満分割では防げない（Compaction 回避策に留まる）ことは [AGENTS.md](../AGENTS.md) 第 5.2 / 5.3 節へ反映・`origin/main`（`ca31b0c`）へ push 済み（ref: `devlog-0001 / FACT-20261205-08〜10, [CORRECTION]`）。
- **回避策の検証状況**: 他エージェント報告（`GGML_VK_SERIALIZE_SUBMISSIONS=1` 等）のうち環境変数の存在と「サブミッションのドライバ側タイムアウトが DeviceLost の主因」という趣旨のみ Web 検索要約で確認。約 20 秒閾値・直列化の速度・`-ub 128` 効果・Windows/WDDM への適用は未検証（ref: `devlog-0001 / FACT-20261205-11`）。`llama-server` は現在未起動（`/health` 接続不可）。
- **作業ブランチ**: `main`（`ca31b0c`）。`feat/formatter-unit-tests`（`e482446`）は `package.json`（`scripts.test`）と `tests/formatter.test.js`（5 件）の最小骨子で、`npm test` / `format:check` / `lint` 全通過・作業ツリー無傷。Open Issues は `#5` のみ。

---

## 2. 直近の完了事項

- 訂正記録（`AGENTS.md`・devlog・handover）をユーザーが `main` へ push し `Q-20261205-03` をクローズ（ref: `devlog-0001 / FACT-20261205-10, RESOLVED: Q-20261205-03`）。

---

## 3. 未解決課題一覧（Active Open Questions）

- **Q-20261205-04**: `ErrorDeviceLost` 回避検証と `feat/formatter-unit-tests` 残りテスト完成の実施順序（ステータス: Open）。検証順序は条件 A: `-b 1024 -ub 512` のまま `GGML_VK_SERIALIZE_SUBMISSIONS=1` → 条件 B: `GGML_VK_MAX_NODES_PER_SUBMIT` 併用 → 条件 C: `-ub 256` → `-ub 128` → 条件 D: SYCL。各条件で `llama-server` を再起動し、`TASK-002-01` を `/new` 直後に再送して「`n_tokens = 7,168` 超えの完走可否・prefill tokens/s」を記録する（次アクション: ユーザーが条件 A で再起動後に `/health` を確認して再送）。

---

## 4. 次に担当するLLMが最初に着手すべきこと

1. `llama-server` の `/health` が `ok` であることを確認し、`herdr agent get implementer1` で `idle` を確認、`/new` 後に `/tmp/gdrive-filer-herdr/TASK-002-01/request-B1.txt`（無ければ再作成）の内容を送信して結果を判定する（`esc esc` で停止、`ErrorDeviceLost` 発生時は `llama-server` 再起動必須）。
2. 結果は `doc/devlog-0001.md` へ追記し、実機で効果が確認できた条件のみ `AGENTS.md` へ昇格する。

---

## 5. 詳細参照ポインタ

- プロジェクト憲章・Herdr 連携規約: [AGENTS.md](../AGENTS.md)
- 一次開発ログ（経緯・証拠詳細）: [doc/devlog-0001.md](./devlog-0001.md)
- Git 除外設定: [.gitignore](../.gitignore)
- Lint / Format / 検証スクリプト: [eslint.config.mjs](../eslint.config.mjs), [.prettierrc.json](../.prettierrc.json), [scripts/check_devlog.py](../scripts/check_devlog.py)
