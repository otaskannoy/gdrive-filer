# AGENTS.md — プロジェクト運用ルール・確定仕様

本書は、`gdrive-filer` リポジトリを引き継ぐすべての LLM・開発エージェントが作業開始時に最初に参照すべきプロジェクト憲章および確定仕様書です。

---

## 1. プロジェクト概要

- **目的**: Googleドライブ上の書類・レシート（PDF / JPEG）を Google Apps Script (GAS) の定期実行で抽出し、Gemini API (VLM) で中身を解析して自動リネームする。レシートについては同フォルダ内の Excel ファイル（`.xlsx`）へ仕分け区分・決済手段等を含めて自動記帳する。
- **構成**: `clasp` 管理（`rootDir: "src"`）、ビルド不要の純粋 GAS V8 JavaScript（`src/*.js` + `src/appsscript.json`）。

---

## 2. 作業開始時のコンテキスト読み込み手順

1. **最初に本書 (`AGENTS.md`) を読む**: 確定済みの仕様・技術制約・ログ運用ルールを把握する。
2. **次に引き継ぎサマリ (`doc/handover.md`) を読む**: 現在の到達点・未解決課題（`Q-...`）一覧・次アクションを確認する。冒頭の「同期元ログ」と最新 `doc/devlog-XXXX.md` の末尾見出しを比較し、未反映セッションがある場合はその差分だけを読む。
3. **一次資料が必要な場合のみ該当ログを読む**: 詳細な根拠・経緯の確認が必要な場合は、`doc/handover.md` の参照ポインタに従って `doc/devlog-XXXX.md` の該当セクションを確認する。
4. **作業完了時の記録・検証を行う**: 記録対象に該当する作業を行った場合は、最新の `doc/devlog-XXXX.md` 末尾へ追記し、`doc/handover.md` を最新状態へ上書き更新したうえで、`python3 scripts/check_devlog.py` を実行して PASS を確認する。

---

## 3. 開発ログ運用ルール（厳守）

### 3.1 基本ルール・ローテーション・巻末サマリー
1. **開始ファイルと連番形式**
   - 開発ログは `doc/devlog-0001.md` から開始し、ゼロ埋め4桁連番（`doc/devlog-0001.md`, `doc/devlog-0002.md`, ...）で管理する。
2. **追記専用（Append-Only）**
   - ログファイルは**追記専用**とする。過去のセクションを編集・書き換え・削除してはならない。
   - 旧形式で書かれた過去セクションであっても、追記専用の履歴としてそのまま保持し、書き換えない。
3. **訂正ルール**
   - 旧ログの記述に誤りや変更が生じた場合でも、旧ログの本文は直接修正せず、**現在アクティブな最新ログファイルの末尾に新しいセクションとして補正内容を追記**する。
   - 訂正セクションでは、対象となる旧ログファイル名と見出し（日時・トピック）を明記する。
4. **ファイルサイズによるローテーション（512KBルール）と巻末サマリー**
   - 現在アクティブなログファイルのサイズが **512KB（524,288 バイト）以上** に達したら、凍結前に末尾へ **「巻末サマリー（Volume Handover Summary）」** を 1 セクション追記してそのファイルを凍結し、次の追記からは末尾番号を `+1` した新しいログファイル（例: `doc/devlog-0002.md`）を作成して記録を継続する。
5. **`AGENTS.md` への昇格**
   - 将来にわたって守るべき重要な確定事項（設計方針、技術制約、既知の罠と回避策、運用ルール）は、開発ログに埋もれさせず必要に応じて本書（`AGENTS.md`）へ昇格・整理する。

### 3.2 ログ追記ヘッダ書式（必須）
- active log（`devlog-0001.md`, `devlog-0002.md`, ... の最大連番ファイル）に新しいセッションを追記する場合は、各セッション冒頭に必ず以下の3項目をこの順序で記載する。
  - `- **担当AI**: <AI名または実行主体> (AIモデル名 バージョン)`
  - `- **議論テーマ**: <このセッションで扱う論点の要約>`
  - `- **前提確認**:`
