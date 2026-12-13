/**
 * 会社名・店舗名の正規化および名寄せ辞書管理モジュール
 */

const CompanyNormalizer = {
  // 法人格表記（「農業協同組合」「生活協同組合」を「協同組合」より先に一致させるため長順）
  LEGAL_FORM_REGEX:
    /(?:特定非営利活動法人|農業協同組合|生活協同組合|一般社団法人|公益社団法人|一般財団法人|公益財団法人|独立行政法人|社会福祉法人|株式会社|有限会社|合同会社|合資会社|合名会社|NPO法人|医療法人|学校法人|宗教法人|協同組合)/gi,

  // 括弧付き略称（リテラル括弧で囲まれた略称のみ削除）
  LEGAL_ABBR_REGEX: /\((?:特非|公財|一財|一社|株|有|同|合|資|名|社|財|医|学|宗|福)\)/g,

  // 保持対象以外の記号・空白（ASCII英数字、ひらがな、中黒除くカタカナ・長音記号、漢字・踊り字を保持）
  KEEP_CHARS_REGEX:
    /[^A-Za-z0-9\u3041-\u3096\u30A1-\u30FA\u30FC-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF\u3005]/g,

  /**
   * ルールベースで会社名を正規化する。
   * @param {*} rawName
   * @return {string}
   */
  normalizeByRules(rawName) {
    if (rawName === null || rawName === undefined) {
      return '不明';
    }

    // ① NFKC正規化 → ② 法人格表記・括弧付き略称の削除 → ③ 記号・空白の削除
    const normalized = String(rawName)
      .normalize('NFKC')
      .replace(this.LEGAL_FORM_REGEX, '')
      .replace(this.LEGAL_ABBR_REGEX, '')
      .replace(this.KEEP_CHARS_REGEX, '');

    return normalized || '不明';
  },

  /**
   * 正規化名を辞書キーに変換する。
   * @param {string} ruleNormalizedName
   * @return {string}
   */
  toDictionaryKey_(ruleNormalizedName) {
    return String(ruleNormalizedName || '')
      .trim()
      .toLowerCase();
  },

  /**
   * 名寄せ辞書の2次元配列からMapを構築する。
   * @param {Array<Array<*>>} rows
   * @return {Map<string, string>}
   */
  buildDictionaryMap(rows) {
    const map = new Map();

    if (!Array.isArray(rows)) {
      return map;
    }

    for (const row of rows) {
      if (!Array.isArray(row)) {
        continue;
      }

      const rawName = String(row[0] ?? '').trim();
      const canonical = Formatter.sanitizeCellText(row[1], '');

      if (!rawName || !canonical) {
        continue;
      }

      const ruleNormalized = this.normalizeByRules(rawName);
      if (ruleNormalized === '不明') {
        continue;
      }

      const key = this.toDictionaryKey_(ruleNormalized);

      if (map.has(key)) {
        console.warn(`[Normalizer] 重複キーを検出しました: "${key}" (${rawName} → ${canonical})`);
        continue;
      }

      map.set(key, canonical);
    }

    return map;
  },

  /**
   * メタ情報付きで会社名を正規化する。
   * @param {*} rawName
   * @param {Map<string, string>|null|undefined} dictionaryMap
   * @return {{name: string, ruleNormalized: string, registered: boolean}}
   */
  normalizeWithMeta(rawName, dictionaryMap) {
    const ruleNormalized = this.normalizeByRules(rawName);

    if (ruleNormalized === '不明') {
      return { name: '不明', ruleNormalized: '不明', registered: false };
    }

    // 辞書が有効な場合のみ1パス照合
    if (
      dictionaryMap &&
      typeof dictionaryMap.get === 'function' &&
      typeof dictionaryMap.has === 'function'
    ) {
      const key = this.toDictionaryKey_(ruleNormalized);

      if (dictionaryMap.has(key)) {
        return { name: dictionaryMap.get(key), ruleNormalized, registered: true };
      }
    }

    return { name: ruleNormalized, ruleNormalized, registered: false };
  },

  /**
   * 会社名を正規化する（名前のみ返す）。
   * @param {*} rawName
   * @param {Map<string, string>|null|undefined} dictionaryMap
   * @return {string}
   */
  normalize(rawName, dictionaryMap) {
    return this.normalizeWithMeta(rawName, dictionaryMap).name;
  },

  /**
   * 名寄せ辞書ファイルを読み込む。
   * @param {string} folderId
   * @return {{exists: boolean, fileName: string, sheetName: string, map: Map<string, string>}}
   */
  loadCompanyDictionary(folderId) {
    const fileName = ConfigService.getCompanyDictFileName();

    if (!folderId || typeof folderId !== 'string' || !folderId.trim()) {
      return { exists: false, fileName, sheetName: '', map: new Map() };
    }

    try {
      const result = ExcelService.readSheetRows(
        folderId,
        fileName,
        CONFIG.COMPANY_DICT_SHEET_NAME,
        { fallbackToFirstSheet: true }
      );

      if (!result || !result.exists) {
        console.log(
          '[Normalizer] 名寄せ辞書ファイル (' +
            fileName +
            ') が見つからないため、ルール正規化のみで動作します。'
        );
        return { exists: false, fileName, sheetName: '', map: new Map() };
      }

      const map = this.buildDictionaryMap(result.rows);
      console.log(
        `[Normalizer] 名寄せ辞書を読み込みました: ${fileName} (シート: ${result.sheetName || ''}, 登録件数: ${map.size})`
      );

      return { exists: true, fileName, sheetName: result.sheetName || '', map };
    } catch (err) {
      console.warn(`[Normalizer] 名寄せ辞書の読み込みに失敗しました: ${err.message}`);
      return { exists: false, fileName, sheetName: '', map: new Map() };
    }
  },
};
