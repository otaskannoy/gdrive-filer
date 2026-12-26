/**
 * グローバル設定定数およびスクリプトプロパティ管理モジュール
 */

const CONFIG = {
  DEFAULT_GEMINI_MODEL: 'gemini-3.8-flash',
  DEFAULT_EXCEL_FILE_NAME: '家計簿_レシート記録.xlsx',
  DEFAULT_COMPANY_DICT_FILE_NAME: 'gdrive-filer-名寄せ辞書.xlsx',
  COMPANY_DICT_SHEET_NAME: '店舗名',

  // GAS実行制限・Gemini APIレート制限対策
  MAX_FILES_PER_RUN: 20,
  API_WAIT_MS: 4000,
  MAX_FILE_SIZE_BYTES: 15 * 1024 * 1024, // 15MB
  MAX_EXECUTION_MS: 270000, // 4分30秒（6分制限手前で安全終了）
  MAX_COMMIT_EXECUTION_MS: 315000, // 5分15秒（Excel追記・退避・リネームを安全に完了させる上限）
  LOCK_WAIT_MS: 10000,

  // 対象ファイル・リネーム判定
  TARGET_MIME_TYPES: ['application/pdf', 'image/jpeg'],
  PDF_MIME_TYPE: 'application/pdf',
  RENAMED_FILE_PATTERN: /^\d{8}-[^-]+-\d+円?(?:-[^-]+)?(?:_\d+)?\.(pdf|jpe?g)$/i,
  PDF_PARTIAL_EXTRACT_PAGES: 3,
  MAX_PDF_PARTIAL_SOURCE_BYTES: 50 * 1024 * 1024, // 50MB（GAS getBytes上限を考慮した部分抽出上限）
  MAX_PDF_PARTIAL_FILES_PER_RUN: 2, // 1回の実行で扱う大型PDF（15MB〜50MB）の上限（通常書類の飢餓防止）

  // Excel (.xlsx) / Googleスプレッドシート仕様
  EXCEL_MIME_TYPE: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  SPREADSHEET_MIME_TYPE: 'application/vnd.google-apps.spreadsheet',
  EXCEL_SHEET_NAME: 'レシート記録',
  EXCEL_HEADERS: [
    '日付',
    '区分(家計/事業用)',
    '店舗・会社名',
    '税込金額',
    '決済手段',
    '主な品目',
    'ファイル名',
    '記録日時',
    '警告',
  ],
  EXCEL_COLUMNS: {
    DATE: 0,
    CATEGORY: 1,
    COMPANY_NAME: 2,
    AMOUNT: 3,
    PAYMENT_METHOD: 4,
    MAIN_ITEMS: 5,
    FILE_NAME: 6,
    RECORDED_AT: 7,
    WARNING: 8,
  },
  DUPLICATE_WARNING_MARK: '⚠️',

  // スキャン異常（要確認）判定・記録仕様（Issue #32）
  ANOMALY_WARNING_PREFIX: '要確認:',
  ANOMALY_REASON_SEPARATOR: '・',
  ANOMALY_REASONS: {
    ZERO_AMOUNT: '金額0円',
    NO_TOTAL_SECTION: '合計欄なし',
    ITEMS_MISMATCH: '明細と合計の不一致',
    BOTTOM_CUT: '下端切れ疑い',
    RESCAN_TARGET_NOT_FOUND: '差替え対象なし',
  },
  ITEMS_TOTAL_LOWER_RATIO: 0.9, // 明細合計に対する総額の許容下限（値引きの読み落としを考慮）
  ITEMS_TOTAL_UPPER_RATIO: 1.2, // 同上限（税抜明細への消費税10% + 余裕10%）
  ITEMS_TOTAL_MARGIN_YEN: 100, // 少額レシートの誤検出を抑える固定許容差

  TIMEZONE: 'Asia/Tokyo',

  // Excel 上書き前の世代バックアップ仕様
  BACKUP_SUBFOLDER_NAME: 'backup',
  BACKUP_RETENTION_DAYS: 7,

  // PropertiesService キー名
  PROPERTY_KEYS: {
    GEMINI_API_KEY: 'GEMINI_API_KEY',
    RECEIPT_FOLDER_ID: 'RECEIPT_FOLDER_ID',
    DOCUMENT_FOLDER_ID: 'DOCUMENT_FOLDER_ID',
    EXCEL_FILE_NAME: 'EXCEL_FILE_NAME',
    GEMINI_MODEL: 'GEMINI_MODEL',
    BACKUP_FOLDER_ID: 'BACKUP_FOLDER_ID',
    PENDING_RECEIPT_RENAMES: 'PENDING_RECEIPT_RENAMES',
    NOTIFICATION_EMAIL: 'NOTIFICATION_EMAIL',
    NOTIFICATION_LAST_RECORDED_AT: 'NOTIFICATION_LAST_RECORDED_AT',
    COMPANY_DICT_FILE_NAME: 'COMPANY_DICT_FILE_NAME',
  },
};