- `前提確認` には、参照した `AGENTS.md`・`doc/handover.md`・確認した既存ログの範囲に加え、参照しなかった過去巻や参照できなかった資料がある場合はその理由を箇条書きで正直に記載する。
- 上記3項目は空欄のまま残してはならない。不明な場合は「未確認」「不明」「該当なし」などと書かず、**何が確認できていないかを具体的に記載する**。
- レビュー、Handover、合意案、補足、訂正のいずれの種類の追記でも、このヘッダ書式を省略しない。
- 過去ログのヘッダ欠落を見つけた場合は、既存本文を書き換えず、新しいセクションとして **「ヘッダ欠落補足」** を追記する。
- **推奨テンプレート**:
  ```markdown
  ## [Session: YYYY-MM-DD HH:MM JST (<AI名>)] <セッション概要>

  - **担当AI**: <AI名または実行主体> (AIモデル名 バージョン)
  - **議論テーマ**: <このセッションで扱う論点の要約>
  - **前提確認**:
    - `AGENTS.md` 全文および `doc/handover.md`（同期元: ...）を確認した。
    - `doc/devlog-XXXX.md` の直近セッションを確認した（過去巻・既凍結セクションは `AGENTS.md` と `doc/handover.md` に集約済みのため未参照 等、実際の確認範囲と未参照理由を記載）。
  ```

### 3.3 議論ログの証拠分類ルール・ID採番・クローズ管理（必須）
- 新規セッションでは、実質的な発言を必ず `[FACT]`、`[PROPOSAL]`、`[OPEN]` のいずれかに分類する。
- 確定済み決定は `[DECISION]`、過去提案・記述の誤り訂正は `[CORRECTION]` として記録できるが、いずれも根拠を明示する。
- `[FACT]`: リポジトリ内ドキュメント、既存ソース、ユーザー明示指示、実行コマンド結果などで確認済みの事実に限定し、ID と根拠を付ける。
- `[PROPOSAL]`: 根拠となる `[FACT-ID]` または外部情報を必ず併記する。根拠がない場合は `根拠なし・要検証` と明記し、要検証フラグを付ける。
- `[OPEN]`: 未確定事項として `Q-ID`、質問、ステータス、次アクションを付ける。不確かな情報は `〜の可能性がある（未確認）` と明示し、事実として扱わない。
- **ID採番ルール**: 巻やセッションをまたいだ重複採番を防ぐため、新規の ID は原則として日付プレフィックス付きの **`FACT-YYYYMMDD-##`** / **`Q-YYYYMMDD-##`**（例: `FACT-20261129-01`, `Q-20261129-01`）を使用する（既存の `FACT-001`〜`004`, `Q-001`, `Q-002` は旧履歴としてそのまま参照可）。
- **クローズ管理**: `[OPEN]` で起票した `Q-...` が解決した場合は、後続セッション内に **`[RESOLVED: Q-...]`**（または `[DECISION]` 内に解決対象 ID を明記）として根拠付きで記録し、あわせて `doc/handover.md` の未解決課題一覧から削除する。
- ログに記載のない情報、リポジトリで確認していない情報、外部情報を参照していない情報を、事実として述べてはならない。
- 旧ログ本文は追記専用の履歴として保持し、旧形式の過去セクションは書き換えない。

### 3.4 `doc/handover.md`（最新引き継ぎサマリ）運用ルール
- `doc/handover.md` は上書き更新する唯一の現在スナップショット（従来のステータス管理を包含）とし、コンテキスト圧迫を防ぐため **目安 200 行以内・16KB 以内** を維持する。
- 一次資料（正本）は `AGENTS.md` と `doc/devlog-XXXX.md` であり、`doc/handover.md` との間に矛盾が生じた場合は正本を優先し、`doc/handover.md` を修正する。
- 冒頭には必ず同期メタ情報（`- **最終更新**:`, `- **更新AI**:`, `- **同期元ログ**:`［ファイル名および最終 `[Session: ...]` 見出し］, `- **基準コミット**:`）を記載し、本文中の各項目にも出典 ID（例: `devlog-0001 / FACT-20261129-01`）を併記する。
- 解決済みの `Q-...` や `AGENTS.md` へ昇格済みの恒久仕様は `doc/handover.md` から削除して肥大化を防ぐ。

### 3.5 記録トリガー・機密情報禁止・機械検証
- **記録対象**: コード・設定変更、設計判断・仕様確定、調査で判明した制約、不具合修正、別 LLM への Handover を対象とし、各セッションに **関連コミット**（未コミット時は「未コミット」）と **変更ファイル一覧** を記載する。単なる質疑応答や軽微な誤字修正のみの場合は追記を必須としない。
- **機密情報・個人情報の記載禁止**: APIキー、OAuth トークン、実フォルダ ID、実際のレシート明細・個人名・カード番号などの機密データ・個人情報は、`doc/devlog-XXXX.md` および `doc/handover.md` に一切記載しない（必要時は必ずマスク・抽象化する）。
- **機械検証**: 開発ログまたは引き継ぎサマリを更新した際は、必ず `python3 scripts/check_devlog.py` を実行して追記専用・ヘッダ書式・`handover.md` 同期・サイズ上限・機密混入がないことを検証する。

