# Handover（最新引き継ぎサマリ）

> 本ファイルは [AGENTS.md](../AGENTS.md) および `doc/devlog-XXXX.md` を一次資料（正本）とする最新引き継ぎサマリです（ステータス管理を包含）。矛盾がある場合は正本を優先してください。

- **最終更新**: 2026-12-05 16:35 JST
- **更新AI**: Antigravity (Claude Sonnet 5.5 系モデル / 正確なビルド・バージョン番号は実行環境から取得できないため記載不可)
- **同期元ログ**: `doc/devlog-0001.md` / `[Session: 2026-12-05 16:35 JST (Antigravity)] 条件A（SERIALIZE_SUBMISSIONS=1）での TASK-002-01 再試行結果と実装レビュー記録`
- **基準コミット**: `9b9b5ae`（`main`、ローカルのみ・未プッシュ。`origin/main` は `ca31b0c`。未コミット差分: `doc/devlog-0001.md`, `doc/handover.md` / 別ブランチ `feat/formatter-unit-tests` は `ae5e5e2`）

---

## 1. 現在の状態

- **開発体制（Herdr 連携）**: 15K 未満分割は Compaction 回避策に留まり `ErrorDeviceLost` 対策にはならない（`n_tokens = 7,168` で再発）ことは [AGENTS.md](../AGENTS.md) 第 5.2 / 5.3 節へ反映・push 済み（ref: `devlog-0001 / FACT-20261205-08〜10`）。
- **条件 A の結果（暫定）**: `-b 1024 -ub 512` のまま `GGML_VK_SERIALIZE_SUBMISSIONS=1` を付与した再試行で、従来停止点 7,168 を越えコンテキスト `15.5K (47%)` まで走行し、`device lost` は出なかったとのユーザー報告。ただし環境変数反映の確認なし・再現 1 回・完了時の応答先頭 3 行未取得・その後無操作で `llama-server` が停止した原因不明のため、効果ありとは確定せず `AGENTS.md` へ昇格しない（ref: `devlog-0001 / FACT-20261205-12〜13`）。外部情報（PR `#26371` 等）も環境変数の存在以外は未検証（ref: `FACT-20261205-11`）。
- **成果物**: `feat/formatter-unit-tests`（`ae5e5e2`）に `tests/formatter.test.js`（`isAlreadyRenamed` / `extractExtension` / `toHalfWidthDigits` / `normalizeDateYyyyMmDd` / `formatDateSlash` / `sanitizeCompanyName`・`sanitizeDocumentTitle`、計 21 件）を保持。`npm test` 21/21 pass・`prettier --check tests/formatter.test.js` OK・`npm run lint` 0（ref: `FACT-20261205-14`）。`npm run format:check` は `tests/` 未対象。
- **ペイン状況**: OpenCode ペイン `w2:p2` は `implementer1` の名前が外れて別セッション（挨拶）になっている。再利用時は `herdr agent rename w2:p2 implementer1` と `/new` が必要。

---

## 2. 直近の完了事項

- 条件 A での `TASK-002-01` 再試行の独立レビューと成果物コミット（`ae5e5e2`）。軽微指摘: `describe` ごとの `loadFormatter()` 重複、テスト名「漢字」に対応ケースなし。

---

## 3. 未解決課題一覧（Active Open Questions）

- **Q-20261205-04**: 条件 A の効果確定（環境変数反映確認・複数回再現）と、`feat/formatter-unit-tests` 残りテスト（未着手メソッド）を `implementer1` 小粒度で続けるか `reviewer` 側で仕上げるかの選択（ステータス: Open）。
- **Q-20261205-05**: 実行後に無操作で `llama-server` が停止した原因の特定（ログ末尾・プロセス消滅かモデル解放のみか。`--sleep-idle-seconds 1800` との関係は可能性のみで未確認）（ステータス: Open / 次アクション: ユーザーが停止時ログを共有）。

---

## 4. 次に担当するLLMが最初に着手すべきこと

1. `Q-20261205-05` のログ確認結果を受け、条件 B（`GGML_VK_MAX_NODES_PER_SUBMIT`）以降へ進むか、条件 A の再現確認を行う。
2. `main`（ローカル `9b9b5ae` 以降）の push 要否をユーザーに確認する（push はユーザー実施の実績あり）。
3. `implementer1` を再利用する場合は、`llama-server` の `/health`（`BypassSandbox: true` で確認）→ ペイン名復旧 → `/new` → 小粒度依頼の順で行い、`esc esc` で停止、`DeviceLost` 後は `llama-server` 再起動必須。

---

## 5. 詳細参照ポインタ

- プロジェクト憲章・Herdr 連携規約: [AGENTS.md](../AGENTS.md)
- 一次開発ログ（経緯・証拠詳細）: [doc/devlog-0001.md](./devlog-0001.md)
- Git 除外設定: [.gitignore](../.gitignore)
- Lint / Format / 検証スクリプト: [eslint.config.mjs](../eslint.config.mjs), [.prettierrc.json](../.prettierrc.json), [scripts/check_devlog.py](../scripts/check_devlog.py)
