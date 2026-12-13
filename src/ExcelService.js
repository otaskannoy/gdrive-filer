/**
 * Drive API v3 を用いた Excel (.xlsx) ファイル維持・一括追記モジュール
 */

const ExcelService = {
  /**
   * 対象フォルダ内の既存 .xlsx ファイルへレシート行を末尾一括追記する。
   * ファイルが存在しない場合はヘッダー付きで新規作成する。
   * 既存ファイルがある場合はファイルIDを維持したままバイナリ上書き更新する。
   *
   * @param {string} folderId
   * @param {string} excelFileName
   * @param {Array<Array<string|number>>} rows
   * @return {{appendedCount: number, duplicateWarningCount: number}}
   */
  appendReceiptRows(folderId, excelFileName, rows) {
    if (!rows || rows.length === 0) {
      return { appendedCount: 0, duplicateWarningCount: 0 };
    }

    const existingFile = DriveService.findFileByNameInFolder(
      folderId,
      excelFileName,
      CONFIG.EXCEL_MIME_TYPE
    );

    let tempSpreadsheetId = null;

    try {
      const tempTitle = `_tmp_gdrive_filer_${Date.now()}`;

      if (existingFile) {
        // 共有フォルダ上に一時ファイルを見せないため、マイドライブ直下に変換コピーを作成
        const copied = Drive.Files.copy(
          {
            name: tempTitle,
            mimeType: CONFIG.SPREADSHEET_MIME_TYPE,
          },
          existingFile.getId(),
          { supportsAllDrives: true }
        );
        tempSpreadsheetId = copied.id;
      } else {
        const created = SpreadsheetApp.create(tempTitle);
        tempSpreadsheetId = created.getId();
        const initialSheet = created.getSheets()[0];
        initialSheet.setName(CONFIG.EXCEL_SHEET_NAME);
        this.writeHeaderRow_(initialSheet);
      }

      const spreadsheet = SpreadsheetApp.openById(tempSpreadsheetId);
      const sheetTimeZone = spreadsheet.getSpreadsheetTimeZone() || CONFIG.TIMEZONE;
      let sheet = spreadsheet.getSheetByName(CONFIG.EXCEL_SHEET_NAME);

      if (!sheet) {
        sheet = spreadsheet.insertSheet(CONFIG.EXCEL_SHEET_NAME);
        console.log(
          `[Excel] シート "${CONFIG.EXCEL_SHEET_NAME}" が見つからなかったため新規作成しました。`
        );
      }

      if (sheet.getLastRow() === 0) {
        this.writeHeaderRow_(sheet);
      } else {
        this.ensureWarningHeader_(sheet);
      }

      const existingKeyMap = this.collectExistingDuplicateKeys_(sheet, sheetTimeZone);
      const prepared = this.applyDuplicateWarnings_(rows, existingKeyMap);

      // 新規追記以降の出力は JST 基準に揃え、日付・記録日時列を文字列書式 '@' に固定して時差ズレ・秒欠落を防ぐ
      spreadsheet.setSpreadsheetTimeZone(CONFIG.TIMEZONE);
      const startRow = sheet.getLastRow() + 1;
      sheet
        .getRange(startRow, CONFIG.EXCEL_COLUMNS.DATE + 1, prepared.rows.length, 1)
        .setNumberFormat('@');
      sheet
        .getRange(startRow, CONFIG.EXCEL_COLUMNS.RECORDED_AT + 1, prepared.rows.length, 1)
        .setNumberFormat('@');
      sheet
        .getRange(startRow, 1, prepared.rows.length, CONFIG.EXCEL_HEADERS.length)
        .setValues(prepared.rows);

      // エクスポート前にシートへの変更を確実に反映させる
      SpreadsheetApp.flush();

      const xlsxBlob = this.exportSpreadsheetAsXlsx_(tempSpreadsheetId, excelFileName);

      if (existingFile) {
        this.backupExistingExcel_(folderId, existingFile, excelFileName);
        Drive.Files.update({}, existingFile.getId(), xlsxBlob, {
          supportsAllDrives: true,
        });
        console.log(
          `[Excel] 既存ファイル "${excelFileName}" (ID: ${existingFile.getId()}) に ${prepared.rows.length} 行を追記して上書きしました。`
        );
      } else {
        const createdExcel = Drive.Files.create(
          {
            name: excelFileName,
            mimeType: CONFIG.EXCEL_MIME_TYPE,
            parents: [folderId],
          },
          xlsxBlob,
          { supportsAllDrives: true }
        );
        console.log(
          `[Excel] 新規ファイル "${excelFileName}" (ID: ${createdExcel.id}) を作成し、${prepared.rows.length} 行を記録しました。`
        );
      }

      return {
        appendedCount: prepared.rows.length,
        duplicateWarningCount: prepared.duplicateWarningCount,
      };
    } finally {
      if (tempSpreadsheetId) {
        try {
          Drive.Files.remove(tempSpreadsheetId, { supportsAllDrives: true });
        } catch (cleanupError) {
          console.error(
            `[Excel] 一時スプレッドシート (ID: ${tempSpreadsheetId}) の削除に失敗しました: ${cleanupError.message}`
          );
        }
      }
    }
  },

  /**
   * 対象フォルダ内の既存 .xlsx ファイルから記帳済みデータ行（2行目以降）を読み取る。
   * 既存の一時スプレッドシート変換の仕組みを流用し、読み取り後に一時ファイルを削除する。
   *
   * @param {string} folderId
   * @param {string} excelFileName
   * @return {{exists: boolean, fileUrl: string, rows: Array<Array<*>>}}
   */
  readReceiptRows(folderId, excelFileName) {
    const existingFile = DriveService.findFileByNameInFolder(
      folderId,
      excelFileName,
      CONFIG.EXCEL_MIME_TYPE
    );

    if (!existingFile) {
      return { exists: false, fileUrl: '', rows: [] };
    }

    const fileUrl = existingFile.getUrl();
    let tempSpreadsheetId = null;

    try {
      const copied = Drive.Files.copy(
        {
          name: `_tmp_gdrive_filer_read_${Date.now()}`,
          mimeType: CONFIG.SPREADSHEET_MIME_TYPE,
        },
        existingFile.getId(),
        { supportsAllDrives: true }
      );
      tempSpreadsheetId = copied.id;

      const spreadsheet = SpreadsheetApp.openById(tempSpreadsheetId);
      const sheetTimeZone = spreadsheet.getSpreadsheetTimeZone() || CONFIG.TIMEZONE;
      const sheet = spreadsheet.getSheetByName(CONFIG.EXCEL_SHEET_NAME);

      if (!sheet || sheet.getLastRow() < 2 || sheet.getLastColumn() < 1) {
        return { exists: true, fileUrl, rows: [] };
      }

      const lastRow = sheet.getLastRow();
      const readCols = Math.min(sheet.getLastColumn(), CONFIG.EXCEL_HEADERS.length);
      const dataRange = sheet.getRange(2, 1, lastRow - 1, readCols);
      const rawRows = dataRange.getValues();
      const displayRows = dataRange.getDisplayValues();
      const rows = rawRows.map((row, rowIndex) => {
        const displayRow = displayRows[rowIndex] || [];
        return Array.from({ length: CONFIG.EXCEL_HEADERS.length }, (_, idx) => {
          if (idx >= readCols || row[idx] === undefined) {
            return '';
          }
          if (idx === CONFIG.EXCEL_COLUMNS.DATE) {
            return this.normalizeReadTemporalCell_(
              row[idx],
              displayRow[idx],
              sheetTimeZone,
              (val, tz) => Formatter.normalizeExcelDateCell(val, tz),
              '不明'
            );
          }
          if (idx === CONFIG.EXCEL_COLUMNS.RECORDED_AT) {
            return this.normalizeReadTemporalCell_(
              row[idx],
              displayRow[idx],
              sheetTimeZone,
              (val, tz) => Formatter.normalizeExcelDateTimeCell(val, tz),
              ''
            );
          }
          return row[idx];
        });
      });

      return { exists: true, fileUrl, rows };
    } finally {
      this.removeTempSpreadsheet_(tempSpreadsheetId);
    }
  },

  /**
   * 任意シートのデータ行（2行目以降）を表示文字列配列として読み取る。
   * 1行目はヘッダー行とみなしスキップする。
   *
   * @param {string} folderId 対象フォルダID
   * @param {string} excelFileName 対象Excelファイル名
   * @param {string} sheetName 優先シート名
   * @param {{fallbackToFirstSheet?: boolean}} [options] 読取オプション
   * @return {{exists: boolean, fileUrl: string, sheetName: string, rows: Array<Array<string>>}}
   */
  readSheetRows(folderId, excelFileName, sheetName, options = {}) {
    const existingFile = DriveService.findFileByNameInFolder(
      folderId,
      excelFileName,
      CONFIG.EXCEL_MIME_TYPE
    );

    if (!existingFile) {
      return { exists: false, fileUrl: '', sheetName: '', rows: [] };
    }

    const fileUrl = existingFile.getUrl();
    let tempSpreadsheetId = null;

    try {
      const copied = Drive.Files.copy(
        {
          name: `_tmp_gdrive_filer_sheet_read_${Date.now()}`,
          mimeType: CONFIG.SPREADSHEET_MIME_TYPE,
        },
        existingFile.getId(),
        { supportsAllDrives: true }
      );
      tempSpreadsheetId = copied.id;

      const spreadsheet = SpreadsheetApp.openById(tempSpreadsheetId);
      let sheet = sheetName ? spreadsheet.getSheetByName(sheetName) : null;
      if (!sheet && options.fallbackToFirstSheet) {
        const sheets = spreadsheet.getSheets();
        sheet = sheets.length > 0 ? sheets[0] : null;
      }

      if (!sheet) {
        return { exists: true, fileUrl, sheetName: '', rows: [] };
      }

      const resolvedSheetName = sheet.getName();
      const lastRow = sheet.getLastRow();
      const lastCol = sheet.getLastColumn();
      if (lastRow < 2 || lastCol < 1) {
        return { exists: true, fileUrl, sheetName: resolvedSheetName, rows: [] };
      }

      const rows = sheet.getRange(2, 1, lastRow - 1, lastCol).getDisplayValues();
      return { exists: true, fileUrl, sheetName: resolvedSheetName, rows };
    } finally {
      this.removeTempSpreadsheet_(tempSpreadsheetId);
    }
  },

  /**
   * 一時スプレッドシートを確実に削除する。
   *
   * @param {string|null} tempSpreadsheetId 一時スプレッドシートID
   */
  removeTempSpreadsheet_(tempSpreadsheetId) {
    if (!tempSpreadsheetId) {
      return;
    }
    try {
      Drive.Files.remove(tempSpreadsheetId, { supportsAllDrives: true });
    } catch (cleanupError) {
      console.error(
        `[Excel] 一時スプレッドシート (ID: ${tempSpreadsheetId}) の削除に失敗しました: ${cleanupError.message}`
      );
    }
  },

  /**
   * 1行目にヘッダー行を書き込み、見出し書式を設定する。
   * @param {GoogleAppsScript.Spreadsheet.Sheet} sheet
   * @private
   */
  writeHeaderRow_(sheet) {
    if (sheet.getMaxColumns() < CONFIG.EXCEL_HEADERS.length) {
      sheet.insertColumnsAfter(
        sheet.getMaxColumns(),
        CONFIG.EXCEL_HEADERS.length - sheet.getMaxColumns()
      );
    }
    const headerRange = sheet.getRange(1, 1, 1, CONFIG.EXCEL_HEADERS.length);
    headerRange.setValues([CONFIG.EXCEL_HEADERS]);
    headerRange.setFontWeight('bold');
    sheet.setFrozenRows(1);
  },

  /**
   * 既存シート（旧8列構成を含む）の警告列ヘッダーが未設定なら9列目に補完する。
   * @param {GoogleAppsScript.Spreadsheet.Sheet} sheet
   * @private
   */
  ensureWarningHeader_(sheet) {
    if (sheet.getMaxColumns() < CONFIG.EXCEL_HEADERS.length) {
      sheet.insertColumnsAfter(
        sheet.getMaxColumns(),
        CONFIG.EXCEL_HEADERS.length - sheet.getMaxColumns()
      );
    }

    const warningCol = CONFIG.EXCEL_COLUMNS.WARNING + 1;
    const warningHeader = CONFIG.EXCEL_HEADERS[CONFIG.EXCEL_COLUMNS.WARNING];
    const headerCell = sheet.getRange(1, warningCol);
    if (!String(headerCell.getValue() || '').trim()) {
      headerCell.setValue(warningHeader);
      headerCell.setFontWeight('bold');
      console.log(`[Excel] 既存シートにヘッダー列 "${warningHeader}" を補完しました。`);
    }
  },

  /**
   * 既存シートの2行目以降から重複照合キーと先頭一致行番号のマップを収集する。
   * @param {GoogleAppsScript.Spreadsheet.Sheet} sheet
   * @param {string=} sheetTimeZone
   * @return {Map<string, number>}
   * @private
   */
  collectExistingDuplicateKeys_(sheet, sheetTimeZone) {
    const keyMap = new Map();
    const lastRow = sheet.getLastRow();
    if (lastRow < 2) {
      return keyMap;
    }

    const tz = sheetTimeZone || CONFIG.TIMEZONE;
    const numCols = CONFIG.EXCEL_COLUMNS.AMOUNT + 1;
    const dataRange = sheet.getRange(2, 1, lastRow - 1, numCols);
    const values = dataRange.getValues();
    const displayValues = dataRange.getDisplayValues();
    values.forEach((row, index) => {
      const displayRow = displayValues[index] || [];
      const normalizedDate = this.normalizeReadTemporalCell_(
        row[CONFIG.EXCEL_COLUMNS.DATE],
        displayRow[CONFIG.EXCEL_COLUMNS.DATE],
        tz,
        (val, targetTz) => Formatter.normalizeExcelDateCell(val, targetTz),
        '不明'
      );
      const key = Formatter.buildReceiptDuplicateKey(
        normalizedDate,
        row[CONFIG.EXCEL_COLUMNS.COMPANY_NAME],
        row[CONFIG.EXCEL_COLUMNS.AMOUNT]
      );
      if (key && !keyMap.has(key)) {
        keyMap.set(key, index + 2);
      }
    });

    return keyMap;
  },

  /**
   * 既存Excelシリアル日付/日時の読取時にタイムゾーンズレを防ぐため、表示文字列を優先し、
   * 解析できない場合のみシート自身のタイムゾーンでDateをフォーマットする。
   * @param {*} rawValue
   * @param {string} displayValue
   * @param {string} sheetTimeZone
   * @param {function(*, string=): string} normalizeFn
   * @param {string} invalidValue
   * @return {*}
   * @private
   */
  normalizeReadTemporalCell_(rawValue, displayValue, sheetTimeZone, normalizeFn, invalidValue) {
    if (typeof rawValue === 'string') {
      return rawValue;
    }
    if (rawValue instanceof Date && !Number.isNaN(rawValue.getTime())) {
      const fromDisplay = normalizeFn(displayValue);
      if (fromDisplay && fromDisplay !== invalidValue) {
        return fromDisplay;
      }
      return normalizeFn(rawValue, sheetTimeZone);
    }
    return rawValue;
  },

  /**
   * 新規追記行に対して既存行・同一バッチ内行と重複照合し、警告列へ ⚠️ を付与する。
   * @param {Array<Array<string|number>>} rows
   * @param {Map<string, number>} existingKeyMap
   * @return {{rows: Array<Array<string|number>>, duplicateWarningCount: number}}
   * @private
   */
  applyDuplicateWarnings_(rows, existingKeyMap) {
    const batchKeyMap = new Map();
    let duplicateWarningCount = 0;

    const outputRows = rows.map((row) => {
      const outputRow = Array.from({ length: CONFIG.EXCEL_HEADERS.length }, (_, idx) =>
        row[idx] !== undefined ? row[idx] : ''
      );

      const dateText = Formatter.normalizeExcelDateCell(outputRow[CONFIG.EXCEL_COLUMNS.DATE]);
      const companyName = Formatter.sanitizeCompanyName(
        outputRow[CONFIG.EXCEL_COLUMNS.COMPANY_NAME]
      );
      const amount = Formatter.normalizeAmount(outputRow[CONFIG.EXCEL_COLUMNS.AMOUNT]);
      const fileName = String(outputRow[CONFIG.EXCEL_COLUMNS.FILE_NAME] || '');

      const key = Formatter.buildReceiptDuplicateKey(
        outputRow[CONFIG.EXCEL_COLUMNS.DATE],
        outputRow[CONFIG.EXCEL_COLUMNS.COMPANY_NAME],
        outputRow[CONFIG.EXCEL_COLUMNS.AMOUNT]
      );

      if (key && existingKeyMap.has(key)) {
        outputRow[CONFIG.EXCEL_COLUMNS.WARNING] = CONFIG.DUPLICATE_WARNING_MARK;
        duplicateWarningCount += 1;
        console.warn(
          `[ReceiptBatch] 重複の疑い "${fileName}" (${dateText}, ${companyName}, ${amount}円) - 既存Excelの${existingKeyMap.get(key)}行目と一致したため警告マークを付与しました。`
        );
      } else if (key && batchKeyMap.has(key)) {
        outputRow[CONFIG.EXCEL_COLUMNS.WARNING] = CONFIG.DUPLICATE_WARNING_MARK;
        duplicateWarningCount += 1;
        console.warn(
          `[ReceiptBatch] 重複の疑い "${fileName}" (${dateText}, ${companyName}, ${amount}円) - 今回バッチ内の "${batchKeyMap.get(key)}" と一致したため警告マークを付与しました。`
        );
      } else {
        outputRow[CONFIG.EXCEL_COLUMNS.WARNING] = '';
        if (key) {
          batchKeyMap.set(key, fileName);
        }
      }

      return outputRow;
    });

    return {
      rows: outputRows,
      duplicateWarningCount,
    };
  },

  /**
   * 一時Googleスプレッドシートを Drive API v3 の export エンドポイントで .xlsx バイナリとして取得する。
   * @param {string} spreadsheetId
   * @param {string} excelFileName
   * @return {GoogleAppsScript.Base.Blob}
   * @private
   */
  exportSpreadsheetAsXlsx_(spreadsheetId, excelFileName) {
    const exportUrl =
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(spreadsheetId)}/export` +
      `?mimeType=${encodeURIComponent(CONFIG.EXCEL_MIME_TYPE)}`;

    const response = UrlFetchApp.fetch(exportUrl, {
      method: 'get',
      headers: {
        Authorization: `Bearer ${ScriptApp.getOAuthToken()}`,
      },
      muteHttpExceptions: true,
    });

    const statusCode = response.getResponseCode();
    if (statusCode !== 200) {
      throw new Error(
        `スプレッドシートの .xlsx エクスポートに失敗しました (HTTP ${statusCode}): ${response.getContentText().slice(0, 500)}`
      );
    }

    return response.getBlob().setContentType(CONFIG.EXCEL_MIME_TYPE).setName(excelFileName);
  },

  /**
   * 既存 .xlsx 上書き前に元ファイルをそのままバックアップコピーし、期限切れバックアップを整理する。
   * @param {string} receiptFolderId
   * @param {GoogleAppsScript.Drive.File} existingFile
   * @param {string} excelFileName
   * @private
   */
  backupExistingExcel_(receiptFolderId, existingFile, excelFileName) {
    const backupFolderId = this.resolveBackupFolderId_(receiptFolderId);
    const backupFileName = this.buildBackupFileName_(excelFileName, new Date());

    const copied = Drive.Files.copy(
      {
        name: backupFileName,
        parents: [backupFolderId],
      },
      existingFile.getId(),
      { supportsAllDrives: true }
    );
    console.log(
      `[ExcelBackup] 上書き前バックアップを作成しました: "${backupFileName}" (ID: ${copied.id})`
    );

    try {
      this.pruneExpiredBackups_(backupFolderId, excelFileName);
    } catch (pruneError) {
      console.warn(
        `[ExcelBackup] 期限切れバックアップの整理中にエラーが発生しましたが、本処理を継続します: ${pruneError.message}`
      );
    }
  },

  /**
   * 保持期間（7日間）を超過した管理対象バックアップファイルをゴミ箱へ移動する。
   * @param {string} backupFolderId
   * @param {string} excelFileName
   * @private
   */
  pruneExpiredBackups_(backupFolderId, excelFileName) {
    const retentionMs = CONFIG.BACKUP_RETENTION_DAYS * 24 * 60 * 60 * 1000;
    const cutoffMs = Date.now() - retentionMs;
    const files = DriveService.listFilesInFolder(backupFolderId);
    let trashedCount = 0;

    files.forEach((file) => {
      if (file.getMimeType() !== CONFIG.EXCEL_MIME_TYPE) {
        return;
      }
      if (!this.isManagedBackupFile_(file.getName(), excelFileName)) {
        return;
      }
      if (file.getDateCreated().getTime() < cutoffMs) {
        DriveService.trashFile(file);
        trashedCount += 1;
      }
    });

    if (trashedCount > 0) {
      console.log(
        `[ExcelBackup] 保持期間 (${CONFIG.BACKUP_RETENTION_DAYS}日間) 超過のバックアップを ${trashedCount} 件ゴミ箱へ移動しました。`
      );
    }
  },

  /**
   * バックアップ保存先フォルダIDを解決する（BACKUP_FOLDER_ID 優先、未設定時は backup サブフォルダ）。
   * @param {string} receiptFolderId
   * @return {string}
   * @private
   */
  resolveBackupFolderId_(receiptFolderId) {
    const configuredId = ConfigService.getBackupFolderId();
    if (configuredId) {
      return configuredId;
    }
    return DriveService.getOrCreateSubfolder(receiptFolderId, CONFIG.BACKUP_SUBFOLDER_NAME).getId();
  },

  /**
   * 拡張子 .xlsx を除いたベース名を取得する。
   * @param {string} excelFileName
   * @return {string}
   * @private
   */
  getBackupBaseName_(excelFileName) {
    return String(excelFileName || '').replace(/\.xlsx$/i, '');
  },

  /**
   * タイムスタンプ付きバックアップファイル名を生成する。
   * @param {string} excelFileName
   * @param {Date} date
   * @return {string}
   * @private
   */
  buildBackupFileName_(excelFileName, date) {
    const baseName = this.getBackupBaseName_(excelFileName);
    const timestamp = Utilities.formatDate(date, CONFIG.TIMEZONE, 'yyyyMMdd_HHmmss');
    return `${baseName}_backup_${timestamp}.xlsx`;
  },

  /**
   * 本システムが作成した世代バックアップファイル名に一致するか判定する。
   * @param {string} fileName
   * @param {string} excelFileName
   * @return {boolean}
   * @private
   */
  isManagedBackupFile_(fileName, excelFileName) {
    const baseName = this.getBackupBaseName_(excelFileName);
    const escapedBase = baseName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const pattern = new RegExp(`^${escapedBase}_backup_\\d{8}_\\d{6}\\.xlsx$`, 'i');
    return pattern.test(String(fileName || ''));
  },
};