---

## 4. 確定済みアーキテクチャ・技術制約（昇格済み事項）

### 4.1 設定管理・セキュリティ
- APIキーやフォルダIDはソースコードに直書きせず、`PropertiesService.getScriptProperties()` のみで管理する。
  - 必須: `GEMINI_API_KEY`, `RECEIPT_FOLDER_ID`, `DOCUMENT_FOLDER_ID`
  - 任意: `EXCEL_FILE_NAME`（デフォルト `家計簿_レシート記録.xlsx`）, `GEMINI_MODEL`（デフォルト `gemini-3.8-flash`）, `BACKUP_FOLDER_ID`（未設定時はレシートフォルダ配下の `backup` サブフォルダ）, `NOTIFICATION_EMAIL`（通知先・未設定時は通知無効）, `COMPANY_DICT_FILE_NAME`（デフォルト `gdrive-filer-名寄せ辞書.xlsx`）
  - 自動管理: `PENDING_RECEIPT_RENAMES`（リネーム未完了退避マップ）, `NOTIFICATION_LAST_RECORDED_AT`（最終通知済み記録日時ウォーターマーク）
- `.clasp.json` や `.clasprc.json` は `.gitignore` 対象であり、Git へコミットしない（テンプレートは `.clasp.json.example`）。
- `src/appsscript.json` 以外のルート配下ファイル（`AGENTS.md`, `doc/` 等）は `rootDir: "src"` により `clasp push` 対象外。

### 4.2 対象ファイル・リネーム仕様
- **対象MIMEタイプ**: `application/pdf`, `image/jpeg`（`.xlsx` 等は無視）。
- **未処理判定**: `/^\d{8}-[^-]+-\d+円?(?:-[^-]+)?(?:_\d+)?\.(pdf|jpe?g)$/i` に一致しないファイルを未処理とする（スキャナ由来の大文字拡張子 `.PDF` / `.JPG` を維持した際の無限再処理、および既存の旧3セグメント・円なしレシート・書類の再リネームを防ぐため `i` フラグ必須）。
- **リネーム形式**: レシートは `YYYYMMDD-会社名-金額円.拡張子`、書類は `YYYYMMDD-会社名-金額円-タイトル.拡張子`（いずれも元の拡張子を維持、重複時は `_1`, `_2` 付与）。
- **サニタイズ**: 会社名（最大50文字）・書類タイトル（最大30文字）とも共通サニタイズ（`Formatter.sanitizeFileNameSegment`）で `\ / : * ? " < > | -` 等の禁止文字は除去するが、日本語長音記号 `ー`（U+30FC）は必ず保持する。不明時は日付 `00000000`・会社名 `不明`・金額 `0`・タイトル `不明`。

### 4.3 Gemini API (VLM) 解析
- スキャン時の仮ファイル名や Drive 標準 OCR には頼らず、PDF / JPEG バイナリを `inlineData` として Gemini API へ直接送信する。
- `responseMimeType: 'application/json'` + `responseSchema` による構造化出力を使用し、APIキーは URL クエリではなく `x-goog-api-key` ヘッダで渡す。
- **ポイント利用レシートの金額（Issue #30）**: Gemini には `totalAmount`（差し引き前の税込合計）・`pointsUsed`（利用額のみ。付与・残高・値引きは除外）・`paidAmount`（明記された支払額、なければ `null`）を読み取らせ、引き算はさせない。`Formatter.resolveReceiptPayment` が実際の支払額 `amount` を決定し（明記された支払額を優先、なければ合計−利用額、全額ポイントは `0`）、ファイル名・Excel・重複判定・通知・月次集計で共通利用する。関係を判断できない場合は差し引かず税込合計を採用し、`console.warn` で警告する。利用額は「主な品目」末尾へ `（ポイント3000円利用）` と付記し、差し引いていない場合は `（ポイント3000円利用・未差引）` とする。過去の記帳分は遡及修正しない。
- **スキャン異常検出（Issue #32）**: Gemini には計算させず、観測事実として `itemAmounts`（明細行ごとの金額配列・値引き負数）・`hasTotalSection`（合計・お預り・お釣り等の有無）・`bottomVisible`（末尾まで写っているか）を返させ、`totalAmount` は合計欄がなければ明細から推測せず `0` を返させる。`Formatter.detectScanAnomalies(raw, payment)` が (1) `金額0円`（`total > 0 && pointsUsed > 0 && pointsDeducted === true` の全額ポイント払いは除外） (2) `合計欄なし` (3) `明細と合計の不一致`（`itemsSum * 0.9 - 100 <= total <= itemsSum * 1.2 + 100` の範囲外） (4) `下端切れ疑い` を判定する。`paymentWarning`（Issue #30 のポイント内訳不一致・未差引）はスキャン異常に含めない。

