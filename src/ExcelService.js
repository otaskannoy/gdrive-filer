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
   */
  appendReceiptRows(folderId, excelFileName, rows) {
    if (!rows || rows.length === 0) {
      return;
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
      let sheet = spreadsheet.getSheetByName(CONFIG.EXCEL_SHEET_NAME);

      if (!sheet) {
        sheet = spreadsheet.insertSheet(CONFIG.EXCEL_SHEET_NAME);
        console.log(
          `[Excel] シート "${CONFIG.EXCEL_SHEET_NAME}" が見つからなかったため新規作成しました。`
        );
      }

      if (sheet.getLastRow() === 0) {
        this.writeHeaderRow_(sheet);
      }

      const startRow = sheet.getLastRow() + 1;
      sheet.getRange(startRow, 1, rows.length, CONFIG.EXCEL_HEADERS.length).setValues(rows);

      // エクスポート前にシートへの変更を確実に反映させる
      SpreadsheetApp.flush();

      const xlsxBlob = this.exportSpreadsheetAsXlsx_(tempSpreadsheetId, excelFileName);

      if (existingFile) {
        Drive.Files.update({}, existingFile.getId(), xlsxBlob, {
          supportsAllDrives: true,
        });
        console.log(
          `[Excel] 既存ファイル "${excelFileName}" (ID: ${existingFile.getId()}) に ${rows.length} 行を追記して上書きしました。`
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
          `[Excel] 新規ファイル "${excelFileName}" (ID: ${createdExcel.id}) を作成し、${rows.length} 行を記録しました。`
        );
      }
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
   * 1行目にヘッダー行を書き込み、見出し書式を設定する。
   * @param {GoogleAppsScript.Spreadsheet.Sheet} sheet
   * @private
   */
  writeHeaderRow_(sheet) {
    const headerRange = sheet.getRange(1, 1, 1, CONFIG.EXCEL_HEADERS.length);
    headerRange.setValues([CONFIG.EXCEL_HEADERS]);
    headerRange.setFontWeight('bold');
    sheet.setFrozenRows(1);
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
};
