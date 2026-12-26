/**
 * 月次レシートレポート生成・メール送信モジュール
 */

const ReportService = {
  TOP_STORES_LIMIT: 10,

  /**
   * 月次レポートタスクの実行エントリポイント。
   * @param {string=} targetYearMonth 対象年月（例: '2026/12'）。省略時は前月分を自動解決。
   */
  run(targetYearMonth) {
    try {
      this.runInternal_(targetYearMonth);
    } catch (err) {
      const message = err && err.message ? err.message : String(err);
      console.warn(
        `[Report] 月次レポートタスクの実行中にエラーが発生したため終了します: ${message}`
      );
    }
  },

  /**
   * 月次レポート処理本体。
   * @param {string=} targetYearMonth
   * @private
   */
  runInternal_(targetYearMonth) {
    const toEmail = ConfigService.getNotificationEmail();
    if (!toEmail) {
      console.log('[Report] NOTIFICATION_EMAIL が未設定のため、月次レポート処理を終了します。');
      return;
    }

    const targetYearMonthStr = this.resolveTargetYearMonth_(targetYearMonth);
    if (!targetYearMonthStr) {
      console.warn('[Report] 対象年月の指定が不正なため、月次レポート処理を中断します。');
      return;
    }

    const previousYearMonthStr = this.getPreviousYearMonth_(targetYearMonthStr);

    const folderId = ConfigService.getReceiptFolderId();
    const excelFileName = ConfigService.getExcelFileName();

    const excelData = ExcelService.readReceiptRows(folderId, excelFileName);
    if (!excelData.exists) {
      console.log(`[Report] 対象Excelファイル "${excelFileName}" が見つからないため終了します。`);
      return;
    }

    const targetExtracted = this.extractMonthlyItems_(excelData.rows, targetYearMonthStr);
    if (targetExtracted.excludedInvalidDateCount > 0) {
      console.log(
        `[Report] 日付が不正・不明のため ${targetExtracted.excludedInvalidDateCount} 件を除外しました。`
      );
    }

    if (targetExtracted.items.length === 0) {
      console.log(
        `[Report] ${targetYearMonthStr} の対象明細が 0 件のため、月次レポート送信をスキップします。`
      );
      return;
    }

    const dictResult = CompanyNormalizer.loadCompanyDictionary(folderId);

    const previousExtracted = this.extractMonthlyItems_(excelData.rows, previousYearMonthStr);

    const summary = this.buildMonthlySummary_(
      targetExtracted.items,
      previousExtracted.items,
      dictResult.map
    );

    if (dictResult.exists && summary.unregisteredStores.length > 0) {
      console.log(`[Report] 名寄せ辞書未登録の店舗: ${summary.unregisteredStores.join(', ')}`);
    }

    const folderUrl = DriveService.getFolderUrl(folderId);
    const subject = `[gdrive-filer] 月次レシートレポート: ${targetYearMonthStr} (${summary.totalCount}件 / ¥${this.formatYen_(summary.totalAmount)})`;

    const htmlBody = this.buildHtmlBody_(
      targetYearMonthStr,
      previousYearMonthStr,
      summary,
      excelFileName,
      excelData.fileUrl,
      folderUrl
    );
    const textBody = this.buildTextBody_(
      targetYearMonthStr,
      previousYearMonthStr,
      summary,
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
      console.warn(`[Report] メール送信に失敗したため終了します: ${sendError.message}`);
      return;
    }

    console.log(
      `[Report] 月次レポートメールを送信しました（対象: ${targetYearMonthStr}, 件数: ${summary.totalCount}件, 合計: ¥${this.formatYen_(summary.totalAmount)}, 重複警告: ${summary.warningCount}件）。`
    );
  },

  /**
   * 対象年月を解決する。省略・空文字の場合は前月分を返す。
   * @param {string=} rawYearMonth
   * @param {Date=} now
   * @return {string} 'YYYY/MM' 形式。不正時は空文字。
   * @private
   */
  resolveTargetYearMonth_(rawYearMonth, now) {
    if (rawYearMonth !== undefined && rawYearMonth !== null && String(rawYearMonth).trim() !== '') {
      const normalized = Formatter.toHalfWidthDigits(rawYearMonth).trim();
      const match = normalized.match(/^(\d{4})[/-](\d{1,2})$/);
      if (!match) {
        return '';
      }
      const year = Number(match[1]);
      const month = Number(match[2]);
      if (year < 1900 || year > 2100 || month < 1 || month > 12) {
        return '';
      }
      return `${String(year).padStart(4, '0')}/${String(month).padStart(2, '0')}`;
    }

    const currentYm = Utilities.formatDate(now || new Date(), CONFIG.TIMEZONE, 'yyyy/MM');
    return this.getPreviousYearMonth_(currentYm);
  },

  /**
   * 'YYYY/MM' の前月を返す。不正値は空文字。
   * @param {string} yearMonth
   * @return {string}
   * @private
   */
  getPreviousYearMonth_(yearMonth) {
    const match = String(yearMonth || '').match(/^(\d{4})\/(\d{2})$/);
    if (!match) {
      return '';
    }
    const year = Number(match[1]);
    const month = Number(match[2]);
    if (month < 1 || month > 12) {
      return '';
    }
    if (month === 1) {
      return `${String(year - 1).padStart(4, '0')}/12`;
    }
    return `${String(year).padStart(4, '0')}/${String(month - 1).padStart(2, '0')}`;
  },

  /**
   * Excel行から対象年月の明細を抽出する。
   * @param {Array<Array<*>>} rows
   * @param {string} targetYearMonth 'YYYY/MM' 形式
   * @return {{items: Array<Object>, excludedInvalidDateCount: number}}
   * @private
   */
  extractMonthlyItems_(rows, targetYearMonth) {
    const cols = CONFIG.EXCEL_COLUMNS;
    const items = [];
    let excludedInvalidDateCount = 0;

    rows.forEach((row) => {
      const isBlankRow = row.every(
        (cell) => String(cell === null || cell === undefined ? '' : cell).trim() === ''
      );
      if (isBlankRow) {
        return;
      }

      const date = Formatter.normalizeExcelDateCell(row[cols.DATE]);
      if (date === '不明') {
        excludedInvalidDateCount += 1;
        return;
      }

      if (date.slice(0, 7) !== targetYearMonth) {
        return;
      }

      items.push({
        date,
        category: Formatter.normalizeCategory(row[cols.CATEGORY]),
        companyName: Formatter.sanitizeCompanyName(row[cols.COMPANY_NAME]),
        amount: Formatter.normalizeAmount(row[cols.AMOUNT]),
        paymentMethod: Formatter.sanitizeCellText(row[cols.PAYMENT_METHOD], '不明'),
        warning: Formatter.sanitizeCellText(row[cols.WARNING], ''),
        mainItems: Formatter.sanitizeCellText(row[cols.MAIN_ITEMS], ''),
      });
    });

    return { items, excludedInvalidDateCount };
  },

  /**
   * 対象月・前月の明細から月次サマリーを構築する。
   * @param {Array<Object>} targetItems
   * @param {Array<Object>} previousItems
   * @param {Map<string, string>=} companyDictionaryMap
   * @return {{
   *   totalCount: number,
   *   totalAmount: number,
   *   warningCount: number,
   *   anomalyCount: number,
   *   zeroAmountCount: number,
   *   previousTotalAmount: number,
   *   momDiff: Object,
   *   categories: Array<{label: string, count: number, amount: number, sharePercent: number, momDiff: Object}>,
   *   paymentMethods: Array<{label: string, count: number, amount: number}>,
   *   topStores: Array<{label: string, count: number, amount: number}>,
   *   unregisteredStores: Array<string>
   * }}
   * @private
   */
  buildMonthlySummary_(targetItems, previousItems, companyDictionaryMap) {
    const targetSummaries = NotificationService.buildSummaries(targetItems);
    const previousSummaries = NotificationService.buildSummaries(previousItems || []);

    const totalCount = targetItems.length;
    const totalAmount = targetItems.reduce((sum, item) => sum + Number(item.amount || 0), 0);
    const parsedWarnings = targetItems.map((item) => Formatter.parseWarningCell(item.warning));
    const warningCount = parsedWarnings.filter((parsed) => parsed.isDuplicate).length;
    const anomalyCount = parsedWarnings.filter((parsed) => parsed.anomalyReasons.length > 0).length;
    // 正当な全額ポイント払いは除く（'・未差引' 付きは除外しない）
    const zeroAmountCount = targetItems.filter(
      (item) =>
        Number(item.amount || 0) === 0 && !/（ポイント\d+円利用）$/.test(item.mainItems || '')
    ).length;
    const previousTotalAmount = (previousItems || []).reduce(
      (sum, item) => sum + Number(item.amount || 0),
      0
    );

    const momDiff = this.buildMomDiff_(totalAmount, previousTotalAmount);

    // 前月区分別マップを構築
    const prevCategoryMap = {};
    previousSummaries.categories.forEach((entry) => {
      prevCategoryMap[entry.label] = entry.amount;
    });

    const categories = targetSummaries.categories.map((entry) => ({
      label: entry.label,
      count: entry.count,
      amount: entry.amount,
      sharePercent: totalAmount > 0 ? Math.round((entry.amount / totalAmount) * 1000) / 10 : 0,
      momDiff: this.buildMomDiff_(entry.amount, prevCategoryMap[entry.label] || 0),
    }));

    const paymentMethods = targetSummaries.paymentMethods;

    // 店舗・会社名別集計（上位10件）
    const storeMap = new Map();
    const unregisteredSet = new Set();
    targetItems.forEach((item) => {
      const normalized = CompanyNormalizer.normalizeWithMeta(
        item.companyName,
        companyDictionaryMap
      );
      const label = normalized.name;
      if (!storeMap.has(label)) {
        storeMap.set(label, { label, count: 0, amount: 0 });
      }
      const entry = storeMap.get(label);
      entry.count += 1;
      entry.amount += Number(item.amount || 0);

      if (!normalized.registered && normalized.ruleNormalized !== '不明') {
        unregisteredSet.add(normalized.ruleNormalized);
      }
    });

    const topStores = Array.from(storeMap.values())
      .sort((a, b) => {
        if (b.amount !== a.amount) return b.amount - a.amount;
        if (b.count !== a.count) return b.count - a.count;
        return a.label < b.label ? -1 : a.label > b.label ? 1 : 0;
      })
      .slice(0, this.TOP_STORES_LIMIT);

    return {
      totalCount,
      totalAmount,
      warningCount,
      anomalyCount,
      zeroAmountCount,
      previousTotalAmount,
      momDiff,
      categories,
      paymentMethods,
      topStores,
      unregisteredStores: Array.from(unregisteredSet),
    };
  },

  /**
   * 前月比を算出する。
   * @param {number} currentAmount
   * @param {number} previousAmount
   * @return {{diffAmount: number, diffPercent: number|null}}
   * @private
   */
  buildMomDiff_(currentAmount, previousAmount) {
    return {
      diffAmount: currentAmount - previousAmount,
      diffPercent:
        previousAmount > 0
          ? Math.round(((currentAmount - previousAmount) / previousAmount) * 1000) / 10
          : null,
    };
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
   * パーセンテージを小数第1位の文字列へ整形する。
   * @param {number} value
   * @return {string}
   * @private
   */
  formatPercent_(value) {
    return Number(value || 0).toFixed(1) + '%';
  },

  /**
   * 前月比表示文字列を生成する。
   * @param {{diffAmount: number, diffPercent: number|null}} momDiff
   * @return {string}
   * @private
   */
  formatMomDiff_(momDiff) {
    const sign = momDiff.diffAmount >= 0 ? '+' : '-';
    const amountStr = `${sign}¥${this.formatYen_(Math.abs(momDiff.diffAmount))}`;
    if (momDiff.diffPercent === null) {
      return `${amountStr} (—)`;
    }
    const percentSign = momDiff.diffPercent >= 0 ? '+' : '-';
    return `${amountStr} (${percentSign}${this.formatPercent_(Math.abs(momDiff.diffPercent))})`;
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
   * スキャン異常・0円レシートの注記を組み立てる。両方0件なら空文字。
   * @param {{anomalyCount: number, zeroAmountCount: number}} summary
   * @return {string}
   * @private
   */
  buildAnomalyNote_(summary) {
    const parts = [];
    if (summary.anomalyCount > 0) {
      parts.push(`スキャン異常（要確認） ${summary.anomalyCount}件`);
    }
    if (summary.zeroAmountCount > 0) {
      parts.push(`0円レシート ${summary.zeroAmountCount}件（全額ポイント払いを除く）`);
    }
    return parts.length > 0 ? `※ ${parts.join(' / ')}を含む` : '';
  },

  /**
   * HTML形式のメール本文を組み立てる。
   * @param {string} targetYearMonth
   * @param {string} previousYearMonth
   * @param {Object} summary
   * @param {string} excelFileName
   * @param {string} fileUrl
   * @param {string} folderUrl
   * @return {string}
   * @private
   */
  buildHtmlBody_(targetYearMonth, previousYearMonth, summary, excelFileName, fileUrl, folderUrl) {
    const fileLinkHtml = this.buildSafeLinkHtml_(fileUrl, excelFileName);
    const hasFolderHttpUrl = /^https?:\/\//i.test(String(folderUrl || ''));
    const folderLinkSegment = hasFolderHttpUrl
      ? ` / レシートフォルダ: ${this.buildSafeLinkHtml_(folderUrl, 'Googleドライブで開く')}`
      : '';

    const anomalyNote = this.buildAnomalyNote_(summary);
    const anomalyNoteHtml = anomalyNote
      ? `<p style="margin:0 0 12px;color:#b91c1c;font-weight:bold;font-size:12px;">${Formatter.escapeHtml(anomalyNote)}</p>`
      : '';

    const warningNoteHtml =
      summary.warningCount > 0
        ? `<p style="margin:0 0 12px;color:#b45309;font-size:12px;">※ 重複の疑い行 ${summary.warningCount}件を含む</p>`
        : '';

    const categoryRowsHtml = summary.categories
      .map(
        (entry) =>
          `<tr><td style="padding:6px 8px;border:1px solid #d1d5db;">${Formatter.escapeHtml(entry.label)}</td>` +
          `<td style="padding:6px 8px;border:1px solid #d1d5db;text-align:right;white-space:nowrap;">${entry.count}件</td>` +
          `<td style="padding:6px 8px;border:1px solid #d1d5db;text-align:right;white-space:nowrap;">¥${this.formatYen_(entry.amount)}</td>` +
          `<td style="padding:6px 8px;border:1px solid #d1d5db;text-align:right;white-space:nowrap;">${this.formatPercent_(entry.sharePercent)}</td>` +
          `<td style="padding:6px 8px;border:1px solid #d1d5db;text-align:right;white-space:nowrap;">${this.formatMomDiff_(entry.momDiff)}</td></tr>`
      )
      .join('');

    const paymentRowsHtml = summary.paymentMethods
      .map(
        (entry) =>
          `<tr><td style="padding:6px 8px;border:1px solid #d1d5db;">${Formatter.escapeHtml(entry.label)}</td>` +
          `<td style="padding:6px 8px;border:1px solid #d1d5db;text-align:right;white-space:nowrap;">${entry.count}件</td>` +
          `<td style="padding:6px 8px;border:1px solid #d1d5db;text-align:right;white-space:nowrap;">¥${this.formatYen_(entry.amount)}</td></tr>`
      )
      .join('');

    const topStoresRowsHtml = summary.topStores
      .map(
        (entry) =>
          `<tr><td style="padding:6px 8px;border:1px solid #d1d5db;">${Formatter.escapeHtml(entry.label)}</td>` +
          `<td style="padding:6px 8px;border:1px solid #d1d5db;text-align:right;white-space:nowrap;">${entry.count}件</td>` +
          `<td style="padding:6px 8px;border:1px solid #d1d5db;text-align:right;white-space:nowrap;">¥${this.formatYen_(entry.amount)}</td></tr>`
      )
      .join('');

    return (
      '<div style="font-family:-apple-system,BlinkMacSystemFont,\'Segoe UI\',sans-serif;color:#1f2937;font-size:14px;line-height:1.5;">' +
      `<h2 style="margin:0 0 12px;font-size:16px;color:#111827;">月次レシートレポート: ${Formatter.escapeHtml(targetYearMonth)}</h2>` +
      `<p style="margin:0 0 8px;">対象月: ${Formatter.escapeHtml(targetYearMonth)} / 前月比較月: ${Formatter.escapeHtml(previousYearMonth)}</p>` +
      `<p style="margin:0 0 8px;">記帳先ファイル: ${fileLinkHtml}${folderLinkSegment}</p>` +
      `<p style="margin:0 0 16px;padding:10px 12px;background-color:#f3f4f6;border-radius:6px;">` +
      `<strong>件数:</strong> ${summary.totalCount}件 / <strong>合計金額:</strong> ¥${this.formatYen_(summary.totalAmount)} / <strong>前月比:</strong> ${this.formatMomDiff_(summary.momDiff)}` +
      `</p>` +
      anomalyNoteHtml +
      warningNoteHtml +
      '<table style="border-collapse:collapse;width:auto;font-size:13px;margin:0 0 4px;">' +
      '<thead><tr style="background-color:#f9fafb;text-align:left;">' +
      '<th style="padding:6px 8px;border:1px solid #d1d5db;">区分</th>' +
      '<th style="padding:6px 8px;border:1px solid #d1d5db;text-align:right;">件数</th>' +
      '<th style="padding:6px 8px;border:1px solid #d1d5db;text-align:right;">小計</th>' +
      '<th style="padding:6px 8px;border:1px solid #d1d5db;text-align:right;">構成比</th>' +
      '<th style="padding:6px 8px;border:1px solid #d1d5db;text-align:right;">前月比</th>' +
      '</tr></thead><tbody>' +
      categoryRowsHtml +
      '</tbody></table>' +
      '<p style="margin:0 0 12px;font-size:11px;color:#6b7280;">※ 構成比は丸めにより合計が100.0%にならない場合があります。</p>' +
      '<table style="border-collapse:collapse;width:auto;font-size:13px;margin:0 0 16px;">' +
      '<thead><tr style="background-color:#f9fafb;text-align:left;">' +
      '<th style="padding:6px 8px;border:1px solid #d1d5db;">決済手段</th>' +
      '<th style="padding:6px 8px;border:1px solid #d1d5db;text-align:right;">件数</th>' +
      '<th style="padding:6px 8px;border:1px solid #d1d5db;text-align:right;">小計</th>' +
      '</tr></thead><tbody>' +
      paymentRowsHtml +
      '</tbody></table>' +
      `<h3 style="margin:0 0 8px;font-size:14px;color:#111827;">店舗・会社名別（上位${this.TOP_STORES_LIMIT}件）</h3>` +
      '<table style="border-collapse:collapse;width:auto;font-size:13px;margin:0 0 16px;">' +
      '<thead><tr style="background-color:#f9fafb;text-align:left;">' +
      '<th style="padding:6px 8px;border:1px solid #d1d5db;">店舗・会社名</th>' +
      '<th style="padding:6px 8px;border:1px solid #d1d5db;text-align:right;">件数</th>' +
      '<th style="padding:6px 8px;border:1px solid #d1d5db;text-align:right;">小計</th>' +
      '</tr></thead><tbody>' +
      topStoresRowsHtml +
      '</tbody></table>' +
      '</div>'
    );
  },

  /**
   * プレーンテキスト形式のフォールバックメール本文を組み立てる。
   * @param {string} targetYearMonth
   * @param {string} previousYearMonth
   * @param {Object} summary
   * @param {string} excelFileName
   * @param {string} fileUrl
   * @param {string} folderUrl
   * @return {string}
   * @private
   */
  buildTextBody_(targetYearMonth, previousYearMonth, summary, excelFileName, fileUrl, folderUrl) {
    const hasFolderHttpUrl = /^https?:\/\//i.test(String(folderUrl || ''));
    const lines = [
      `月次レシートレポート: ${targetYearMonth}`,
      `対象月: ${targetYearMonth} / 前月比較月: ${previousYearMonth}`,
      `記帳先ファイル: ${excelFileName}${fileUrl ? ` (${fileUrl})` : ''}`,
      ...(hasFolderHttpUrl ? [`レシートフォルダ: ${folderUrl}`] : []),
      `件数: ${summary.totalCount}件 / 合計金額: ¥${this.formatYen_(summary.totalAmount)} / 前月比: ${this.formatMomDiff_(summary.momDiff)}`,
    ];

    const anomalyNote = this.buildAnomalyNote_(summary);
    if (anomalyNote) {
      lines.push(anomalyNote);
    }

    if (summary.warningCount > 0) {
      lines.push(`※ 重複の疑い行 ${summary.warningCount}件を含む`);
    }

    lines.push('');
    lines.push('【区分別集計】');
    summary.categories.forEach((entry) => {
      lines.push(
        `- ${entry.label}: ${entry.count}件 / ¥${this.formatYen_(entry.amount)} / 構成比: ${this.formatPercent_(entry.sharePercent)} / 前月比: ${this.formatMomDiff_(entry.momDiff)}`
      );
    });
    lines.push('※ 構成比は丸めにより合計が100.0%にならない場合があります。');
    lines.push('');

    lines.push('【決済手段別集計】');
    summary.paymentMethods.forEach((entry) => {
      lines.push(`- ${entry.label}: ${entry.count}件 / ¥${this.formatYen_(entry.amount)}`);
    });
    lines.push('');

    lines.push(`【店舗・会社名別（上位${this.TOP_STORES_LIMIT}件）】`);
    summary.topStores.forEach((entry) => {
      lines.push(`- ${entry.label}: ${entry.count}件 / ¥${this.formatYen_(entry.amount)}`);
    });

    return lines.join('\n');
  },
};