### 4.4 Excel (`.xlsx`) 更新仕様・処理順序
- 家族が Excel で直接開く運用を妨げないよう、Google スプレッドシートへ置き換えずフォルダ内の `.xlsx` のファイル ID を維持して上書き更新する。
- 更新手順（Drive API v3）:
  1. 既存 `.xlsx` を一時スプレッドシートへ変換コピー（共有フォルダ汚染防止のため `parents` 無指定。新規時は `SpreadsheetApp.create` + ヘッダー書込）。
  2. `CONFIG.EXCEL_SHEET_NAME` シートを取得（不在時は新規作成）し、解析済み全行を末尾に一括追記して `SpreadsheetApp.flush()` で確定。
  3. Drive API v3 の `export` エンドポイント（`UrlFetchApp` + `ScriptApp.getOAuthToken()`）で `.xlsx` バイナリを取得。
  4. 既存 `.xlsx` 上書き直前に、元の `.xlsx` バイナリをそのまま `*_backup_yyyyMMdd_HHmmss.xlsx` として世代コピー保存し、作成から **7日間** を経過した管理対象バックアップをゴミ箱へ自動整理する（保存先は `BACKUP_FOLDER_ID` またはレシートフォルダ配下の `backup` サブフォルダ）。
  5. `Drive.Files.update` で既存ファイル ID を維持したままバイナリ上書き（新規時は `Drive.Files.create`）。
  6. `finally` ブロックで `Drive.Files.remove` により一時スプレッドシートを確実に完全削除。
- **運用上の注意**: Sheets 往復により Excel 固有の高度な書式・条件付き書式・マクロ等は失われる可能性があり、また人間の同時編集は `LockService` で防げないため、バッチ実行時間帯の Excel 編集を避ける運用とする。
- **タイムゾーン統一（JST 固定）**: `.xlsx` ↔ 一時スプレッドシート変換による 9 時間ズレ（UTC+0 混入）を防ぐため、`ExcelService` での読取時は一時シート自身の `spreadsheet.getSpreadsheetTimeZone()` を取得しつつ表示文字列（`getDisplayValues()`）を優先して `sheetTimeZone` フォールバックで正規化し、追記時は `spreadsheet.setSpreadsheetTimeZone('Asia/Tokyo')` の設定と `日付`・`記録日時` 列へのテキスト書式 `'@'` 適用を行う。
- **重複の疑い警告列（Issue #14）**: 9列目 `警告` 列にテキスト値 `⚠️` を付与する方式とする（書式は Sheets 変換で失われ得るため使わない）。既存シートの9列目ヘッダー不在時は `ExcelService` 側で自動補完し、日付（`Date`/文字列両対応）・サニタイズ済み店舗名・税込金額の3項目一致（3項目すべて `不明`/`0` の行は除外、同一バッチ内は先着1件通常・2件目以降 `⚠️`）で判定し、記帳・リネーム自体はスキップしない。
- **警告列の異常理由共存と再スキャン差し替え上書き（Issue #32）**: 10列目は追加せず、9列目 `警告` 列へ `要確認:理由・理由` を書く（重複時は `⚠️ 要確認:理由・理由`）。書式知識は `Formatter.buildWarningCell` / `parseWarningCell` に集約する。再スキャンしたファイルを `再_<現在のファイル名>`（`再＿` 可、NFC 正規化・拡張子違い許容）で投入すると、`ExcelService.planRescanReplacements_` / `findRescanTargetRow_` がファイル名一意一致かつ `要確認:` 付きまたは `0` 円の行に限って全 9 列を上書きする（上書き対象行自身は重複照合から除外。正常行は上書きせず、未特定時は末尾追記＋`差替え対象なし` を付与。元ファイルは自動削除しない）。
- **重要順序**: レシートバッチでは記帳漏れを防ぐため、**先に `.xlsx` 更新を完了させてから**ファイルをリネームする。

