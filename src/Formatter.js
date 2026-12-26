/**
 * ファイル名・日付・金額・Excelセル値の正規化および重複回避ユーティリティ
 */

const Formatter = {
  /**
   * すでにリネーム済み形式に一致するかを判定する。
   * @param {string} fileName
   * @return {boolean}
   */
  isAlreadyRenamed(fileName) {
    return CONFIG.RENAMED_FILE_PATTERN.test(fileName);
  },

  /**
   * 元の拡張子を維持して抽出する。抽出できない場合はMIMEタイプから補完する。
   * @param {string} fileName
   * @param {string} mimeType
   * @return {string}
   */
  extractExtension(fileName, mimeType) {
    const match = String(fileName || '').match(/\.(pdf|jpe?g)$/i);
    if (match) {
      return `.${match[1]}`;
    }
    if (mimeType === 'application/pdf') {
      return '.pdf';
    }
    return '.jpg';
  },

  /**
   * 全角数字を半角数字に変換する。
   * @param {string} text
   * @return {string}
   */
  toHalfWidthDigits(text) {
    return String(text || '').replace(/[０-９]/g, (ch) =>
      String.fromCharCode(ch.charCodeAt(0) - 0xfee0)
    );
  },

  /**
   * 日付文字列を西暦8桁 (YYYYMMDD) に正規化する。不正または不明時は '00000000' を返す。
   * @param {string} rawDate
   * @return {string}
   */
  normalizeDateYyyyMmDd(rawDate) {
    const normalized = this.toHalfWidthDigits(rawDate).trim();
    if (!normalized || normalized === '00000000') {
      return '00000000';
    }

    let year;
    let month;
    let day;

    const compactMatch = normalized.match(/^(\d{4})(\d{2})(\d{2})$/);
    if (compactMatch) {
      year = Number(compactMatch[1]);
      month = Number(compactMatch[2]);
      day = Number(compactMatch[3]);
    } else {
      const separatedMatch = normalized.match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})/);
      if (!separatedMatch) {
        return '00000000';
      }
      year = Number(separatedMatch[1]);
      month = Number(separatedMatch[2]);
      day = Number(separatedMatch[3]);
    }

    if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
      return '00000000';
    }

    const dt = new Date(year, month - 1, day);
    if (dt.getFullYear() !== year || dt.getMonth() !== month - 1 || dt.getDate() !== day) {
      return '00000000';
    }

    const yyyy = String(year).padStart(4, '0');
    const mm = String(month).padStart(2, '0');
    const dd = String(day).padStart(2, '0');
    return `${yyyy}${mm}${dd}`;
  },

  /**
   * YYYYMMDD を Excel表示用の YYYY/MM/DD に変換する。不明時は '不明' を返す。
   * @param {string} yyyymmdd
   * @return {string}
   */
  formatDateSlash(yyyymmdd) {
    if (!/^\d{8}$/.test(yyyymmdd) || yyyymmdd === '00000000') {
      return '不明';
    }
    return `${yyyymmdd.slice(0, 4)}/${yyyymmdd.slice(4, 6)}/${yyyymmdd.slice(6, 8)}`;
  },

  /**
   * ファイル名の一部（会社名・書類タイトル等）をファイル名安全な文字列にサニタイズする。不明時は '不明' を返す。
   * 日本語長音記号（ー）は保持し、区切り用の半角ハイフン（-）や禁止記号を除去する。
   * @param {string} rawText
   * @param {number} maxLength
   * @return {string}
   */
  sanitizeFileNameSegment(rawText, maxLength) {
    let cleaned = String(rawText || '')
      .replace(/\u3000/g, ' ')
      .replace(/[\\/:*?"<>|\p{Cc}-]/gu, '')
      .replace(/\s+/g, ' ')
      .replace(/^[.\s]+|[.\s]+$/g, '');

    if (cleaned.length > maxLength) {
      cleaned = cleaned.slice(0, maxLength).replace(/^[.\s]+|[.\s]+$/g, '');
    }

    return cleaned || '不明';
  },

  /**
   * 会社名・店舗名をファイル名安全な文字列にサニタイズする（最大50文字）。不明時は '不明' を返す。
   * @param {string} rawName
   * @return {string}
   */
  sanitizeCompanyName(rawName) {
    return this.sanitizeFileNameSegment(rawName, 50);
  },

  /**
   * 書類タイトルをファイル名安全な文字列にサニタイズする（最大30文字）。不明時は '不明' を返す。
   * @param {string} rawTitle
   * @return {string}
   */
  sanitizeDocumentTitle(rawTitle) {
    return this.sanitizeFileNameSegment(rawTitle, 30);
  },

  /**
   * 金額を非負の整数に正規化する。解析不能や負数の場合は 0 を返す。
   * @param {number|string} rawAmount
   * @return {number}
   */
  normalizeAmount(rawAmount) {
    if (typeof rawAmount === 'number') {
      if (!Number.isFinite(rawAmount) || rawAmount < 0) {
        return 0;
      }
      return Math.round(rawAmount);
    }

    const cleaned = this.toHalfWidthDigits(rawAmount)
      .replace(/[,¥￥円\s]/g, '')
      .trim();
    if (!cleaned || !/^-?\d+(?:\.\d+)?$/.test(cleaned)) {
      return 0;
    }

    const parsed = Math.round(Number(cleaned));
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
  },

  /**
   * レシートの税込合計・ポイント利用額・明記された支払額から、実際の支払額を決定する。
   * 金額の関係が読み取れない場合は推測で差し引かず税込合計を採用し、pointsDeducted を false とする。
   * @param {{totalAmount: number, pointsUsed: number, paidAmount: ?number}} raw
   * @return {{amount: number, pointsUsed: number, pointsDeducted: boolean, paymentWarning: string}}
   */
  resolveReceiptPayment(raw) {
    const total = this.normalizeAmount(raw.totalAmount);
    // 「-3,000」「3,000ポイント」のような印字どおりの表記で返された場合も利用額として扱う
    const points = this.normalizeAmount(
      String(raw.pointsUsed || 0)
        .replace(/^\s*[-−▲△]/, '')
        .replace(/(?:ポイント|pt|p)\s*$/i, '')
    );

    if (points === 0) {
      return { amount: total, pointsUsed: 0, pointsDeducted: false, paymentWarning: '' };
    }

    // normalizeAmount は読み取れない値も 0 にするため、「0円と明記」と「記載なし」を先に区別する
    const paidText = this.toHalfWidthDigits(String(raw.paidAmount ?? '')).replace(
      /[,¥￥円\s]/g,
      ''
    );
    const hasPaid = /^\d+(?:\.\d+)?$/.test(paidText);
    const paid = hasPaid ? this.normalizeAmount(paidText) : 0;
    const detail = `税込合計: ${total}円, ポイント利用: ${points}円, 支払額: ${hasPaid ? `${paid}円` : '記載なし'}`;

    // 税込合計が読み取れない、または支払額が合計より小さい場合は、明記された支払額を優先する
    if (hasPaid && (total === 0 || paid < total)) {
      const isConsistent = total === paid + points;
      return {
        amount: paid,
        pointsUsed: points,
        pointsDeducted: true,
        paymentWarning: isConsistent
          ? ''
          : `金額の内訳が一致しないため、明記された支払額を採用しました（${detail}）`,
      };
    }

    if (!hasPaid && points <= total) {
      return {
        amount: total - points,
        pointsUsed: points,
        pointsDeducted: true,
        paymentWarning: '',
      };
    }

    return {
      amount: total,
      pointsUsed: points,
      pointsDeducted: false,
      paymentWarning: `ポイント利用額と合計の関係を判断できないため、差し引かず税込合計を採用しました（${detail}）`,
    };
  },

  /**
   * 明細金額を符号付き整数に変換する。値引きの「-100」「▲100」「100-」は負数として扱う。
   * @param {number|string} rawAmount
   * @return {number}
   */
  parseSignedAmount(rawAmount) {
    const text = this.toHalfWidthDigits(String(rawAmount ?? '')).trim();
    const magnitude = this.normalizeAmount(text.replace(/[-−▲△]/g, ''));
    if (magnitude === 0) {
      return 0; // -0 を返さない
    }
    return /^[¥￥]?\s*[-−▲△]|[-−]$/.test(text) ? -magnitude : magnitude;
  },

  /**
   * レシートのスキャン異常（要確認）の理由を判定する。該当なしは空配列。
   * 完全性の項目が応答にない場合（undefined / null）は、その条件を判定しない。
   * @param {Object} raw Gemini の応答
   * @param {{amount: number, pointsUsed: number, pointsDeducted: boolean}} payment resolveReceiptPayment の結果
   * @return {string[]}
   */
  detectScanAnomalies(raw, payment) {
    const labels = CONFIG.ANOMALY_REASONS;
    const total = this.normalizeAmount(raw.totalAmount);
    const reasons = [];

    const isFullPointPayment =
      total > 0 && payment.pointsUsed > 0 && payment.pointsDeducted === true;
    if (payment.amount === 0 && !isFullPointPayment) {
      reasons.push(labels.ZERO_AMOUNT);
    }

    if (raw.hasTotalSection === false) {
      reasons.push(labels.NO_TOTAL_SECTION);
    }

    const itemAmounts = Array.isArray(raw.itemAmounts) ? raw.itemAmounts : [];
    const itemsSum = itemAmounts.reduce((sum, value) => sum + this.parseSignedAmount(value), 0);
    if (total > 0 && itemsSum > 0) {
      const margin = CONFIG.ITEMS_TOTAL_MARGIN_YEN;
      const lower = itemsSum * CONFIG.ITEMS_TOTAL_LOWER_RATIO - margin;
      const upper = itemsSum * CONFIG.ITEMS_TOTAL_UPPER_RATIO + margin;
      if (total < lower || total > upper) {
        reasons.push(labels.ITEMS_MISMATCH);
      }
    }

    if (raw.bottomVisible === false) {
      reasons.push(labels.BOTTOM_CUT);
    }

    return reasons;
  },

  /**
   * 警告列の文字列を組み立てる（例: '⚠️', '要確認:金額0円', '⚠️ 要確認:金額0円・下端切れ疑い'）。
   * @param {boolean} isDuplicate
   * @param {string[]} anomalyReasons
   * @return {string}
   */
  buildWarningCell(isDuplicate, anomalyReasons) {
    const parts = [];
    if (isDuplicate) {
      parts.push(CONFIG.DUPLICATE_WARNING_MARK);
    }
    if (anomalyReasons.length > 0) {
      parts.push(
        CONFIG.ANOMALY_WARNING_PREFIX + anomalyReasons.join(CONFIG.ANOMALY_REASON_SEPARATOR)
      );
    }
    return parts.join(' ');
  },

  /**
   * 警告列の文字列を重複警告とスキャン異常理由に分解する。
   * '要確認:' より前に文字があれば重複警告とみなす（従来の「空でなければ重複」と互換）。
   * @param {string} rawWarning
   * @return {{isDuplicate: boolean, anomalyReasons: string[]}}
   */
  parseWarningCell(rawWarning) {
    const text = this.sanitizeCellText(rawWarning, '');
    const match = text.match(/^(.*?)要確認[:：](.*)$/);
    if (!match) {
      return { isDuplicate: text !== '', anomalyReasons: [] };
    }
    const reasons = match[2]
      .split(CONFIG.ANOMALY_REASON_SEPARATOR)
      .map((reason) => reason.trim())
      .filter(Boolean);
    return {
      isDuplicate: match[1].trim() !== '',
      anomalyReasons: reasons.length > 0 ? reasons : ['理由未記載'],
    };
  },

  /**
   * 再スキャン差し替えファイル名（'再_' + 差し替え対象の現ファイル名）から対象名を取り出す。
   * 差し替え指定でなければ空文字を返す。
   * @param {string} fileName
   * @return {string}
   */
  parseRescanTarget(fileName) {
    const match = String(fileName || '')
      .normalize('NFC')
      .match(/^再[_＿](.+)$/);
    return match ? match[1].trim() : '';
  },

  /**
   * 主な品目のセル文字列を整形し、ポイント利用がある場合は利用額を末尾に付記する。
   * 金額から差し引いていない場合は、差し引き済みと誤解されないよう「未差引」と明示する。
   * @param {string} rawItems
   * @param {number=} pointsUsed
   * @param {boolean=} pointsDeducted
   * @return {string}
   */
  formatMainItems(rawItems, pointsUsed, pointsDeducted) {
    const items = this.sanitizeCellText(rawItems, '不明');
    if (!(pointsUsed > 0)) {
      return items;
    }
    return `${items}（ポイント${pointsUsed}円利用${pointsDeducted ? '' : '・未差引'}）`;
  },

  /**
   * 区分を '家計' または '事業用' に正規化する。
   * @param {string} rawCategory
   * @return {string}
   */
  normalizeCategory(rawCategory) {
    const text = String(rawCategory || '').trim();
    return text.includes('事業用') ? '事業用' : '家計';
  },

  /**
   * Excelセル向けの単一行テキストに整形する。
   * @param {string} rawText
   * @param {string=} fallback
   * @return {string}
   */
  sanitizeCellText(rawText, fallback) {
    const cleaned = String(rawText || '')
      .replace(/[\r\n\t]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    return cleaned || (fallback !== undefined ? fallback : '');
  },

  /**
   * Excel/Sheets セルから読み取った日付値（Date型または文字列）を YYYY/MM/DD（不明時は '不明'）に正規化する。
   * @param {Date|string|number} rawValue
   * @param {string=} timeZone
   * @return {string}
   */
  normalizeExcelDateCell(rawValue, timeZone) {
    if (rawValue instanceof Date && !Number.isNaN(rawValue.getTime())) {
      return Utilities.formatDate(rawValue, timeZone || CONFIG.TIMEZONE, 'yyyy/MM/dd');
    }
    return this.formatDateSlash(this.normalizeDateYyyyMmDd(rawValue));
  },

  /**
   * レシートの重複判定用照合キー（日付・サニタイズ済み店舗名・税込金額）を生成する。
   * 3項目すべて不明/0の行は誤検知防止のため空文字を返し、照合対象外とする。
   * @param {Date|string|number} rawDate
   * @param {string} rawCompanyName
   * @param {number|string} rawAmount
   * @return {string}
   */
  buildReceiptDuplicateKey(rawDate, rawCompanyName, rawAmount) {
    const normalizedDate = this.normalizeExcelDateCell(rawDate);
    const normalizedCompany = this.sanitizeCompanyName(rawCompanyName);
    const normalizedAmount = this.normalizeAmount(rawAmount);

    if (normalizedDate === '不明' && normalizedCompany === '不明' && normalizedAmount === 0) {
      return '';
    }

    return `${normalizedDate}\t${normalizedCompany}\t${normalizedAmount}`;
  },

  /**
   * Excel/Sheets セルから読み取った記録日時（Date型または文字列）を
   * ゼロ埋め 'yyyy/MM/dd HH:mm:ss' 形式に正規化する。不正または空の場合は空文字を返す。
   * 既存の 'yyyy/MM/dd HH:mm' 形式（秒なし）は ':00' 補完で後方互換対応する。
   * @param {Date|string|number} rawValue
   * @param {string=} timeZone
   * @return {string}
   */
  normalizeExcelDateTimeCell(rawValue, timeZone) {
    if (rawValue instanceof Date && !Number.isNaN(rawValue.getTime())) {
      return Utilities.formatDate(rawValue, timeZone || CONFIG.TIMEZONE, 'yyyy/MM/dd HH:mm:ss');
    }

    const normalized = this.toHalfWidthDigits(rawValue).trim();
    if (!normalized) {
      return '';
    }

    const match = normalized.match(
      /^(\d{4})[/-](\d{1,2})[/-](\d{1,2})[ T](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?$/
    );
    if (!match) {
      return '';
    }

    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const hour = Number(match[4]);
    const minute = Number(match[5]);
    const second = match[6] !== undefined ? Number(match[6]) : 0;

    if (
      year < 1900 ||
      year > 2100 ||
      month < 1 ||
      month > 12 ||
      day < 1 ||
      day > 31 ||
      hour < 0 ||
      hour > 23 ||
      minute < 0 ||
      minute > 59 ||
      second < 0 ||
      second > 59
    ) {
      return '';
    }

    const dt = new Date(year, month - 1, day);
    if (dt.getFullYear() !== year || dt.getMonth() !== month - 1 || dt.getDate() !== day) {
      return '';
    }

    const yyyy = String(year).padStart(4, '0');
    const mm = String(month).padStart(2, '0');
    const dd = String(day).padStart(2, '0');
    const hh = String(hour).padStart(2, '0');
    const mi = String(minute).padStart(2, '0');
    const ss = String(second).padStart(2, '0');
    return `${yyyy}/${mm}/${dd} ${hh}:${mi}:${ss}`;
  },

  /**
   * HTML埋め込み向けに特殊文字をエスケープする。
   * @param {string|number} rawText
   * @return {string}
   */
  escapeHtml(rawText) {
    const str = rawText === null || rawText === undefined ? '' : String(rawText);
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  },

  /**
   * 既存ファイル名と重複しないリネーム後ファイル名を組み立て、追跡セットに登録する。
   * レシート（title 未指定）および書類（title 指定）ともに金額末尾に「円」を付ける
   * （例: 20261205-店-540円.pdf / 20261205-会社-1200円-契約書.pdf）。
   * @param {string} dateYyyyMmDd
   * @param {string} companyName
   * @param {number} amount
   * @param {string} extension
   * @param {Set<string>} existingLowerNamesSet
   * @param {string=} title
   * @return {string}
   */
  buildUniqueFileName(dateYyyyMmDd, companyName, amount, extension, existingLowerNamesSet, title) {
    const base = title
      ? `${dateYyyyMmDd}-${companyName}-${amount}円-${title}`
      : `${dateYyyyMmDd}-${companyName}-${amount}円`;
    let candidate = `${base}${extension}`;
    let counter = 1;

    while (existingLowerNamesSet.has(candidate.toLowerCase())) {
      candidate = `${base}_${counter}${extension}`;
      counter += 1;
    }

    existingLowerNamesSet.add(candidate.toLowerCase());
    return candidate;
  },
};
