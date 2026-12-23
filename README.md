# gdrive-filer

Googleドライブの指定フォルダに保存された書類・レシート（PDF / JPEG）を Google Apps Script (GAS) の定期実行で抽出し、**Gemini API (VLM)** で中身を解析して自動リネームするシステムです。  
レシートについては、リネームに加えて同フォルダ内の **Excel ファイル（`.xlsx`）** のファイルIDを維持したまま、仕分け区分・決済手段・購入品目を含めて自動記帳します。


---

## 全体図

![gdrive-filer のしくみ](doc/images/gdrive-filer-overview.png)

運用の流れとデータ連携の詳しい説明は [全体図：gdrive-filer のしくみ（Discussion #18）](https://github.com/otaskannoy/gdrive-filer/discussions/18) にあります。

---

## 主な機能

- **トリガー分離バッチ実行**:
  - `runReceiptBatch`: レシートフォルダを解析し、`.xlsx` へ一括記帳＋自動リネーム
  - `runDocumentBatch`: 書類フォルダを解析し、自動リネーム
  - `runNotificationTask`: `.xlsx` に記帳済みで未通知の明細を抽出し、区分別・決済手段別の集計サマリー付きHTMLメールで通知（手動トリガー登録用・対象0件時はログ記録のみ行って終了）
  - `runMonthlyReportTask`: `.xlsx` 記帳データを1列目「日付（購入日）」基準で月次集計（全体・区分別構成比・前月比・決済手段別・上位10店舗）し、HTMLメールで通知（手動トリガー登録用・`NOTIFICATION_LAST_RECORDED_AT` 非干渉）
- **VLMによる直接解析**: ファイル名やDrive標準OCRに依存せず、PDF / JPEG バイナリを Gemini API (`responseMimeType: 'application/json'` + `responseSchema`) へ直接送信して構造化抽出。
- **Excel (`.xlsx`) 維持更新**: Drive API v3 を使って一時Googleスプレッドシート経由で末尾一括追記し、元の `.xlsx` ファイルIDを保ったままバイナリ上書き更新（共有フォルダ上の家族のExcel利用を妨げません）。
- **GAS制限・レート制限対策**:
  - 1回の実行あたり最大 **20件** 処理 (`MAX_FILES_PER_RUN`)
  - リクエスト間に **4秒** 待機 (`API_WAIT_MS`)
  - **15MB以上** のファイルはスキップ (`MAX_FILE_SIZE_BYTES`)。ただし書類バッチの PDF（**50MB以下**, `MAX_PDF_PARTIAL_SOURCE_BYTES`）は同梱の `@cantoo/pdf-lib` で先頭最大 3 ページ（`PDF_PARTIAL_EXTRACT_PAGES`、超過時は 3→2→1 へ縮小）を部分抽出し、15MB 未満になった場合のみ解析対象とする（1 実行あたり大型 PDF は最大 2 件 `MAX_PDF_PARTIAL_FILES_PER_RUN` までに制限し、暗号化・解析不可・1 ページでも 15MB 以上はスキップ）
  - GAS 6分制限手前（4分30秒）で安全終了 (`MAX_EXECUTION_MS`)
  - `LockService` による多重起動防止、429/5xx 発生時のバックオフリトライ

---

## ディレクトリ構成

```text
gdrive-filer/
├── .gitignore              # .clasp.json や認証情報・OS一時ファイルを除外
├── .gitattributes          # Windows/WSL間の改行コード(LF)を統一
├── .claspignore            # src/ 配下の .js と appsscript.json のみ push
├── .clasp.json.example     # clasp 設定テンプレート（scriptId と rootDir）
├── AGENTS.md               # 後続LLM向けプロジェクト確定仕様・ログ運用ルール
├── README.md               # 本ドキュメント
├── doc/
│   ├── devlog-0001.md      # 追記専用の開発ログ（512KB到達ごとに連番+1）
│   └── handover.md         # 最新引き継ぎサマリ・未解決課題一覧（上書き更新）
├── scripts/
│   └── check_devlog.py     # 開発ログ・handoverの機械検証スクリプト
└── src/
    ├── appsscript.json     # GASマニフェスト（V8, Asia/Tokyo, Drive API v3, OAuthスコープ）
    ├── Config.js           # 定数 (CONFIG) および PropertiesService 管理 (ConfigService)
    ├── Formatter.js        # 日付・会社名・金額・重複回避ファイル名整形 (Formatter)
    ├── CompanyNormalizer.js # 店舗・会社名のルール正規化および名寄せ辞書照合 (CompanyNormalizer)
    ├── PdfService.js       # 15MB超書類PDFの先頭ページ部分抽出 (PdfService)
    ├── DriveService.js     # フォルダ走査・未処理判定・リネーム・検索 (DriveService)
    ├── GeminiService.js    # Gemini API 構造化出力クライアント (GeminiService)
    ├── ExcelService.js     # Drive API v3 による .xlsx 変換・追記・読取・上書き (ExcelService)
    ├── NotificationService.js # 未通知レシート明細抽出・HTMLメール送信 (NotificationService)
    ├── ReportService.js    # 月次レシート集計・HTMLメールレポート送信 (ReportService)
    ├── BatchProcessor.js   # レシート / 書類バッチの制御 (BatchProcessor)
    ├── Main.js             # トリガー・通知・セットアップ確認用エントリポイント
    └── vendor/
        └── pdf-lib.min.js  # @cantoo/pdf-lib@2.11.1 (MIT) 無改変UMDビルド同梱
```

---

## 仕様詳細

### 対象ファイルと未処理判定
- **対象MIMEタイプ**: `application/pdf`, `image/jpeg`（`.xlsx` など他形式は無視）
- **未処理判定正規表現**: `/^\d{8}-[^-]+-\d+円?(?:-[^-]+)?(?:_\d+)?\.(pdf|jpe?g)$/i`
  - 上記に一致**しない**対象ファイルを未処理として抽出します（既存の円なし旧形式リネーム済みファイルも処理済みとして維持します）。

### リネーム仕様
- **フォーマット**:
  - レシート: `YYYYMMDD-会社名-金額円.拡張子`
  - 書類: `YYYYMMDD-会社名-金額円-タイトル.拡張子`
  - いずれも元の拡張子（`.pdf`, `.jpg`, `.jpeg` 等）を維持します。
- **日付**: 和暦（令和〇年など）を西暦8桁へ変換。不明時は `00000000`。
- **会社名 / 店舗名**: ファイル名禁止文字や区切りハイフン（`\ / : * ? " < > | -` 等）を除去（日本語の長音 `ー` は維持、最大 50 文字）。不明時は `不明`。
- **金額**: 税込合計金額の整数（円）。金額記載のない書類は `0`。レシートでポイントを利用した場合は、差し引き後の実際の支払額（全額ポイント払いは `0`）。金額の関係を判断できない場合は差し引かず税込合計を採用し、バッチログに警告を出力。
- **タイトル（書類のみ）**: 書類の種別・件名を簡潔に付与（禁止文字・区切りハイフン除去、長音 `ー` 維持、最大 30 文字）。不明時は `不明`。
- **重複回避**: 同一フォルダ内に同名ファイルが存在する場合は `_1`, `_2` のように連番を付与。

### Excel (`.xlsx`) 記録列（レシート用）

| 列 | ヘッダー名 | 内容 |
|---:|---|---|
| 1 | `日付` | `YYYY/MM/DD`（不明時は `不明`） |
| 2 | `区分(家計/事業用)` | `家計` または `事業用`（AI判定） |
| 3 | `店舗・会社名` | サニタイズ済み店舗名・会社名 |
| 4 | `税込金額` | 税込合計金額（整数）。ポイント利用時は差し引き後の支払額 |
| 5 | `決済手段` | クレジットカードブランド、PayPay/d払い/楽天ペイ、Suica、QUICPay、現金など |
| 6 | `主な品目` | 購入品目の要約。ポイント利用時は末尾に `（ポイント3000円利用）` の形で付記（金額から差し引いていない場合は `（ポイント3000円利用・未差引）`） |
| 7 | `ファイル名` | リネーム後のファイル名 |
| 8 | `記録日時` | `yyyy/MM/dd HH:mm:ss` (`Asia/Tokyo`) |
| 9 | `警告` | 重複の疑いがある場合のみ `⚠️`（通常行は空欄） |

> **補足**:
> - レシート処理では記帳漏れを防ぐため、**先に `.xlsx` への追記・上書きを完了させてから**ファイルをリネームします。
> - **重複の疑い検出**: 追記前に「日付・店舗/会社名（正規化後）・税込金額」の 3 項目すべてが一致する行（3 項目すべて不明/`0` の行は除外）を既存 Excel 行および今回バッチ内の先行行と照合し、重複の疑いがある新規行の `警告` 列へ `⚠️` を付与し、詳細をバッチログへ出力します（記帳とリネーム自体はスキップしません）。既存の 8 列 `.xlsx` には 9 列目ヘッダー `警告` を自動補完します。

### Excel (`.xlsx`) 運用上の注意と自動バックアップ
- **書式・機能上の制約**: `.xlsx` を一時的に Google スプレッドシートへ変換して追記・エクスポートするため、Excel 固有の高度な書式・条件付き書式・マクロ・一部数式などが失われたり変化したりする場合があります（記録は `レシート記録` シートに行われるため、集計や装飾は別シートまたは別ファイルでの管理を推奨します）。
- **同時編集の禁止時間帯**: バッチ実行同士は `LockService` で排他制御されますが、家族が Excel でファイルを開いて編集中にバッチが上書きすると編集内容が失われます。**定期実行トリガーの時間帯（例: 午前2時〜3時台）は Excel を開いて編集しない**運用としてください。
- **上書き前の自動世代バックアップ（7日間保持）**: 既存 `.xlsx` を上書きする直前に、元の `.xlsx` バイナリをそのまま `<ファイル名>_backup_yyyyMMdd_HHmmss.xlsx` としてバックアップコピーします。作成から **7日間** を経過したバックアップは自動整理（ゴミ箱移動）されます。保存先は `BACKUP_FOLDER_ID`（任意）またはレシートフォルダ配下の `backup` サブフォルダです。

### 月次レポート店舗名正規化・名寄せ辞書（任意）
- **適用範囲**: 月次レポート（`runMonthlyReportTask`）の店舗別上位（`topStores`）集計・表示にのみ適用されます（Excel 記帳値・リネームファイル名・日次記帳通知 `runNotificationTask` は変更されません）。
- **ルール正規化**: ① NFKC 正規化 → ② 法人格表記（`株式会社` / `有限会社` 等）および括弧付き略称（`(株)` / `(有)` 等）の削除 → ③ 記号・空白の削除（英字大小・数字・ひらがな・中黒 `・` 除くカタカナ・長音 `ー`・漢字を保持、空文字時は `不明`）。
- **名寄せ辞書（任意 `.xlsx`）**: レシートフォルダ直下に `gdrive-filer-名寄せ辞書.xlsx`（`COMPANY_DICT_FILE_NAME` で変更可、シート名 `店舗名`／不在時は先頭シートへフォールバック、1行目はヘッダー行としてスキップし、2行目以降に1列目 `元の表記`・2列目 `正規化後の表記` を記載）を置くと、ルール正規化後の小文字キー完全一致（1パスのみ参照・重複キー先勝ち）で正式名へ名寄せします。辞書未登録の店舗はルール正規化のみで集計し、辞書ファイル存在時のみ実行ログへ未登録店舗一覧（重複除去済み）を出力します。

---

## セットアップ手順

### 前提条件
- Node.js および `@google/clasp` がインストールされていること
  ```bash
  npm install -g @google/clasp
  clasp login
  ```
- Google AI Studio 等で取得した **Gemini API キー**
- Google ドライブ上に用意した **レシート用フォルダ** と **書類用フォルダ**（それぞれのフォルダIDをURLの `folders/<FOLDER_ID>` から控えておきます）

### Step 1: GASプロジェクトの作成・`clasp push`

1. Google Apps Script API を有効化します（[script.google.com/home/usersettings](https://script.google.com/home/usersettings) で「Google Apps Script API」をオン）。
2. 新規のスタンドアロンGASプロジェクトを作成するか、既存のプロジェクトIDを使って `.clasp.json` を作成します。
   - **新規作成する場合**:
     ```bash
     clasp create --type standalone --title "gdrive-filer" --rootDir src
     ```
   - **既存スクリプトに紐付ける場合**:
     ```bash
     cp .clasp.json.example .clasp.json
     # .clasp.json の scriptId を実際のスクリプトIDに書き換える
     ```
   > `.clasp.json` は `.gitignore` で除外されているため、Gitに誤ってコミットされません。
3. ソースコードをGASへアップロードします。
   ```bash
   clasp push
   ```

### Step 2: 拡張サービス「Drive API v3」の確認・有効化

`src/appsscript.json` により `Drive` (v3) が宣言されているため `clasp push` で自動反映されます。念のため GAS エディタで以下を確認してください。

1. `clasp open` でGASエディタを開く。
2. 左側メニュー「サービス」に **`Drive` (v3)** が表示されていることを確認する。
3. 表示されていない場合は「サービスを追加（＋）」から **Google Drive API** を選択し、バージョン **v3**・識別子 **`Drive`** として追加する。

### Step 3: スクリプトプロパティの設定

GASエディタ左メニュー「プロジェクトの設定（歯車アイコン）」→「スクリプト プロパティ」→「スクリプト プロパティを編集」から以下を設定します。

| プロパティ名 | 必須 / 任意 | 説明・デフォルト値 |
|---|---|---|
| `GEMINI_API_KEY` | **必須** | Gemini API キー |
| `RECEIPT_FOLDER_ID` | **必須** | レシート用GoogleドライブフォルダのID |
| `DOCUMENT_FOLDER_ID` | **必須** | 書類用GoogleドライブフォルダのID |
| `EXCEL_FILE_NAME` | 任意 | レシート記帳先の `.xlsx` ファイル名（デフォルト: `家計簿_レシート記録.xlsx`） |
| `GEMINI_MODEL` | 任意 | 使用するGeminiモデル名（デフォルト: `gemini-3.8-flash`） |
| `BACKUP_FOLDER_ID` | 任意 | 上書き前 `.xlsx` の世代バックアップ保存先フォルダID（未設定時はレシートフォルダ配下の `backup` サブフォルダを使用） |
| `NOTIFICATION_EMAIL` | 任意 | レシート記帳明細のHTMLメール通知先アドレス（未設定時は通知機能無効） |
| `COMPANY_DICT_FILE_NAME` | 任意 | 月次レポート店舗名集計で参照する名寄せ辞書 `.xlsx` ファイル名（デフォルト: `gdrive-filer-名寄せ辞書.xlsx`、レシートフォルダ直下・シート名 `店舗名`） |
| `NOTIFICATION_LAST_RECORDED_AT` | 自動管理 | 最終通知済みの「記録日時」ウォーターマーク（メール送信成功後に自動更新） |

### Step 4: 初回権限承認と動作確認

1. GASエディタ上部の関数選択プルダウンから **`checkConfig`** を選び、「実行」をクリックします。
2. 初回のみ（または `script.send_mail` スコープ追加後など権限変更時）Google アカウントのアクセス承認ダイアログが表示されるため、Drive・スプレッドシート・外部API接続・トリガー管理・メール送信の権限を許可します。
3. 実行ログに `[CheckConfig] 設定検証OK` と各フォルダ名・`NOTIFICATION_EMAIL` 設定有無等が表示されることを確認します。
4. テスト用のレシート / 書類を数件フォルダに入れて、手動で `runReceiptBatch` / `runDocumentBatch` / `runNotificationTask` / `runMonthlyReportTask` を実行し、リネーム・`.xlsx` 追記・メール通知が期待通り動くことを確認します。

### Step 5: 定期実行トリガーの登録

レシート用・書類用のバッチトリガーと、記帳通知タスクを独立登録します。

- **方法A（バッチ2本をスクリプトで一括登録・推奨）**:
  1. GASエディタ上部の関数選択から **`setupTriggers`** を選択して「実行」をクリック。
  2. `runReceiptBatch`（毎日 02:00台）と `runDocumentBatch`（毎日 03:00台）が自動登録されます。
  3. 登録解除したい場合は `clearTriggers` を実行してください。
  > 通知タスク（`runNotificationTask`）および月次レポートタスク（`runMonthlyReportTask`）は運用方針に合わせて手動登録する前提のため、`setupTriggers` / `clearTriggers` の対象外です。

- **方法B（GASエディタのUIから手動登録）**:
  1. 左メニュー「トリガー（時計アイコン）」→「トリガーを追加」。
  2. **レシート用**: 実行する関数 `runReceiptBatch` / イベントのソース `時間主導型` / タイプ `日付ベースのタイマー` / 時刻 `午前2時〜3時`。
  3. **書類用**: 実行する関数 `runDocumentBatch` / イベントのソース `時間主導型` / タイプ `日付ベースのタイマー` / 時刻 `午前3時〜4時`。
  4. **記帳通知用（任意・手動登録）**: 実行する関数 `runNotificationTask` / イベントのソース `時間主導型` / タイプ `日付ベースのタイマー` / 時刻 `午前7時〜8時`（未通知明細がない日はログ記録のみ行って終了します）。
  5. **月次レポート用（任意・手動登録）**: 実行する関数 `runMonthlyReportTask` / イベントのソース `時間主導型` / タイプ `月ベースのタイマー` / 日付 `毎月3日〜5日` / 時刻 `午前8時〜9時`（既定で前月分を集計。1列目「日付（購入日）」基準のため、月末購入・翌月頭記帳分も拾えるよう月初数日後を推奨）。

---

## カスタマイズポイント

- **家計 / 事業用の仕分け基準**: [src/GeminiService.js](src/GeminiService.js) の `RECEIPT_PROMPT` 内の判定例を、ご自身の業種やライフスタイルに合わせて編集してください。
- **使用モデルの変更**: スクリプトプロパティ `GEMINI_MODEL` を追加することで、コード変更なしにモデル（例: `gemini-3.8-flash-lite` 等）を切り替えられます。
- **1回の処理上限・待機時間**: [src/Config.js](src/Config.js) の `MAX_FILES_PER_RUN`（初期値 `20`）や `API_WAIT_MS`（初期値 `4000`）を調整できます。

---

## トラブルシューティング

- **`スクリプトプロパティ "..." が設定されていません`**: Step 3 のプロパティ名に前後の余計なスペースやスペルミスがないか確認してください。
- **Gemini API 429 (Too Many Requests)**: 無料枠等のRPM制限に当たった場合は自動リトライ（5秒・10秒）を行います。頻発する場合は `Config.js` の `API_WAIT_MS` を長め（例: `6000`）にするか、`MAX_FILES_PER_RUN` を減らしてください。
- **15MB以上のファイルが処理されない**: GASのメモリ・Base64サイズ制限回避のため、`15MB` 以上のファイルはスキップしログに警告を出します。スキャナの解像度（200〜300dpi程度）を下げて再保存してください。
- **Drive API v3 関連のエラー (`Drive is not defined` 等)**: Step 2 の拡張サービス `Drive` (v3) が有効になっているか、および `appsscript.json` の変更が `clasp push` されているか確認してください。