### 4.5 GAS制限・レート制限対策・大型書類PDF部分抽出（Issue #21）
- 1回あたり最大 `20` 件 (`MAX_FILES_PER_RUN`)、APIリクエスト間 `4000ms` 待機 (`API_WAIT_MS`)、`15MB` 以上スキップ (`MAX_FILE_SIZE_BYTES`)、4分30秒実行時間ガード (`MAX_EXECUTION_MS`)、`LockService` による多重起動防止、HTTP 429/500/503 リトライ。
- トリガーは `runReceiptBatch`（レシート用）と `runDocumentBatch`（書類用）を独立登録する（`runDocumentBatch` は `PdfService` の非同期実行完了までロックを保持するため `withScriptLockAsync_` を使用）。
- **書類 PDF（15MB以上〜50MB以下）の部分抽出**:
  - 対象範囲は書類バッチ（`runDocuments` / `GeminiService.analyzeDocument` 経路）の PDF のみに限定し、レシートバッチ（`runReceipts`）および 15MB 未満既存フローは変更しない。
  - `15MB` 以上〜`50MB` 以下（`MAX_PDF_PARTIAL_SOURCE_BYTES`）の書類 PDF は、`src/PdfService.js` が先頭 `3` ページ（`PDF_PARTIAL_EXTRACT_PAGES`）を切り出して `15MB` 未満なら `GeminiService.analyzeDocument` へ渡す（リネームは元ファイルへ実施）。切り出し後も `15MB` 以上なら `3 → 2 → 1` ページへ縮小再試行し、1 ページでも `15MB` 以上、または暗号化・解析不可 PDF はスキップして後続ファイルへ継続する。処理不能な大型 PDF による通常書類の飢餓を防ぐため、1 実行あたりの大型 PDF 採用上限は `2` 件（`MAX_PDF_PARTIAL_FILES_PER_RUN`）とする。
  - **同梱ライブラリと完全性管理**: `src/vendor/pdf-lib.min.js` として `@cantoo/pdf-lib@2.11.1`（MIT、`dist/pdf-lib.min.js`、`616,746` バイト）を外部 CDN 非依存・無改変で同梱する（GAS V8 の `setTimeout` / `clearTimeout` 不在は `PdfService.ensureRuntimeShims_` で `globalThis` へ補完する。GAS は実行ごとにコンテキストが新規のため他スクリプトへの悪影響はない）。npm `dist.integrity` は `sha512-lYuRJFfXgoP8WVE8HYSeoLfDcnSXmjMLmdZS7YvmYHngbcZfiqDOruHrZBqjYizkrNa4ad1yW4WCrPYyb26T3Q==`、同梱 `src/vendor/pdf-lib.min.js` の SHA-256 は `2294a0bb8742d8948ae2d49a60cb6a3600c0b5deae6de198e57fb368d1b79ba9`（`.prettierignore` および `eslint.config.mjs` で除外して改変を防止）。

