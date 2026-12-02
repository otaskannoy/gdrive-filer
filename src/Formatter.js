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
   * 会社名・店舗名をファイル名安全な文字列にサニタイズする。不明時は '不明' を返す。
   * 日本語長音記号（ー）は保持し、区切り用の半角ハイフン（-）や禁止記号を除去する。
   * @param {string} rawName
   * @return {string}
   */
  sanitizeCompanyName(rawName) {
    let cleaned = String(rawName || '')
      .replace(/\u3000/g, ' ')
      .replace(/[\\/:*?"<>|\p{Cc}-]/gu, '')
      .replace(/\s+/g, ' ')
      .replace(/^[.\s]+|[.\s]+$/g, '');

    if (cleaned.length > 50) {
      cleaned = cleaned.slice(0, 50).replace(/^[.\s]+|[.\s]+$/g, '');
    }

    return cleaned || '不明';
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
   * @return {string}
   */
  normalizeExcelDateCell(rawValue) {
    if (rawValue instanceof Date && !Number.isNaN(rawValue.getTime())) {
      return Utilities.formatDate(rawValue, CONFIG.TIMEZONE, 'yyyy/MM/dd');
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
   * 既存ファイル名と重複しないリネーム後ファイル名を組み立て、追跡セットに登録する。
   * @param {string} dateYyyyMmDd
   * @param {string} companyName
   * @param {number} amount
   * @param {string} extension
   * @param {Set<string>} existingLowerNamesSet
   * @return {string}
   */
  buildUniqueFileName(dateYyyyMmDd, companyName, amount, extension, existingLowerNamesSet) {
    const base = `${dateYyyyMmDd}-${companyName}-${amount}`;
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