const ConfigService = {
  /**
   * 必須のスクリプトプロパティを取得する。未設定時はエラーを送出する。
   * @param {string} key
   * @return {string}
   */
  getRequiredProperty(key) {
    const value = PropertiesService.getScriptProperties().getProperty(key);
    const trimmed = value ? value.trim() : '';
    if (!trimmed) {
      throw new Error(
        `スクリプトプロパティ "${key}" が設定されていません。GASエディタの「プロジェクトの設定」から設定してください。`
      );
    }
    return trimmed;
  },

  /**
   * 任意のスクリプトプロパティを取得する。未設定または空文字時はデフォルト値を返す。
   * @param {string} key
   * @param {string} defaultValue
   * @return {string}
   */
  getOptionalProperty(key, defaultValue) {
    const value = PropertiesService.getScriptProperties().getProperty(key);
    const trimmed = value ? value.trim() : '';
    return trimmed || defaultValue;
  },

  /** @return {string} */
  getGeminiApiKey() {
    return this.getRequiredProperty(CONFIG.PROPERTY_KEYS.GEMINI_API_KEY);
  },

  /** @return {string} */
  getGeminiModel() {
    return this.getOptionalProperty(CONFIG.PROPERTY_KEYS.GEMINI_MODEL, CONFIG.DEFAULT_GEMINI_MODEL);
  },

  /** @return {string} */
  getReceiptFolderId() {
    return this.getRequiredProperty(CONFIG.PROPERTY_KEYS.RECEIPT_FOLDER_ID);
  },

  /** @return {string} */
  getDocumentFolderId() {
    return this.getRequiredProperty(CONFIG.PROPERTY_KEYS.DOCUMENT_FOLDER_ID);
  },

  /** @return {string} */
  getExcelFileName() {
    return this.getOptionalProperty(
      CONFIG.PROPERTY_KEYS.EXCEL_FILE_NAME,
      CONFIG.DEFAULT_EXCEL_FILE_NAME
    );
  },

  /** @return {string} */
  getCompanyDictFileName() {
    return this.getOptionalProperty(
      CONFIG.PROPERTY_KEYS.COMPANY_DICT_FILE_NAME,
      CONFIG.DEFAULT_COMPANY_DICT_FILE_NAME
    );
  },

  /**
   * 任意のバックアップ先フォルダIDを取得する。未設定時は空文字を返す。
   * @return {string}
   */
  getBackupFolderId() {
    return this.getOptionalProperty(CONFIG.PROPERTY_KEYS.BACKUP_FOLDER_ID, '');
  },

  /**
   * Excel追記済み・リネーム未完了の退避マップ（{ [fileId]: newFileName }）を取得する。
   * @return {Object<string, string>}
   */
  getPendingReceiptRenames() {
    const raw = PropertiesService.getScriptProperties().getProperty(
      CONFIG.PROPERTY_KEYS.PENDING_RECEIPT_RENAMES
    );
    if (!raw || !raw.trim()) {
      return {};
    }

    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed;
      }
      console.warn('[Config] PENDING_RECEIPT_RENAMES の形式が不正なため空マップとして扱います。');
      return {};
    } catch (err) {
      console.warn(
        `[Config] PENDING_RECEIPT_RENAMES のJSON解析に失敗しました (${err.message})。空マップとして扱います。`
      );
      return {};
    }
  },

  /**
   * Excel追記済み・リネーム未完了の退避マップを保存する。空の場合はプロパティを削除する。
   * @param {Object<string, string>} pendingMap
   */
  savePendingReceiptRenames(pendingMap) {
    const props = PropertiesService.getScriptProperties();
    const keys = pendingMap ? Object.keys(pendingMap) : [];
    if (keys.length === 0) {
      props.deleteProperty(CONFIG.PROPERTY_KEYS.PENDING_RECEIPT_RENAMES);
      return;
    }
    props.setProperty(CONFIG.PROPERTY_KEYS.PENDING_RECEIPT_RENAMES, JSON.stringify(pendingMap));
  },

  /**
   * 任意の通知先メールアドレスを取得する。未設定時は空文字を返す。
   * @return {string}
   */
  getNotificationEmail() {
    return this.getOptionalProperty(CONFIG.PROPERTY_KEYS.NOTIFICATION_EMAIL, '');
  },

  /**
   * 最終通知済みの記録日時ウォーターマークを取得する。未設定時は空文字を返す。
   * @return {string}
   */
  getNotificationLastRecordedAt() {
    return this.getOptionalProperty(CONFIG.PROPERTY_KEYS.NOTIFICATION_LAST_RECORDED_AT, '');
  },

  /**
   * 最終通知済みの記録日時ウォーターマークを保存する。空の場合はプロパティを削除する。
   * @param {string} recordedAt
   */
  saveNotificationLastRecordedAt(recordedAt) {
    const props = PropertiesService.getScriptProperties();
    const trimmed = String(recordedAt || '').trim();
    if (!trimmed) {
      props.deleteProperty(CONFIG.PROPERTY_KEYS.NOTIFICATION_LAST_RECORDED_AT);
      return;
    }
    props.setProperty(CONFIG.PROPERTY_KEYS.NOTIFICATION_LAST_RECORDED_AT, trimmed);
  },
};