### 4.6 記帳明細メール通知・月次レポートタスク（Issue #13 / #24 / #25）
- レシートバッチとは独立した通知タスク `runNotificationTask`（`src/NotificationService.js`）として実行し、トリガーはユーザーが GAS エディタから**手動で登録**する（`setupTriggers()` / `clearTriggers()` の自動登録・削除対象には含めない）。
- `ExcelService.readReceiptRows` で一時スプレッドシート経由（`finally` で確実削除）により `.xlsx` を読み取り、8列目の「記録日時」（`Date` 型・旧 `HH:mm` 形式・新 `yyyy/MM/dd HH:mm:ss` 形式を統一正規化）が `NOTIFICATION_LAST_RECORDED_AT` より後の行を抽出する（初回未設定時は有効行すべてが対象）。
- `NOTIFICATION_EMAIL` 未設定または未通知明細が 0 件の場合はメールを送信せず、ログ記録のみ行って終了する。
- 1 件以上ある場合のみ `MailApp.sendEmail` で区分別（`家計`・`事業用` 固定順）・決済手段別（小計降順→件数降順→コードユニット昇順）集計サマリー、`警告` 列・合計金額・Excel URL・レシートフォルダ URL を含む HTML メール（動的文字列は `Formatter.escapeHtml` 適用）およびプレーンテキストフォールバックを送信し、**送信成功後にのみ**最大記録日時でウォーターマークを更新する（at-least-once）。
- **スキャン異常時の通知仕様（Issue #32）**: 異常 0 件時は従来件名 `[gdrive-filer] レシート記帳通知: N件 (YYYY-MM-DD)` を維持する。1 件以上ある場合は `【異常あり】[gdrive-filer] レシート記帳通知: N件中M件要確認 (YYYY-MM-DD)` とし、本文先頭にファイル名・異常理由・Drive リンク（異常行のみ `DriveService.findFileByNameInFolder` で解決、失敗時はフォールバック文言）と `再_` 差し替え手順をまとめる。重複件数 `warningCount` は `parseWarningCell(item.warning).isDuplicate` で数える。
- セキュリティと権限: `checkConfig()` や実行ログにはメールアドレス本体を出力せず（設定有無のみ表示）、`src/appsscript.json` に `https://www.googleapis.com/auth/script.send_mail` スコープを付与する。
- **月次レポートタスク `runMonthlyReportTask`（`src/ReportService.js`, Issue #25）**:
  - トリガーは手動登録のみ（`setupTriggers()` / `clearTriggers()` 対象外）とし、既定の対象月は `Asia/Tokyo` 基準の前月（1 月実行時は前年 12 月へ年跨ぎ、任意の `YYYY/MM` 引数指定可）とする。
  - 月判定は 1 列目「日付（購入日）」基準とし、重複警告（`⚠️`）行も合計に含めつつ警告件数と注記を併記する。加えて Issue #32 対応として `anomalyCount`（`要確認:` 付き）と `zeroAmountCount`（金額 `0` かつ `主な品目` が `/（ポイント\d+円利用）$/` で終わらない行、`・未差引` は除外しない）を全体件数直後・重複注記前に赤太字で注記表示する（件名は不変）。区分別・決済手段別集計は `NotificationService.buildSummaries` を共通利用（現行 2 値区分：`事業用` 以外は `家計`）、構成比（%）は小数第 1 位四捨五入（合計 0 円時は `0.0%`、丸め誤差注記あり）、前月比（`±¥` / `±%`、前月 0 円時は `—`）、店舗別上位 10 件は `CompanyNormalizer`（NFKC → 法人格・括弧略称削除 → 記号空白削除［英字大小・`ー`保持］＋任意の名寄せ辞書 `gdrive-filer-名寄せ辞書.xlsx`［シート `店舗名` / 先頭シートフォールバック、小文字キー完全一致・1パス照合・重複先勝ち、未登録店舗は辞書存在時のみ `console.log` 出力］）で集計する。
  - 送信先は `NOTIFICATION_EMAIL` を共用し（未設定・`.xlsx` 不在・対象 0 件時はログ記録のみで安全終了、メールアドレス本体非ログ化）、`NOTIFICATION_LAST_RECORDED_AT` ウォーターマークには一切干渉しない。

### 4.7 開発・検証上の教訓（GAS / Sheets 境界チェック）
- **暗黙の型変換・TZ 決定の排除**: Sheets へ書き込む日時・日付・コード文字列は暗黙のシリアル型変換を防ぐため `setNumberFormat('@')` 等で型を明示し、シート由来の `Date` 読取時は `CONFIG.TIMEZONE` を決め打ちせず `getDisplayValues()` と `spreadsheet.getSpreadsheetTimeZone()` のどちらが正本かを設計時に必ず確認する。
- **モックテストでの TZ 不一致網羅と限界明示**: ローカルモック検証では「シート TZ ≠ スクリプト TZ（例: `Etc/GMT` vs `Asia/Tokyo`）」の異常系を必須テストケースに含めつつ、Google Drive 変換・Sheets 型推論の実挙動はモックで保証できない前提で扱う。
- **実機テスト手順の具体化**: GAS 実機テスト手順には抽象的な成功確認ではなく、具体的な値の突合条件（例: Excel 最新行の記録日時と `NOTIFICATION_LAST_RECORDED_AT` が JST で時分まで一致すること）を明記する。

---

## 5. Herdr マルチエージェント運用ルール（implementer / reviewer 連携）

外部モデル（NEON 等）のトークン消費を抑えつつ正確性を維持するため、仕様確定済みの実装・修正・定型調査をローカル LLM ペインへ委譲し、レビュー担当（`reviewer`）と実装担当（`implementer1`）の二役で開発を進める運用を採用する。

