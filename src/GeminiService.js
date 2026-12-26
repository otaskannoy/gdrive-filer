/**
 * Gemini API (VLM) による書類・レシート解析クライアント
 */

const GeminiService = {
  DOCUMENT_RESPONSE_SCHEMA: {
    type: 'OBJECT',
    properties: {
      date: {
        type: 'STRING',
        description:
          '書類の発行日・取引日・作成日を西暦8桁 YYYYMMDD 形式で返す。和暦は西暦に変換し、不明時は 00000000 を返す。',
      },
      companyName: {
        type: 'STRING',
        description: '発行元の会社名・団体名・店舗名。不明時は 不明 を返す。',
      },
      amount: {
        type: 'INTEGER',
        description:
          '税込合計金額の整数（円）。請求額・支払総額を対象とし、金額記載のない書類は 0 を返す。',
      },
      title: {
        type: 'STRING',
        description:
          '書類のタイトル・件名・種別を簡潔な日本語で返す（例: 請求書、電気料金明細書、契約書、住民税通知書など）。不明時は 不明 を返す。',
      },
    },
    required: ['date', 'companyName', 'amount', 'title'],
  },

  RECEIPT_RESPONSE_SCHEMA: {
    type: 'OBJECT',
    properties: {
      date: {
        type: 'STRING',
        description:
          '購入日・取引日を西暦8桁 YYYYMMDD 形式で返す。和暦は西暦に変換し、不明時は 00000000 を返す。',
      },
      category: {
        type: 'STRING',
        enum: ['家計', '事業用'],
        description: '購入品目と店舗名から「家計」または「事業用」を判定する。',
      },
      companyName: {
        type: 'STRING',
        description: '店舗名・会社名。不明時は 不明 を返す。',
      },
      totalAmount: {
        type: 'INTEGER',
        description:
          'ポイント利用分を差し引く前の税込合計金額の整数（円）。合計欄が写っていない場合は明細から計算せず 0 を返す。',
      },
      pointsUsed: {
        type: 'INTEGER',
        description:
          '今回の支払いに利用したポイント額（円相当）の正の整数。付与・獲得ポイントや保有残高は含めない。利用がなければ 0 を返す。',
      },
      paidAmount: {
        type: 'INTEGER',
        nullable: true,
        description:
          'ポイント差し引き後の支払額としてレシートに明記された金額の整数（円）。0円と明記されていれば 0、明記がなければ計算せず null を返す。',
      },
      paymentMethod: {
        type: 'STRING',
        description:
          '決済手段（Visa/Mastercard/JCB/AMEX等のクレジットカードブランド、PayPay/d払い/楽天ペイ等のバーコード決済名、Suica等の交通系IC、QUICPay/iD、現金など。不明時は 不明）。',
      },
      mainItems: {
        type: 'STRING',
        description:
          '主な購入品目の簡潔な要約（例: 食料品・日用品、事務用品・文具など）。ポイントの利用・付与・残高は含めない。',
      },
      itemAmounts: {
        type: 'ARRAY',
        items: { type: 'INTEGER' },
        description:
          '明細行ごとに印字された金額（円）を上から順に並べた配列。値引き・割引行は負の整数。小計・消費税・合計・ポイント・お預り・お釣りは含めない。明細がなければ空配列を返す。',
      },
      hasTotalSection: {
        type: 'BOOLEAN',
        description:
          '合計・ご請求額・領収金額・お支払い額・お預り・お釣りのいずれかの欄が画像内に写っていれば true、1つも見当たらなければ false。小計だけの場合は false。',
      },
      bottomVisible: {
        type: 'BOOLEAN',
        description:
          'レシートの記載が末尾まで写っていれば true。明細や会計欄の途中で画像が終わっている、または下端で文字が切れている場合は false。',
      },
    },
    required: [
      'date',
      'category',
      'companyName',
      'totalAmount',
      'pointsUsed',
      'paidAmount',
      'paymentMethod',
      'mainItems',
      'itemAmounts',
      'hasTotalSection',
      'bottomVisible',
    ],
  },

  DOCUMENT_PROMPT: [
    '添付されたPDFまたは画像の書類内容を視覚的に解析し、以下のJSONスキーマに従って情報を抽出してください。',
    'ファイル名などの外部情報に頼らず、必ず画像・文書内の記載内容から判断してください。',
    '',
    '【抽出ルール】',
    '1. date: 発行日・取引日・作成日を西暦8桁の YYYYMMDD 形式で出力してください。',
    '   - 和暦（例: 令和7年3月15日、R7.3.15、平成30年など）は西暦に変換してください（令和N年 = 2018 + N年、平成N年 = 1988 + N年）。',
    '   - 日付が読み取れない場合は "00000000" としてください。',
    '2. companyName: 発行元の会社名・自治体名・病院名・店舗名などを簡潔に出力してください。',
    '   - 読み取れない場合は "不明" としてください。',
    '3. amount: 税込の合計金額・請求金額を整数（円）で出力してください。',
    '   - 小計や単価ではなく最終的な合計金額・請求金額を優先してください。',
    '   - 案内状・通知書・契約書など金額の記載がない書類は 0 としてください。',
    '4. title: 書類のタイトル・件名・種別を簡潔に出力してください（例: "請求書", "電気料金のご案内", "契約書", "源泉徴収票", "健康診断結果" など）。',
    '   - 会社名や日付・金額と重複する情報は極力省き、内容が一目で分かる短い名称（目安15〜20文字以内）にしてください。',
    '   - 読み取れない場合は "不明" としてください。',
  ].join('\n'),

  RECEIPT_PROMPT: [
    '添付されたPDFまたは画像のレシート・領収書を視覚的に解析し、以下のJSONスキーマに従って情報を抽出してください。',
    'ファイル名などの外部情報に頼らず、必ずレシート内の印字・ロゴ・明細内容から判断してください。',
    '',
    '【抽出ルール】',
    '1. date: 購入日・利用日を西暦8桁の YYYYMMDD 形式で出力してください。',
    '   - 和暦（令和N年 = 2018 + N年、平成N年 = 1988 + N年）は西暦に変換してください。',
    '   - 日付が読み取れない場合は "00000000" としてください。',
    '2. category: 品目と店舗名から「家計」または「事業用」のいずれかを判定してください。',
    '   - 家計: スーパー・コンビニの食料品、日用品、家族の医療費、個人的な外食・娯楽・衣類など。',
    '   - 事業用: 事務用品、PC周辺機器、ソフトウェア・通信費、業務書籍、仕事上の交通費・打合せ飲食・宅配便など。',
    '3. companyName: 店舗名・会社名を簡潔に出力してください（支店名や不要な装飾は適宜省略可）。不明時は "不明"。',
    '4. totalAmount: ポイント利用分を差し引く前の税込合計金額を整数（円）で出力してください。小計・お預り・お釣りと混同しないでください。不明時は 0。',
    '   - 合計欄が写っていない、または読み取れない場合は、明細から計算・推測せず 0 としてください。',
    '5. pointsUsed: 今回の支払いに利用（充当）したポイント額を正の整数（円）で出力してください（例: "ポイント利用 -3,000" は 3000）。',
    '   - 今回付与・獲得したポイント、保有ポイント残高、クーポンや値引きの金額は含めないでください。利用がない場合は 0。',
    '6. paidAmount: ポイント利用がある場合に、差し引き後の支払額（「お支払い金額」「ご請求額」、クレジット・現金等での決済額など）としてレシートに印字された金額を整数（円）で出力してください。',
    '   - お預り金額やポイント差し引き前の合計を入れないでください。0円と印字されている場合は 0。',
    '   - 印字がない場合は自分で計算せず null。ポイント利用がない場合も null。',
    '7. paymentMethod: レシート記載の決済手段を具体的に出力してください。',
    '   - クレジットカードの場合は可能な限りブランド名（Visa, Mastercard, JCB, AMEX 等）を含めてください。',
    '   - PayPay, d払い, 楽天ペイ, au PAY 等のコード決済、Suica/PASMO 等の交通系IC、QUICPay, iD, 現金 などを判別してください。',
    '   - 記載がなく判断できない場合は "不明" としてください。',
    '8. mainItems: 購入品目を日本語で簡潔に要約してください（例: "食料品・飲料", "コピー用紙・ペン"）。不明時は "不明"。',
    '   - ポイントの利用・付与・残高は品目ではないため含めないでください。',
    '9. itemAmounts: 明細行ごとに印字された金額（円）を上から順に整数の配列で出力してください。合計は計算しないでください。',
    '   - 数量が複数の行は単価ではなくその行の金額を使い、値引き・割引・クーポンの行は負の整数にしてください（例: "値引 100" は -100）。',
    '   - 小計・消費税・合計・ポイント・お預り・お釣りは含めないでください。明細がない領収書は空配列 []。',
    '10. hasTotalSection: 合計・ご請求額・領収金額・お支払い額・お預り・お釣りのいずれかの欄が実際に写っていれば true、1つも見当たらなければ false としてください。',
    '   - 小計だけが写っている場合は false。写っていない欄を推測で補わないでください。',
    '11. bottomVisible: レシートの記載が末尾まで写っていれば true、途中で切れていれば false としてください。',
    '   - 明細や会計欄の途中で画像が終わっている、または下端で文字が欠けている場合は false。',
    '   - 下の余白が狭いだけの場合や、会計欄より後の広告・案内文だけが切れている場合は true。',
    '   - 複数ページの場合は全ページを通して判断してください。',
  ].join('\n'),

  /**
   * 書類（PDF/JPEG）を解析する。
   * @param {GoogleAppsScript.Base.Blob} blob
   * @param {string} apiKey
   * @param {string} model
   * @return {{date: string, companyName: string, amount: number, title: string}}
   */
  analyzeDocument(blob, apiKey, model) {
    return this.callGenerateContent_(
      blob,
      this.DOCUMENT_PROMPT,
      this.DOCUMENT_RESPONSE_SCHEMA,
      apiKey,
      model
    );
  },

  /**
   * レシート（PDF/JPEG）を解析する。
   * amount はポイント差し引き後の実際の支払額（Formatter.resolveReceiptPayment で決定）。
   * @param {GoogleAppsScript.Base.Blob} blob
   * @param {string} apiKey
   * @param {string} model
   * @return {{
   *   date: string,
   *   category: string,
   *   companyName: string,
   *   amount: number,
   *   pointsUsed: number,
   *   pointsDeducted: boolean,
   *   paymentWarning: string,
   *   paymentMethod: string,
   *   mainItems: string,
   *   anomalyReasons: string[]
   * }}
   */
  analyzeReceipt(blob, apiKey, model) {
    const raw = this.callGenerateContent_(
      blob,
      this.RECEIPT_PROMPT,
      this.RECEIPT_RESPONSE_SCHEMA,
      apiKey,
      model
    );
    const payment = Formatter.resolveReceiptPayment(raw);
    return Object.assign({}, raw, payment, {
      anomalyReasons: Formatter.detectScanAnomalies(raw, payment),
    });
  },

  /**
   * Gemini API の generateContent エンドポイントを呼び出し、構造化JSONを返す。
   * 429 / 500 / 503 および通信例外発生時は指数バックオフで最大2回リトライする。
   * @param {GoogleAppsScript.Base.Blob} blob
   * @param {string} prompt
   * @param {Object} responseSchema
   * @param {string} apiKey
   * @param {string} model
   * @return {Object}
   * @private
   */
  callGenerateContent_(blob, prompt, responseSchema, apiKey, model) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

    const payload = {
      contents: [
        {
          role: 'user',
          parts: [
            { text: prompt },
            {
              inlineData: {
                mimeType: blob.getContentType(),
                data: Utilities.base64Encode(blob.getBytes()),
              },
            },
          ],
        },
      ],
      generationConfig: {
        temperature: 0.1,
        responseMimeType: 'application/json',
        responseSchema,
      },
    };

    const options = {
      method: 'post',
      contentType: 'application/json',
      headers: {
        'x-goog-api-key': apiKey,
      },
      payload: JSON.stringify(payload),
      muteHttpExceptions: true,
    };

    const retryDelaysMs = [5000, 10000];
    let responseText = '';

    for (let attempt = 0; attempt <= retryDelaysMs.length; attempt += 1) {
      let response;
      try {
        response = UrlFetchApp.fetch(endpoint, options);
      } catch (fetchError) {
        const errMsg = fetchError && fetchError.message ? fetchError.message : String(fetchError);
        if (attempt < retryDelaysMs.length) {
          const waitMs = retryDelaysMs[attempt];
          console.warn(
            `[Gemini] 通信例外 (${errMsg}) のため ${waitMs}ms 待機してリトライします (attempt ${attempt + 1}/${retryDelaysMs.length})`
          );
          Utilities.sleep(waitMs);
          continue;
        }
        throw new Error(`Gemini API 通信エラー: ${errMsg}`, { cause: fetchError });
      }

      const statusCode = response.getResponseCode();
      responseText = response.getContentText();

      if (statusCode === 200) {
        break;
      }

      const isRetryable = statusCode === 429 || statusCode === 500 || statusCode === 503;
      if (isRetryable && attempt < retryDelaysMs.length) {
        const waitMs = retryDelaysMs[attempt];
        console.warn(
          `[Gemini] HTTP ${statusCode} のため ${waitMs}ms 待機してリトライします (attempt ${attempt + 1}/${retryDelaysMs.length})`
        );
        Utilities.sleep(waitMs);
        continue;
      }

      throw new Error(`Gemini API エラー (HTTP ${statusCode}): ${responseText.slice(0, 500)}`);
    }

    const parsedBody = JSON.parse(responseText);
    if (parsedBody.promptFeedback && parsedBody.promptFeedback.blockReason) {
      throw new Error(
        `Gemini API により入力がブロックされました: ${parsedBody.promptFeedback.blockReason}`
      );
    }

    const candidate = parsedBody.candidates && parsedBody.candidates[0];
    const parts = candidate && candidate.content && candidate.content.parts;
    const jsonText = parts && parts[0] && parts[0].text;

    if (!jsonText) {
      const finishReason = candidate ? candidate.finishReason : 'UNKNOWN';
      throw new Error(
        `Gemini API から有効なJSON出力を取得できませんでした (finishReason: ${finishReason})`
      );
    }

    return JSON.parse(jsonText);
  },
};
