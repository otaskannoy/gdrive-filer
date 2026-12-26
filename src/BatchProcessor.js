/**
 * レシート・書類バッチ処理の共通オーケストレーションモジュール
 */

const BatchProcessor = {
  /**
   * 書類フォルダの未処理ファイルを解析し、自動リネームを実行する。
   * 15MB以上〜50MB以下のPDFは先頭ページを部分抽出して解析に渡し、リネームは元ファイルへ行う。
   */
  async runDocuments() {
    const startTime = Date.now();
    const folderId = ConfigService.getDocumentFolderId();
    const apiKey = ConfigService.getGeminiApiKey();
    const model = ConfigService.getGeminiModel();

    const state = DriveService.collectFolderState(folderId, CONFIG.MAX_FILES_PER_RUN, {
      allowLargePdfPartialExtract: true,
    });
    const deferredText =
      state.deferredLargePdfCount > 0
        ? `, 大型PDF今回見送り: ${state.deferredLargePdfCount}件`
        : '';
    console.log(
      `[DocumentBatch] 開始 - 対象フォルダ: ${state.folder.getName()}, 未処理: ${state.totalPendingCount}件 (今回処理: ${state.pendingFiles.length}件, サイズ上限超スキップ: ${state.skippedLargeCount}件${deferredText})`
    );

    if (state.pendingFiles.length === 0) {
      console.log('[DocumentBatch] 未処理の書類ファイルはありません。');
      return;
    }

    const summary = await this.iteratePendingFilesAsync_(
      state.pendingFiles,
      startTime,
      async (file) => {
        const oldName = file.getName();
        const mimeType = file.getMimeType();
        let analysisBlob;

        if (file.getSize() >= CONFIG.MAX_FILE_SIZE_BYTES && mimeType === CONFIG.PDF_MIME_TYPE) {
          const extracted = await PdfService.extractLeadingPagesBlob(file.getBlob(), oldName);
          if (!extracted) {
            console.warn(`[DocumentBatch] 部分抽出後もサイズ上限以上のためスキップ: "${oldName}"`);
            return { skipped: true };
          }
          console.log(
            `[DocumentBatch] 大型PDF部分抽出: "${oldName}" (${extracted.totalPages}ページ中 先頭${extracted.extractedPages}ページ, ${(extracted.byteLength / (1024 * 1024)).toFixed(2)} MB)`
          );
          analysisBlob = extracted.blob;
        } else {
          analysisBlob = file.getBlob();
        }

        const analysis = GeminiService.analyzeDocument(analysisBlob, apiKey, model);

        const renamed = this.buildRenamedMetadata_(
          analysis,
          oldName,
          mimeType,
          state.existingLowerNames,
          true
        );

        DriveService.renameFile(file, renamed.newFileName);
        console.log(`[DocumentBatch] リネーム完了: "${oldName}" -> "${renamed.newFileName}"`);
        return { skipped: false };
      }
    );

    const remaining = Math.max(0, state.totalPendingCount - summary.processedCount);
    console.log(
      `[DocumentBatch] 終了 - 成功: ${summary.succeededCount}件, スキップ: ${summary.skippedCount}件, 失敗: ${summary.errorCount}件, 残り未処理: ${remaining}件`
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

    // 前回バッチで Excel 追記済み・リネーム未完了だったファイルを冒頭で回収する
    const remainingPendingRenames = this.recoverPendingReceiptRenames_();

    const state = DriveService.collectFolderState(folderId, CONFIG.MAX_FILES_PER_RUN);
    const pendingFiles = state.pendingFiles.filter(
      (file) => !Object.prototype.hasOwnProperty.call(remainingPendingRenames, file.getId())
    );
    const skippedPendingCount = state.pendingFiles.length - pendingFiles.length;

    console.log(
      `[ReceiptBatch] 開始 - 対象フォルダ: ${state.folder.getName()}, 未処理: ${state.totalPendingCount}件 (今回処理: ${pendingFiles.length}件, リネーム回収待ち除外: ${skippedPendingCount}件, 15MB超スキップ: ${state.skippedLargeCount}件)`
    );

    if (pendingFiles.length === 0) {
      console.log('[ReceiptBatch] 未処理のレシートファイルはありません。');
      return;
    }

    const succeededItems = [];

    const summary = this.iteratePendingFiles_(pendingFiles, startTime, (file) => {
      const oldName = file.getName();
      const mimeType = file.getMimeType();
      const analysis = GeminiService.analyzeReceipt(file.getBlob(), apiKey, model);
      if (analysis.paymentWarning) {
        console.warn(`[ReceiptBatch] 要確認 "${oldName}" - ${analysis.paymentWarning}`);
      }
      const anomalyReasons = analysis.anomalyReasons || [];
      if (anomalyReasons.length > 0) {
        console.warn(
          `[ReceiptBatch] スキャン異常の疑い "${oldName}" - ${anomalyReasons.join(CONFIG.ANOMALY_REASON_SEPARATOR)}`
        );
      }

      const renamed = this.buildRenamedMetadata_(
        analysis,
        oldName,
        mimeType,
        state.existingLowerNames,
        false
      );

      const dateSlash = Formatter.formatDateSlash(renamed.dateYyyyMmDd);
      const category = Formatter.normalizeCategory(analysis.category);
      const paymentMethod = Formatter.sanitizeCellText(analysis.paymentMethod, '不明');
      const mainItems = Formatter.formatMainItems(
        analysis.mainItems,
        analysis.pointsUsed,
        analysis.pointsDeducted
      );
      const recordedAt = Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'yyyy/MM/dd HH:mm:ss');

      succeededItems.push({
        file,
        oldName,
        newFileName: renamed.newFileName,
        rescanTarget: Formatter.parseRescanTarget(oldName),
        row: [
          dateSlash,
          category,
          renamed.companyName,
          renamed.amount,
          paymentMethod,
          mainItems,
          renamed.newFileName,
          recordedAt,
          Formatter.buildWarningCell(false, anomalyReasons),
        ],
      });
    });

    let duplicateWarningCount = 0;
    let replacedCount = 0;

    if (succeededItems.length > 0) {
      if (Date.now() - startTime >= CONFIG.MAX_COMMIT_EXECUTION_MS) {
        console.warn(
          `[ReceiptBatch] GAS実行時間上限に近づいたため、Excel追記およびリネーム (${succeededItems.length}件) を行わずに安全終了します。次回バッチで再処理されます。`
        );
        return;
      }

      // 記帳漏れを防ぐため、先に Excel 更新を完了させてからリネーム予定を退避し、順次リネームする
      const rows = succeededItems.map((item) => item.row);
      const appendResult = ExcelService.appendReceiptRows(
        folderId,
        excelFileName,
        rows,
        succeededItems.map((item) => item.rescanTarget)
      );
      duplicateWarningCount = appendResult.duplicateWarningCount;
      replacedCount = appendResult.replacedCount || 0;

      const pendingRenames = Object.assign({}, remainingPendingRenames);
      succeededItems.forEach((item) => {
        pendingRenames[item.file.getId()] = item.newFileName;
      });
      ConfigService.savePendingReceiptRenames(pendingRenames);

      try {
        succeededItems.forEach((item) => {
          try {
            DriveService.renameFile(item.file, item.newFileName);
            delete pendingRenames[item.file.getId()];
            console.log(`[ReceiptBatch] リネーム完了: "${item.oldName}" -> "${item.newFileName}"`);
          } catch (renameError) {
            console.error(
              `[ReceiptBatch] リネーム失敗 "${item.oldName}" -> "${item.newFileName}": ${renameError.message}`
            );
          }
        });
      } finally {
        ConfigService.savePendingReceiptRenames(pendingRenames);
      }
    }

    const remaining = Math.max(
      0,
      state.totalPendingCount - summary.processedCount - skippedPendingCount
    );
    console.log(
      `[ReceiptBatch] 終了 - 成功: ${summary.succeededCount}件, 失敗: ${summary.errorCount}件, 重複警告: ${duplicateWarningCount}件, 差し替え: ${replacedCount}件, 残り未処理: ${remaining}件`
    );
  },

  /**
   * 前回バッチで Excel 追記済み・リネーム未完了のまま残ったファイルの回収リネームを行う。
   * @return {Object<string, string>} なお回収に失敗して残存したマップ（{ [fileId]: newFileName }）
   * @private
   */
  recoverPendingReceiptRenames_() {
    const pendingMap = ConfigService.getPendingReceiptRenames();
    const fileIds = Object.keys(pendingMap);
    if (fileIds.length === 0) {
      return {};
    }

    console.log(`[ReceiptBatch] 前回未完了リネームの回収を開始します (${fileIds.length}件)。`);
    const remainingMap = {};

    fileIds.forEach((fileId) => {
      const targetName = pendingMap[fileId];
      let file;
      try {
        file = DriveService.getFileById(fileId);
      } catch (err) {
        console.warn(
          `[ReceiptBatch] 回収対象ファイル (ID: ${fileId}) を取得できないため退避リストから除外します: ${err.message}`
        );
        return;
      }

      if (!file || file.isTrashed()) {
        console.warn(
          `[ReceiptBatch] 回収対象ファイル (ID: ${fileId}) はゴミ箱または存在しないため退避リストから除外します。`
        );
        return;
      }

      const currentName = file.getName();
      if (Formatter.isAlreadyRenamed(currentName)) {
        console.log(
          `[ReceiptBatch] 回収対象ファイル "${currentName}" (ID: ${fileId}) はすでにリネーム済みのため退避リストから除外します。`
        );
        return;
      }

      try {
        DriveService.renameFile(file, targetName);
        console.log(`[ReceiptBatch] 未完了リネーム回収完了: "${currentName}" -> "${targetName}"`);
      } catch (renameError) {
        console.error(
          `[ReceiptBatch] 未完了リネーム回収失敗 "${currentName}" -> "${targetName}" (ID: ${fileId}): ${renameError.message}`
        );
        remainingMap[fileId] = targetName;
      }
    });

    ConfigService.savePendingReceiptRenames(remainingMap);
    return remainingMap;
  },

  /**
   * 実行時間ガードおよびAPI待機時間を評価し、次のファイル処理を継続可能か返す。
   * @param {number} startTime
   * @param {number} index
   * @return {boolean}
   * @private
   */
  prepareBatchStep_(startTime, index) {
    if (Date.now() - startTime >= CONFIG.MAX_EXECUTION_MS) {
      console.warn(
        `[Batch] GAS実行時間上限に近づいたため、${index}件処理時点で今回のバッチを安全に終了します。`
      );
      return false;
    }

    if (index > 0) {
      Utilities.sleep(CONFIG.API_WAIT_MS);
    }

    return true;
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
      if (!this.prepareBatchStep_(startTime, i)) {
        break;
      }

      const file = pendingFiles[i];
      processedCount += 1;

      try {
        handler(file);
        succeededCount += 1;
      } catch (err) {
        errorCount += 1;
        console.error(`[Batch] ファイル処理失敗 "${file.getName()}": ${err.stack || err.message}`);
      }
    }

    return { processedCount, succeededCount, errorCount };
  },

  /**
   * 実行時間ガード・API待機時間・ファイル単位のエラー隔離を伴ってファイル一覧を非同期巡回する。
   * @param {GoogleAppsScript.Drive.File[]} pendingFiles
   * @param {number} startTime
   * @param {function(GoogleAppsScript.Drive.File): Promise<{skipped?: boolean}|void>} handler
   * @return {Promise<{processedCount: number, succeededCount: number, skippedCount: number, errorCount: number}>}
   * @private
   */
  async iteratePendingFilesAsync_(pendingFiles, startTime, handler) {
    let processedCount = 0;
    let succeededCount = 0;
    let skippedCount = 0;
    let errorCount = 0;

    for (let i = 0; i < pendingFiles.length; i += 1) {
      if (!this.prepareBatchStep_(startTime, i)) {
        break;
      }

      const file = pendingFiles[i];
      processedCount += 1;

      try {
        const result = await handler(file);
        if (result && result.skipped) {
          skippedCount += 1;
        } else {
          succeededCount += 1;
        }
      } catch (err) {
        errorCount += 1;
        console.error(`[Batch] ファイル処理失敗 "${file.getName()}": ${err.stack || err.message}`);
      }
    }

    return { processedCount, succeededCount, skippedCount, errorCount };
  },

  /**
   * 解析結果から正規化済みメタデータと重複回避済みファイル名を生成する。
   * @param {Object} analysis
   * @param {string} originalName
   * @param {string} mimeType
   * @param {Set<string>} existingLowerNames
   * @param {boolean=} includeTitle
   * @return {{dateYyyyMmDd: string, companyName: string, amount: number, newFileName: string}}
   * @private
   */
  buildRenamedMetadata_(analysis, originalName, mimeType, existingLowerNames, includeTitle) {
    const dateYyyyMmDd = Formatter.normalizeDateYyyyMmDd(analysis.date);
    const companyName = Formatter.sanitizeCompanyName(analysis.companyName);
    const amount = Formatter.normalizeAmount(analysis.amount);
    const extension = Formatter.extractExtension(originalName, mimeType);
    const title = includeTitle ? Formatter.sanitizeDocumentTitle(analysis.title) : '';
    const newFileName = Formatter.buildUniqueFileName(
      dateYyyyMmDd,
      companyName,
      amount,
      extension,
      existingLowerNames,
      title
    );

    return {
      dateYyyyMmDd,
      companyName,
      amount,
      newFileName,
    };
  },
};