### 5.1 役割分担と権限境界
- **`reviewer`（外部モデル等）**:
  - 計画・引継ぎ・未解決課題からのタスク選定、1〜2 ファイル単位への依頼分割、受入条件・実行すべき検証コマンドの明示。
  - `implementer1` の回答・実差分（`git diff` / `git status`）・検証結果の独立レビュー。
  - 共有記録（`doc/devlog-XXXX.md`, `doc/handover.md`）の更新（書き手は常に `reviewer` のみに固定）。
  - 許可された範囲でのローカルコミットおよび PR 作成。
  - 同一論点での指摘往復は最大 **3 回** を上限とし、合意できない場合や仕様判断が必要な場合は保留して人間へエスカレーションする。
- **`implementer1`（OpenCode + `Qwen4-35B-A3B` `-fa auto` / `-c 65536`（FMV 既定） / 思考オフ / `--parallel 1`）**:
  - 依頼された `src/*.js` 等への実装・修正、`npm run format:check`・`npm run lint`・Node.js `vm` 検証の実行。
  - 応答先頭に 3 行コードブロック（`回答ID: <依頼ID>` / `状態: 完了|判断待ち|未完了` / `照合番号: <照合番号>`）を記し、変更範囲・検証結果・未確認事項を返却する。
  - 共有記録（`doc/devlog-XXXX.md`, `doc/handover.md`）および Git 操作（`commit` / `push` / `checkout` 等）は原則行わない（依頼文に `実装担当が書いてよい共有記録: なし` を明記する）。
- **人間必須（自律作業から除外）**:
  - 仕様・受入条件・優先順位の決定、`main` マージ、`clasp push --force`、OAuth 再認可、GAS 実機テスト（Drive / Sheets 変換・メール送信等の実挙動確認）、秘密情報の外部送信、承認画面への自動入力。

### 5.2 ローカル LLM（`implementer1`）向け設計・タイムアウト基準
- **直列実行（`--parallel 1`）**: 未解決の依頼は同時に 1 件のみ送信する。
- **タスク切替ごとの `/new` 必須**: Qwen4（`implementer1`）を使用する場合は、前タスクの会話コンテキストを持ち越さないため、タスクを切り替えるたびに必ず `/new` を実行してから新しい依頼を送信する。
- **小粒度分割基準（Compaction 回避）**:
  - 1 回の依頼は「1〜2 ファイル変更・単一目的・3〜5 メソッド単位分割・チャンクごとの `/new` 切替」（長大ファイル読込や全面新規実装を避ける）を維持する。これは **Compaction（会話要約）回避策としてのみ** 有効であり、Vulkan `ErrorDeviceLost` 対策にはならない。
  - 2026-12-13 の 155H 実務検証では、`n_ctx=65536` 下で OpenCode の自動 Compaction が約 `49K (75%)` 付近で発動することを確認した。新規テスト作成を委譲する場合は、共通 `vm` ヘルパー化（`src/Config.js` の `const ConfigService` 上書きを避けるため `vm.runInContext` 後に `Object.assign(exports.ConfigService, ...)` で差し替え）と「単体テスト／`run()` 統合テスト」の `/new` 分割を明示し、各チャンクを `49K` 未満に収める（155H 新設定 `--cache-ram 2048 --ctx-checkpoints 8`・`title` 停止・`"reasoning_effort": null`・電源モード「最適なパフォーマンス」により `11.6〜12.0 tok/s`、HTTP 500 0 回、`ErrorDeviceLost` 0 回を確認）。
- **FMV Vulkan 構成と `ErrorDeviceLost` 対策（2026-12-06〜07 確定）**:
  - 従来の Vulkan `ErrorDeviceLost` の引き金は、他プロセスが GPU を同時使用している状態での prefill（Windows WER `LiveKernelEvent 141`、停止直前のコミット急膨張はリセット処理に伴う結果）と特定された。
  - FMV 確定構成では Intel グラフィックスドライバー `32.0.101.9175` ＋ `GGML_VK_MAX_NODES_PER_SUBMIT=1` ＋ `GGML_VK_DISABLE_COOPMAT=1`（`GGML_VK_SERIALIZE_SUBMISSIONS` は既定 off）および `n_ctx=65536`（OpenCode `limit.context: 65536`）を適用する。64K 化により `SMOKE-20261207-01`（19.5K / 13 分 45 秒 / `5.4 tok/s`）および `TASK-002-01-FMV-64K`（24.1K / 20 分 7 秒 / `5.5 tok/s`）のいずれも Compaction 0 回・`ErrorDeviceLost` 0 回で完走した。
  - よって **タスク切替ごとの `/new` 必須および小粒度分割を前提に、FMV 構成での編集系委譲を再開** する（なお長時間連続稼働時のメモリ安定性は運用を通じて継続監視する）。
  - コンテキスト量の判断は OpenCode の表示値ではなく `llama-server` 側の `n_tokens` / `n_prompt_tokens` で行う（表示はサーバー側より約 2.7K 少ない）。
  - 万一 `ErrorDeviceLost` が再発した場合の残確認候補は (1) SYCL バックエンド (2) `-fa` オフ (3) `-ub 128` の順とする。
