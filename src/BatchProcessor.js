/**
 * レシート・書類バッチ処理の共通オーケストレーションモジュール
 */

const BatchProcessor = {
  /**
   * 書類フォルダの未処理ファイルを解析し、自動リネームを実行する。
   */
  runDocuments() {
    const startTime = Date.now();
    const folderId = ConfigService.getDocumentFolderId();
    const apiKey = ConfigService.getGeminiApiKey();
    const model = ConfigService.getGeminiModel();

    const state = DriveService.collectFolderState(folderId, CONFIG.MAX_FILES_PER_RUN);
    console.log(
      `[DocumentBatch] 開始 - 対象フォルダ: ${state.folder.getName()}, 未処理: ${state.totalPendingCount}件 (今回処理: ${state.pendingFiles.length}件, 15MB超スキップ: ${state.skippedLargeCount}件)`
    );

    if (state.pendingFiles.length === 0) {
      console.log('[DocumentBatch] 未処理の書類ファイルはありません。');
      return;
    }

    const summary = this.iteratePendingFiles_(state.pendingFiles, startTime, (file) => {
      const oldName = file.getName();
      const mimeType = file.getMimeType();
      const analysis = GeminiService.analyzeDocument(file.getBlob(), apiKey, model);

      const renamed = this.buildRenamedMetadata_(
        analysis,
        oldName,
        mimeType,
        state.existingLowerNames
      );

      DriveService.renameFile(file, renamed.newFileName);
      console.log(`[DocumentBatch] リネーム完了: "${oldName}" -> "${renamed.newFileName}"`);
    });

    const remaining = Math.max(0, state.totalPendingCount - summary.processedCount);
    console.log(
      `[DocumentBatch] 終了 - 成功: ${summary.succeededCount}件, 失敗: ${summary.errorCount}件, 残り未処理: ${remaining}件`
    );
  },

  /**
   * レシートフォルダの未処理ファイルを解析し、Excel (.xlsx) への一括記帳とリネームを実行する。
   */
  runReceipts() {
    const startTime = Date.now();
    const folderId = ConfigService.getReceiptFolderId();
    const excelFileName = ConfigService.getExcelFileName();
    const apiKey = ConfigService.getGeminiApiKey();
    const model = ConfigService.getGeminiModel();

    const state = DriveService.collectFolderState(folderId, CONFIG.MAX_FILES_PER_RUN);
    console.log(
      `[ReceiptBatch] 開始 - 対象フォルダ: ${state.folder.getName()}, 未処理: ${state.totalPendingCount}件 (今回処理: ${state.pendingFiles.length}件, 15MB超スキップ: ${state.skippedLargeCount}件)`
    );

    if (state.pendingFiles.length === 0) {
      console.log('[ReceiptBatch] 未処理のレシートファイルはありません。');
      return;
    }

    const succeededItems = [];

    const summary = this.iteratePendingFiles_(state.pendingFiles, startTime, (file) => {
      const oldName = file.getName();
      const mimeType = file.getMimeType();
      const analysis = GeminiService.analyzeReceipt(file.getBlob(), apiKey, model);

      const renamed = this.buildRenamedMetadata_(
        analysis,
        oldName,
        mimeType,
        state.existingLowerNames
      );

      const dateSlash = Formatter.formatDateSlash(renamed.dateYyyyMmDd);
      const category = Formatter.normalizeCategory(analysis.category);
      const paymentMethod = Formatter.sanitizeCellText(analysis.paymentMethod, '不明');
      const mainItems = Formatter.sanitizeCellText(analysis.mainItems, '不明');
      const recordedAt = Utilities.formatDate(
        new Date(),
        CONFIG.TIMEZONE,
        'yyyy/MM/dd HH:mm'
      );

      succeededItems.push({
        file,
        oldName,
        newFileName: renamed.newFileName,
        row: [
          dateSlash,
          category,
          renamed.companyName,
          renamed.amount,
          paymentMethod,
          mainItems,
          renamed.newFileName,
          recordedAt,
        ],
      });
    });

    if (succeededItems.length > 0) {
      // 記帳漏れを防ぐため、先に Excel 更新を完了させてからファイルをリネームする
      const rows = succeededItems.map((item) => item.row);
      ExcelService.appendReceiptRows(folderId, excelFileName, rows);

      succeededItems.forEach((item) => {
        try {
          DriveService.renameFile(item.file, item.newFileName);
          console.log(
            `[ReceiptBatch] リネーム完了: "${item.oldName}" -> "${item.newFileName}"`
          );
        } catch (renameError) {
          console.error(
            `[ReceiptBatch] リネーム失敗 "${item.oldName}" -> "${item.newFileName}": ${renameError.message}`
          );
        }
      });
    }

    const remaining = Math.max(0, state.totalPendingCount - summary.processedCount);
    console.log(
      `[ReceiptBatch] 終了 - 成功: ${summary.succeededCount}件, 失敗: ${summary.errorCount}件, 残り未処理: ${remaining}件`
    );
  },

  /**
   * 実行時間ガード・API待機時間・ファイル単位のエラー隔離を伴ってファイル一覧を巡回する。
   * @param {GoogleAppsScript.Drive.File[]} pendingFiles
   * @param {number} startTime
   * @param {function(GoogleAppsScript.Drive.File): void} handler
   * @return {{processedCount: number, succeededCount: number, errorCount: number}}
   * @private
   */
  iteratePendingFiles_(pendingFiles, startTime, handler) {
    let processedCount = 0;
    let succeededCount = 0;
    let errorCount = 0;

    for (let i = 0; i < pendingFiles.length; i += 1) {
      if (Date.now() - startTime >= CONFIG.MAX_EXECUTION_MS) {
        console.warn(
          `[Batch] GAS実行時間上限に近づいたため、${i}件処理時点で今回のバッチを安全に終了します。`
        );
        break;
      }

      if (i > 0) {
        Utilities.sleep(CONFIG.API_WAIT_MS);
      }

      const file = pendingFiles[i];
      processedCount += 1;

      try {
        handler(file);
        succeededCount += 1;
      } catch (err) {
        errorCount += 1;
        console.error(
          `[Batch] ファイル処理失敗 "${file.getName()}": ${err.stack || err.message}`
        );
      }
    }

    return { processedCount, succeededCount, errorCount };
  },

  /**
   * 解析結果から正規化済みメタデータと重複回避済みファイル名を生成する。
   * @param {Object} analysis
   * @param {string} originalName
   * @param {string} mimeType
   * @param {Set<string>} existingLowerNames
   * @return {{dateYyyyMmDd: string, companyName: string, amount: number, newFileName: string}}
   * @private
   */
  buildRenamedMetadata_(analysis, originalName, mimeType, existingLowerNames) {
    const dateYyyyMmDd = Formatter.normalizeDateYyyyMmDd(analysis.date);
    const companyName = Formatter.sanitizeCompanyName(analysis.companyName);
    const amount = Formatter.normalizeAmount(analysis.amount);
    const extension = Formatter.extractExtension(originalName, mimeType);
    const newFileName = Formatter.buildUniqueFileName(
      dateYyyyMmDd,
      companyName,
      amount,
      extension,
      existingLowerNames
    );

    return {
      dateYyyyMmDd,
      companyName,
      amount,
      newFileName,
    };
  },
};
