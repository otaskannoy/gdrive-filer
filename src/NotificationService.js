/**
 * レシート記帳明細の未通知分抽出およびHTMLメール通知モジュール
 */

const NotificationService = {
  RESCAN_GUIDE:
    '再スキャンする場合は、新しいファイルの名前を「再_」＋上記のファイル名にしてレシートフォルダへ入れてください。次回の処理で該当行を上書きします。',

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
    const warningCount = extracted.items.filter(
      (item) => Formatter.parseWarningCell(item.warning).isDuplicate
    ).length;
    const anomalies = this.buildAnomalies_(extracted.items, folderId);
    const todayStr = Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'yyyy-MM-dd');
    const subject =
      anomalies.length > 0
        ? `【異常あり】[gdrive-filer] レシート記帳通知: ${extracted.items.length}件中${anomalies.length}件要確認 (${todayStr})`
        : `[gdrive-filer] レシート記帳通知: ${extracted.items.length}件 (${todayStr})`;
    const folderUrl = DriveService.getFolderUrl(folderId);

    const summaries = this.buildSummaries(extracted.items);

    const htmlBody = this.buildHtmlBody_(
      extracted.items,
      totalAmount,
      warningCount,
      excelFileName,
      excelData.fileUrl,
      folderUrl,
      summaries,
      anomalies
    );
    const textBody = this.buildTextBody_(
      extracted.items,
      totalAmount,
      warningCount,
      excelFileName,
      excelData.fileUrl,
      folderUrl,
      summaries,
      anomalies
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
      `[Notification] 通知メールを送信しました（対象: ${extracted.items.length}件, 合計: ¥${this.formatYen_(totalAmount)}, 重複警告: ${warningCount}件, スキャン異常: ${anomalies.length}件, ウォーターマーク更新: ${extracted.maxRecordedAt}）。`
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
   * スキャン異常（要確認）の明細を抽出し、理由と Drive リンクを添える。
   * @param {Array<Object>} items
   * @param {string} folderId
   * @return {Array<{item: Object, reasons: string[], fileUrl: string}>}
   * @private
   */
  buildAnomalies_(items, folderId) {
    return items.reduce((anomalies, item) => {
      const reasons = Formatter.parseWarningCell(item.warning).anomalyReasons;
      if (reasons.length > 0) {
        anomalies.push({ item, reasons, fileUrl: this.resolveFileUrl_(folderId, item.fileName) });
      }
      return anomalies;
    }, []);
  },

  /**
   * ファイル名から Drive の URL を解決する。見つからない場合や例外時は空文字を返す。
   * @param {string} folderId
   * @param {string} fileName
   * @return {string}
   * @private
   */
  resolveFileUrl_(folderId, fileName) {
    try {
      if (!fileName || typeof DriveService.findFileByNameInFolder !== 'function') return '';
      const file = DriveService.findFileByNameInFolder(folderId, fileName);
      return file && typeof file.getUrl === 'function' ? file.getUrl() : '';
    } catch (err) {
      const message = err && err.message ? err.message : String(err);
      console.warn(`[Notification] ファイルリンクの取得に失敗しました: ${message}`);
      return '';
    }
  },

  /**
   * HTML本文のスキャン異常セクションを組み立てる。0件なら空文字。
   * @param {Array<{item: Object, reasons: string[], fileUrl: string}>} anomalies
   * @return {string}
   * @private
   */
  buildAnomalySectionHtml_(anomalies) {
    if (anomalies.length === 0) {
      return '';
    }

    const entriesHtml = anomalies
      .map(({ item, reasons, fileUrl }) => {
        const linkNote = /^https?:\/\//i.test(String(fileUrl || ''))
          ? ''
          : '（リンク取得不可。レシートフォルダで確認してください）';
        return (
          '<li style="margin:0 0 8px;word-break:break-all;">' +
          `${this.buildSafeLinkHtml_(fileUrl, item.fileName)}${linkNote}<br>` +
          `<span style="color:#dc2626;font-weight:bold;">理由: ${Formatter.escapeHtml(reasons.join(CONFIG.ANOMALY_REASON_SEPARATOR))}</span><br>` +
          `${Formatter.escapeHtml(item.date)} / ${Formatter.escapeHtml(item.companyName)} / ¥${this.formatYen_(item.amount)}` +
          '</li>'
        );
      })
      .join('');

    return (
      '<div style="margin:0 0 16px;padding:10px 12px;background-color:#fef2f2;border:1px solid #dc2626;border-radius:6px;">' +
      `<h3 style="margin:0 0 8px;font-size:14px;color:#b91c1c;">スキャン異常（要確認）: ${anomalies.length}件</h3>` +
      `<ul style="margin:0 0 8px;padding-left:20px;">${entriesHtml}</ul>` +
      `<p style="margin:0;font-size:12px;">${Formatter.escapeHtml(this.RESCAN_GUIDE)}</p>` +
      '</div>'
    );
  },

  /**
   * 明細を区分別・決済手段別に集計する（月次レポートからも共通利用される）。
   * 注意: 現行の 2 値区分仕様では '事業用' 以外の値はすべて '家計' として扱う（将来区分追加時は要見直し）。
   * @param {Array<Object>} items
   * @return {{categories: Array<{label: string, count: number, amount: number}>, paymentMethods: Array<{label: string, count: number, amount: number}>}}
   */
  buildSummaries(items) {
    const categoryMap = {
      家計: { label: '家計', count: 0, amount: 0 },
      事業用: { label: '事業用', count: 0, amount: 0 },
    };

    items.forEach((item) => {
      const key = item.category === '事業用' ? '事業用' : '家計';
      categoryMap[key].count += 1;
      categoryMap[key].amount += Number(item.amount || 0);
    });

    const categories = [categoryMap['家計'], categoryMap['事業用']];

    const paymentMap = new Map();
    items.forEach((item) => {
      const label = Formatter.sanitizeCellText(item.paymentMethod, '不明');
      if (!paymentMap.has(label)) {
        paymentMap.set(label, { label, count: 0, amount: 0 });
      }
      const entry = paymentMap.get(label);
      entry.count += 1;
      entry.amount += Number(item.amount || 0);
    });

    const paymentMethods = Array.from(paymentMap.values()).sort((a, b) => {
      if (b.amount !== a.amount) return b.amount - a.amount;
      if (b.count !== a.count) return b.count - a.count;
      return a.label < b.label ? -1 : a.label > b.label ? 1 : 0;
    });

    return { categories, paymentMethods };
  },

  /**
   * 後方互換エイリアス（新規利用は buildSummaries を使用）。
   * @param {Array<Object>} items
   * @return {{categories: Array<{label: string, count: number, amount: number}>, paymentMethods: Array<{label: string, count: number, amount: number}>}}
   * @private
   */
  buildSummaries_(items) {
    return this.buildSummaries(items);
  },

  /**
   * HTML形式のメール本文を組み立てる。
   * @param {Array<Object>} items
   * @param {number} totalAmount
   * @param {number} warningCount
   * @param {string} excelFileName
   * @param {string} fileUrl
   * @param {string} folderUrl
   * @param {{categories: Array<{label: string, count: number, amount: number}>, paymentMethods: Array<{label: string, count: number, amount: number}>}=} summaries
   * @param {Array<{item: Object, reasons: string[], fileUrl: string}>=} anomalies
   * @return {string}
   * @private
   */
  buildHtmlBody_(
    items,
    totalAmount,
    warningCount,
    excelFileName,
    fileUrl,
    folderUrl,
    summaries,
    anomalies = []
  ) {
    const resolvedSummaries = summaries || this.buildSummaries(items);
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
        const parsed = Formatter.parseWarningCell(item.warning);
        let rowColor = '#ffffff';
        if (parsed.anomalyReasons.length > 0) {
          rowColor = '#fee2e2';
        } else if (parsed.isDuplicate) {
          rowColor = '#fff8e1';
        }
        const rowBg = `background-color:${rowColor};`;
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
      this.buildAnomalySectionHtml_(anomalies) +
      '<p style="margin:0 0 8px;">未通知の記帳明細をお知らせします。</p>' +
      `<p style="margin:0 0 12px;">記帳先ファイル: ${fileLinkHtml}${folderLinkSegment}</p>` +
      `<p style="margin:0 0 16px;padding:10px 12px;background-color:#f3f4f6;border-radius:6px;">` +
      `<strong>件数:</strong> ${items.length}件 / <strong>合計金額:</strong> ¥${this.formatYen_(totalAmount)}${warningBadgeHtml}` +
      '</p>' +
      '<table style="border-collapse:collapse;width:auto;font-size:13px;margin:0 0 12px;">' +
      '<thead><tr style="background-color:#f9fafb;text-align:left;">' +
      '<th style="padding:6px 8px;border:1px solid #d1d5db;">区分</th>' +
      '<th style="padding:6px 8px;border:1px solid #d1d5db;text-align:right;">件数</th>' +
      '<th style="padding:6px 8px;border:1px solid #d1d5db;text-align:right;">小計</th>' +
      '</tr></thead><tbody>' +
      resolvedSummaries.categories
        .map(
          (entry) =>
            `<tr><td style="padding:6px 8px;border:1px solid #d1d5db;">${Formatter.escapeHtml(entry.label)}</td>` +
            `<td style="padding:6px 8px;border:1px solid #d1d5db;text-align:right;white-space:nowrap;">${entry.count}件</td>` +
            `<td style="padding:6px 8px;border:1px solid #d1d5db;text-align:right;white-space:nowrap;">¥${this.formatYen_(entry.amount)}</td></tr>`
        )
        .join('') +
      '</tbody></table>' +
      '<table style="border-collapse:collapse;width:auto;font-size:13px;margin:0 0 16px;">' +
      '<thead><tr style="background-color:#f9fafb;text-align:left;">' +
      '<th style="padding:6px 8px;border:1px solid #d1d5db;">決済手段</th>' +
      '<th style="padding:6px 8px;border:1px solid #d1d5db;text-align:right;">件数</th>' +
      '<th style="padding:6px 8px;border:1px solid #d1d5db;text-align:right;">小計</th>' +
      '</tr></thead><tbody>' +
      resolvedSummaries.paymentMethods
        .map(
          (entry) =>
            `<tr><td style="padding:6px 8px;border:1px solid #d1d5db;">${Formatter.escapeHtml(entry.label)}</td>` +
            `<td style="padding:6px 8px;border:1px solid #d1d5db;text-align:right;white-space:nowrap;">${entry.count}件</td>` +
            `<td style="padding:6px 8px;border:1px solid #d1d5db;text-align:right;white-space:nowrap;">¥${this.formatYen_(entry.amount)}</td></tr>`
        )
        .join('') +
      '</tbody></table>' +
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
   * @param {{categories: Array<{label: string, count: number, amount: number}>, paymentMethods: Array<{label: string, count: number, amount: number}>}=} summaries
   * @param {Array<{item: Object, reasons: string[], fileUrl: string}>=} anomalies
   * @return {string}
   * @private
   */
  buildTextBody_(
    items,
    totalAmount,
    warningCount,
    excelFileName,
    fileUrl,
    folderUrl,
    summaries,
    anomalies = []
  ) {
    const resolvedSummaries = summaries || this.buildSummaries(items);
    const hasFolderHttpUrl = /^https?:\/\//i.test(String(folderUrl || ''));
    const anomalyLines = [];
    if (anomalies.length > 0) {
      anomalyLines.push('', `【スキャン異常（要確認）】${anomalies.length}件`);
      anomalies.forEach(({ item, reasons, fileUrl: itemUrl }, index) => {
        anomalyLines.push(
          `${index + 1}. ${item.fileName}`,
          `   理由: ${reasons.join(CONFIG.ANOMALY_REASON_SEPARATOR)}`,
          `   ${item.date} / ${item.companyName} / ¥${this.formatYen_(item.amount)}`,
          `   リンク: ${itemUrl || '取得不可（レシートフォルダで確認してください）'}`
        );
      });
      anomalyLines.push(this.RESCAN_GUIDE, '');
    }

    const lines = [
      'レシート記帳通知',
      ...anomalyLines,
      `記帳先ファイル: ${excelFileName}${fileUrl ? ` (${fileUrl})` : ''}`,
      ...(hasFolderHttpUrl ? [`レシートフォルダ: ${folderUrl}`] : []),
      `件数: ${items.length}件 / 合計金額: ¥${this.formatYen_(totalAmount)}${warningCount > 0 ? ` / 重複の疑い: ${warningCount}件` : ''}`,
      '',
    ];

    lines.push('【区分別集計】');
    resolvedSummaries.categories.forEach((entry) => {
      lines.push(`- ${entry.label}: ${entry.count}件 / ¥${this.formatYen_(entry.amount)}`);
    });
    lines.push('');

    lines.push('【決済手段別集計】');
    resolvedSummaries.paymentMethods.forEach((entry) => {
      lines.push(`- ${entry.label}: ${entry.count}件 / ¥${this.formatYen_(entry.amount)}`);
    });
    lines.push('');

    items.forEach((item, index) => {
      const parsed = Formatter.parseWarningCell(item.warning);
      let warningSuffix = '';
      if (parsed.isDuplicate) {
        warningSuffix += ` [${CONFIG.DUPLICATE_WARNING_MARK} 重複の疑い]`;
      }
      if (parsed.anomalyReasons.length > 0) {
        warningSuffix += ` [要確認: ${parsed.anomalyReasons.join(CONFIG.ANOMALY_REASON_SEPARATOR)}]`;
      }
      lines.push(
        `${index + 1}. ${item.date} | ${item.category} | ${item.companyName} | ¥${this.formatYen_(item.amount)} | ${item.paymentMethod} | ${item.mainItems} | ${item.fileName}${warningSuffix}`
      );
    });

    return lines.join('\n');
  },
};
