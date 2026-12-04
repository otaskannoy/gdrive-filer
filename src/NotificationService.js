/**
 * レシート記帳明細の未通知分抽出およびHTMLメール通知モジュール
 */

const NotificationService = {
  /**
   * 未通知のレシート記帳明細を抽出し、HTMLメールで送信する。
   * 通知先未設定または通知対象が0件の場合はログ記録のみ行って終了する。
   * メール送信成功後にのみウォーターマーク（NOTIFICATION_LAST_RECORDED_AT）を更新する。
   * 送信前段階を含む例外発生時は警告ログへ記録し、ウォーターマークを更新せず終了する。
   */
  run() {
    try {
      this.runInternal_();
    } catch (err) {
      const message = err && err.message ? err.message : String(err);
      console.warn(
        `[Notification] 通知タスクの実行中にエラーが発生したため終了します（ウォーターマークは更新せず次回再試行します）: ${message}`
      );
    }
  },

  /**
   * 通知処理本体を実行する。
   * @private
   */
  runInternal_() {
    const toEmail = ConfigService.getNotificationEmail();
    if (!toEmail) {
      console.log('[Notification] NOTIFICATION_EMAIL が未設定のため、通知処理を終了します。');
      return;
    }

    const folderId = ConfigService.getReceiptFolderId();
    const excelFileName = ConfigService.getExcelFileName();
    const rawWatermark = ConfigService.getNotificationLastRecordedAt();

    let watermark = '';
    if (rawWatermark) {
      watermark = Formatter.normalizeExcelDateTimeCell(rawWatermark);
      if (!watermark) {
        console.warn(
          '[Notification] ウォーターマーク (NOTIFICATION_LAST_RECORDED_AT) の形式が不正なため、誤再送防止のため処理を中断します。'
        );
        return;
      }
    }

    const excelData = ExcelService.readReceiptRows(folderId, excelFileName);
    if (!excelData.exists) {
      console.log(
        `[Notification] 対象Excelファイル "${excelFileName}" が見つからないため、通知対象なしとして終了します。`
      );
      return;
    }

    const extracted = this.extractUnnotifiedItems_(excelData.rows, watermark);
    if (extracted.items.length === 0) {
      console.log(
        `[Notification] 未通知のレシート明細はありません（ウォーターマーク: ${watermark || '未設定'}）。通知をスキップして終了します。`
      );
      return;
    }

    const totalAmount = extracted.items.reduce((sum, item) => sum + item.amount, 0);
    const warningCount = extracted.items.filter((item) => Boolean(item.warning)).length;
    const todayStr = Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'yyyy-MM-dd');
    const subject = `[gdrive-filer] レシート記帳通知: ${extracted.items.length}件 (${todayStr})`;
    const folderUrl = DriveService.getFolderUrl(folderId);

    const htmlBody = this.buildHtmlBody_(
      extracted.items,
      totalAmount,
      warningCount,
      excelFileName,
      excelData.fileUrl,
      folderUrl
    );
    const textBody = this.buildTextBody_(
      extracted.items,
      totalAmount,
      warningCount,
      excelFileName,
      excelData.fileUrl,
      folderUrl
    );

    try {
      MailApp.sendEmail({
        to: toEmail,
        subject,
        body: textBody,
        htmlBody,
      });
    } catch (sendError) {
      console.warn(
        `[Notification] メール送信に失敗したためウォーターマークを更新せず終了します（次回再送されます）: ${sendError.message}`
      );
      return;
    }

    ConfigService.saveNotificationLastRecordedAt(extracted.maxRecordedAt);
    console.log(
      `[Notification] 通知メールを送信しました（対象: ${extracted.items.length}件, 合計: ¥${this.formatYen_(totalAmount)}, 重複警告: ${warningCount}件, ウォーターマーク更新: ${extracted.maxRecordedAt}）。`
    );
  },

  /**
   * 読み取ったExcel行配列からウォーターマーク以降の未通知明細を抽出し、最大記録日時を算出する。
   * @param {Array<Array<*>>} rows
   * @param {string} watermark
   * @return {{items: Array<Object>, maxRecordedAt: string}}
   * @private
   */
  extractUnnotifiedItems_(rows, watermark) {
    const cols = CONFIG.EXCEL_COLUMNS;
    const items = [];
    let maxRecordedAt = '';

    rows.forEach((row, index) => {
      const isBlankRow = row.every(
        (cell) => String(cell === null || cell === undefined ? '' : cell).trim() === ''
      );
      if (isBlankRow) {
        return;
      }

      const recordedAt = Formatter.normalizeExcelDateTimeCell(row[cols.RECORDED_AT]);
      if (!recordedAt) {
        console.warn(
          `[Notification] Excelの${index + 2}行目は記録日時が不正または空のため、通知対象から除外しました。`
        );
        return;
      }

      if (watermark && recordedAt <= watermark) {
        return;
      }

      const warningRaw = Formatter.sanitizeCellText(row[cols.WARNING], '');
      const item = {
        date: Formatter.normalizeExcelDateCell(row[cols.DATE]),
        category: Formatter.normalizeCategory(row[cols.CATEGORY]),
        companyName: Formatter.sanitizeCompanyName(row[cols.COMPANY_NAME]),
        amount: Formatter.normalizeAmount(row[cols.AMOUNT]),
        paymentMethod: Formatter.sanitizeCellText(row[cols.PAYMENT_METHOD], '不明'),
        mainItems: Formatter.sanitizeCellText(row[cols.MAIN_ITEMS], '不明'),
        fileName: Formatter.sanitizeCellText(row[cols.FILE_NAME], ''),
        recordedAt,
        warning: warningRaw,
      };

      items.push(item);
      if (!maxRecordedAt || recordedAt > maxRecordedAt) {
        maxRecordedAt = recordedAt;
      }
    });

    return { items, maxRecordedAt };
  },

  /**
   * 金額を3桁カンマ区切り文字列へ整形する。
   * @param {number} amount
   * @return {string}
   * @private
   */
  formatYen_(amount) {
    return String(Math.round(Number(amount || 0))).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  },

  /**
   * HTTP(S) URLを検証してエスケープ済みHTMLリンクを返す。無効なURL時はラベル文字列のみ返す。
   * @param {string} url
   * @param {string} label
   * @return {string}
   * @private
   */
  buildSafeLinkHtml_(url, label) {
    const safeLabel = Formatter.escapeHtml(label);
    const hasHttpUrl = /^https?:\/\//i.test(String(url || ''));
    if (!hasHttpUrl) {
      return safeLabel;
    }
    const safeUrl = Formatter.escapeHtml(url);
    return `<a href="${safeUrl}" style="color:#1a73e8;text-decoration:none;">${safeLabel}</a>`;
  },

  /**
   * HTML形式のメール本文を組み立てる。
   * @param {Array<Object>} items
   * @param {number} totalAmount
   * @param {number} warningCount
   * @param {string} excelFileName
   * @param {string} fileUrl
   * @param {string} folderUrl
   * @return {string}
   * @private
   */
  buildHtmlBody_(items, totalAmount, warningCount, excelFileName, fileUrl, folderUrl) {
    const fileLinkHtml = this.buildSafeLinkHtml_(fileUrl, excelFileName);
    const hasFolderHttpUrl = /^https?:\/\//i.test(String(folderUrl || ''));
    const folderLinkSegment = hasFolderHttpUrl
      ? ` / レシートフォルダ: ${this.buildSafeLinkHtml_(folderUrl, 'Googleドライブで開く')}`
      : '';

    const warningBadgeHtml =
      warningCount > 0
        ? ` / <span style="color:#b45309;font-weight:bold;">重複の疑い: ${warningCount}件</span>`
        : '';

    const rowsHtml = items
      .map((item) => {
        const rowBg = item.warning ? 'background-color:#fff8e1;' : 'background-color:#ffffff;';
        return (
          `<tr style="${rowBg}">` +
          `<td style="padding:8px;border:1px solid #d1d5db;white-space:nowrap;">${Formatter.escapeHtml(item.date)}</td>` +
          `<td style="padding:8px;border:1px solid #d1d5db;white-space:nowrap;">${Formatter.escapeHtml(item.category)}</td>` +
          `<td style="padding:8px;border:1px solid #d1d5db;">${Formatter.escapeHtml(item.companyName)}</td>` +
          `<td style="padding:8px;border:1px solid #d1d5db;text-align:right;white-space:nowrap;">¥${this.formatYen_(item.amount)}</td>` +
          `<td style="padding:8px;border:1px solid #d1d5db;white-space:nowrap;">${Formatter.escapeHtml(item.paymentMethod)}</td>` +
          `<td style="padding:8px;border:1px solid #d1d5db;">${Formatter.escapeHtml(item.mainItems)}</td>` +
          `<td style="padding:8px;border:1px solid #d1d5db;word-break:break-all;">${Formatter.escapeHtml(item.fileName)}</td>` +
          `<td style="padding:8px;border:1px solid #d1d5db;text-align:center;white-space:nowrap;">${Formatter.escapeHtml(item.warning)}</td>` +
          '</tr>'
        );
      })
      .join('');

    return (
      '<div style="font-family:-apple-system,BlinkMacSystemFont,\'Segoe UI\',sans-serif;color:#1f2937;font-size:14px;line-height:1.5;">' +
      '<h2 style="margin:0 0 12px;font-size:16px;color:#111827;">レシート記帳通知</h2>' +
      '<p style="margin:0 0 8px;">未通知の記帳明細をお知らせします。</p>' +
      `<p style="margin:0 0 12px;">記帳先ファイル: ${fileLinkHtml}${folderLinkSegment}</p>` +
      `<p style="margin:0 0 16px;padding:10px 12px;background-color:#f3f4f6;border-radius:6px;">` +
      `<strong>件数:</strong> ${items.length}件 / <strong>合計金額:</strong> ¥${this.formatYen_(totalAmount)}${warningBadgeHtml}` +
      '</p>' +
      '<table style="border-collapse:collapse;width:100%;font-size:13px;">' +
      '<thead>' +
      '<tr style="background-color:#f9fafb;text-align:left;">' +
      '<th style="padding:8px;border:1px solid #d1d5db;">日付</th>' +
      '<th style="padding:8px;border:1px solid #d1d5db;">区分</th>' +
      '<th style="padding:8px;border:1px solid #d1d5db;">店舗・会社名</th>' +
      '<th style="padding:8px;border:1px solid #d1d5db;text-align:right;">税込金額</th>' +
      '<th style="padding:8px;border:1px solid #d1d5db;">決済手段</th>' +
      '<th style="padding:8px;border:1px solid #d1d5db;">主な品目</th>' +
      '<th style="padding:8px;border:1px solid #d1d5db;">ファイル名</th>' +
      '<th style="padding:8px;border:1px solid #d1d5db;text-align:center;">警告</th>' +
      '</tr>' +
      '</thead>' +
      `<tbody>${rowsHtml}</tbody>` +
      '</table>' +
      '</div>'
    );
  },

  /**
   * プレーンテキスト形式のフォールバックメール本文を組み立てる。
   * @param {Array<Object>} items
   * @param {number} totalAmount
   * @param {number} warningCount
   * @param {string} excelFileName
   * @param {string} fileUrl
   * @param {string} folderUrl
   * @return {string}
   * @private
   */
  buildTextBody_(items, totalAmount, warningCount, excelFileName, fileUrl, folderUrl) {
    const hasFolderHttpUrl = /^https?:\/\//i.test(String(folderUrl || ''));
    const lines = [
      'レシート記帳通知',
      `記帳先ファイル: ${excelFileName}${fileUrl ? ` (${fileUrl})` : ''}`,
      ...(hasFolderHttpUrl ? [`レシートフォルダ: ${folderUrl}`] : []),
      `件数: ${items.length}件 / 合計金額: ¥${this.formatYen_(totalAmount)}${warningCount > 0 ? ` / 重複の疑い: ${warningCount}件` : ''}`,
      '',
    ];

    items.forEach((item, index) => {
      const warningSuffix = item.warning ? ` [${item.warning} 重複の疑い]` : '';
      lines.push(
        `${index + 1}. ${item.date} | ${item.category} | ${item.companyName} | ¥${this.formatYen_(item.amount)} | ${item.paymentMethod} | ${item.mainItems} | ${item.fileName}${warningSuffix}`
      );
    });

    return lines.join('\n');
  },
};