- **待機タイムアウトと再ロード**:
  - 正確性最優先・遅さ許容方針に基づき、`herdr agent prompt ... --wait --timeout <ms>` の待機上限は読み取り系 **20〜25 分（`1200000`〜`1500000ms`）**、編集・検証系 **30〜40 分（`1800000`〜`2400000ms`）** を基準とし、`--sleep-idle-seconds 1800`（30 分無通信解放）後の初回はモデル再ロード時間（約 40〜50 秒）も考慮する。

### 5.3 Herdr 0.9.5 実行手順と一時ファイル隔離
1. **開始・送信前照合**: 対象 Git 作業ツリー・ブランチ・開始コミット・未コミット差分を確認し、`herdr agent get implementer1` で接続先・`pane_id`・`foreground_cwd`・`agent_status`（`idle` または `done` のみ送信可）・`completion_seq` を記録・照合する。また、タスクを切り替える場合は送信前に必ず `/new` で新規セッションへ切り替える。
2. **作業ツリー外への隔離**: 依頼文、送信状態記録、標準出力／標準エラーログ、結果・締め退避用の一時記録は Git 作業ツリー外（`/tmp/gdrive-filer-herdr/`）または `.gitignore` 済みの `.herdr-tmp/` に保存し、未追跡ファイルとして差分へ混入させない。
3. **送信・待機・回答回収**: `herdr agent prompt implementer1 ... --wait --timeout <ms>` 完了後、`herdr agent get implementer1` で `pane_id` 一致と `completion_seq` 前進を確認し、`herdr agent read implementer1 --source recent-unwrapped --lines 120` で先頭 3 行と回答本文を一意に回収する。
4. **異常時の保留**: `blocked` / `unknown` / `agent_prompt_stalled` / `timeout` / `pane_id` 変化が起きた場合は再送せず、送信試行記録とペイン画面（待機中は `--source visible`）を照合して待機または人間へ引き継ぐ。`ErrorDeviceLost` が一度発生すると `llama-server` プロセスが生存していても `Vulkan0` が毒性状態となり後続リクエストが即死（`vk::Queue::submit: ErrorDeviceLost`）するため **`llama-server` の再起動が必須** である。また OpenCode が `ETIMEDOUT` / `ECONNRESET` / `ErrorDeviceLost` リトライループに入った場合は `herdr agent send-keys implementer1 esc esc`（短時間の 2 連打。単発 `esc` では中断しない場合がある）でリトライを停止し、作業ツリー未変更を確認して人間へ報告する。

---

## 6. コミット粒度・PR 作成・Gemini コードレビュー運用

### 6.1 コミット粒度・コミットログ規約
- **1 コミット = 1 つの論理的な目的**: 仕様変更・機能単位・不具合修正・リファクタリング・ドキュメント／運用ルール更新など、変更の目的ごとに意味のある粒度へ分割してコミットする（無関係な変更を 1 コミットに混ぜない）。
- **修正内容・目的・判断根拠をセットで記録**: 各コミットのメッセージ本文に、**修正内容（何を変えたか）**・**目的（何のために変えたか）**・**判断根拠（なぜその設計・修正を選んだか）** をセットで残し（関連する開発ログ `doc/devlog-XXXX.md` の記録も含め）、コミットログを見るだけで修正の意図が読み取れるようにする。

### 6.2 PR 作成・Gemini コードレビュー運用
- **初回 PR 作成時**: 自動で Gemini レビューが実行されるため、PR 作成後 **180 秒待ってから**レビュー結果を取得・確認する。
- **PR 更新（追加 push）時**: 自動レビューは起動しないため、PR へ `/gemini review` をコメントしてレビューを起動し、同様に **180 秒待ってから**結果を取得・確認する。
- 待機時はシェルの `sleep` ではなくタイマー機能（`schedule` 等）を用い、レビュー指摘への対応後に再 push した際も上記手順で再レビューを確認する。
