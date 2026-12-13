/**
 * エントリポイント（トリガー実行・セットアップ確認用トップレベル関数群）
 */

/**
 * レシート自動整理＆Excel記帳バッチ（トリガー用エントリポイント）
 */
function runReceiptBatch() {
  withScriptLock_('runReceiptBatch', () => {
    BatchProcessor.runReceipts();
  });
}

/**
 * 書類自動整理バッチ（トリガー用エントリポイント）
 */
async function runDocumentBatch() {
  await withScriptLockAsync_('runDocumentBatch', async () => {
    await BatchProcessor.runDocuments();
  });
}

/**
 * 未通知のレシート記帳明細をHTMLメールで送信する通知タスク（手動トリガー登録用エントリポイント）
 */
function runNotificationTask() {
  withScriptLock_('runNotificationTask', () => {
    NotificationService.run();
  });
}

/**
 * レシート記帳データから月次レポートをHTMLメールで送信するタスク（手動トリガー登録用エントリポイント）
 * @param {string=} targetYearMonth 任意の対象年月（例: '2026/11'）。省略時は前月（Asia/Tokyo）
 */
function runMonthlyReportTask(targetYearMonth) {
  withScriptLock_('runMonthlyReportTask', () => {
    ReportService.run(targetYearMonth);
  });
}

/**
 * レシート用・書類用の毎日実行トリガーを時間をずらして独立登録する。
 * 既存の同名ハンドラのトリガーは重複防止のため再作成前に削除する。
 * 通知タスク（runNotificationTask）は運用方針により手動でトリガー登録するため対象外とする。
 */
function setupTriggers() {
  clearTriggers();

  ScriptApp.newTrigger('runReceiptBatch').timeBased().everyDays(1).atHour(2).create();

  ScriptApp.newTrigger('runDocumentBatch').timeBased().everyDays(1).atHour(3).create();

  console.log(
    '[Trigger] 登録完了: runReceiptBatch (毎日 02:00台), runDocumentBatch (毎日 03:00台)'
  );
}

/**
 * 本システムが自動登録したバッチトリガー（runReceiptBatch / runDocumentBatch）を削除する。
 * 手動登録された runNotificationTask のトリガーは削除対象に含めない。
 */
function clearTriggers() {
  const targetHandlers = new Set(['runReceiptBatch', 'runDocumentBatch']);
  const triggers = ScriptApp.getProjectTriggers();
  let deletedCount = 0;

  triggers.forEach((trigger) => {
    if (targetHandlers.has(trigger.getHandlerFunction())) {
      ScriptApp.deleteTrigger(trigger);
      deletedCount += 1;
    }
  });

  console.log(`[Trigger] 既存トリガー削除: ${deletedCount}件`);
}

/**
 * スクリプトプロパティの設定状況と対象フォルダへのアクセス可否を検証する。
 * APIキーの値はログに出力しない。
 */
function checkConfig() {
  const apiKey = ConfigService.getGeminiApiKey();
  const model = ConfigService.getGeminiModel();
  const receiptFolderId = ConfigService.getReceiptFolderId();
  const documentFolderId = ConfigService.getDocumentFolderId();
  const excelFileName = ConfigService.getExcelFileName();
  const companyDictFileName = ConfigService.getCompanyDictFileName();

  const receiptFolderName = DriveService.verifyFolderAccess(receiptFolderId);
  const documentFolderName = DriveService.verifyFolderAccess(documentFolderId);
  const existingExcel = DriveService.findFileByNameInFolder(
    receiptFolderId,
    excelFileName,
    CONFIG.EXCEL_MIME_TYPE
  );
  const existingCompanyDict = DriveService.findFileByNameInFolder(
    receiptFolderId,
    companyDictFileName,
    CONFIG.EXCEL_MIME_TYPE
  );

  console.log('[CheckConfig] 設定検証OK');
  console.log(`- GEMINI_API_KEY: 設定済み (長さ: ${apiKey.length}文字)`);
  console.log(`- GEMINI_MODEL: ${model}`);
  console.log(`- RECEIPT_FOLDER_ID: "${receiptFolderName}" (${receiptFolderId})`);
  console.log(`- DOCUMENT_FOLDER_ID: "${documentFolderName}" (${documentFolderId})`);
  console.log(
    `- EXCEL_FILE_NAME: "${excelFileName}" (${existingExcel ? '既存ファイルあり' : '未作成・初回実行時に新規作成'})`
  );
  console.log(
    `- COMPANY_DICT_FILE_NAME: "${companyDictFileName}" (${existingCompanyDict ? '既存ファイルあり' : '未作成・ルール正規化のみで動作'})`
  );

  const backupFolderId = ConfigService.getBackupFolderId();
  if (backupFolderId) {
    const backupFolderName = DriveService.verifyFolderAccess(backupFolderId);
    console.log(
      `- BACKUP_FOLDER_ID: "${backupFolderName}" (${backupFolderId}) / 保持期間: ${CONFIG.BACKUP_RETENTION_DAYS}日間`
    );
  } else {
    console.log(
      `- BACKUP_FOLDER_ID: 未設定（レシートフォルダ配下の "${CONFIG.BACKUP_SUBFOLDER_NAME}" サブフォルダを使用、保持期間: ${CONFIG.BACKUP_RETENTION_DAYS}日間）`
    );
  }

  const notificationEmail = ConfigService.getNotificationEmail();
  const notificationWatermark = ConfigService.getNotificationLastRecordedAt();
  console.log(
    `- NOTIFICATION_EMAIL: ${notificationEmail ? '設定済み' : '未設定（通知機能は無効）'}`
  );
  console.log(`- NOTIFICATION_LAST_RECORDED_AT: ${notificationWatermark || '未設定'}`);
}

/**
 * スクリプトロックを取得して非同期タスクを実行し、完了・例外を問わず確実に解放する。
 * @param {string} jobName
 * @param {function(): Promise<void>} taskFn
 * @private
 */
async function withScriptLockAsync_(jobName, taskFn) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(CONFIG.LOCK_WAIT_MS)) {
    console.warn(`[${jobName}] 別のバッチが実行中のため、今回の実行をスキップしました。`);
    return;
  }

  try {
    await taskFn();
  } finally {
    lock.releaseLock();
  }
}

/**
 * スクリプトロックを取得してタスクを実行し、多重起動を防止する。
 * @param {string} jobName
 * @param {function(): void} taskFn
 * @private
 */
function withScriptLock_(jobName, taskFn) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(CONFIG.LOCK_WAIT_MS)) {
    console.warn(`[${jobName}] 別のバッチが実行中のため、今回の実行をスキップしました。`);
    return;
  }

  try {
    taskFn();
  } finally {
    lock.releaseLock();
  }
}
