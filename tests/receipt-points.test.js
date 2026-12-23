'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT_DIR = path.resolve(__dirname, '..');

/**
 * Gemini の応答 JSON だけを差し替え、実際の解析→金額決定→記帳→リネーム経路を実行する。
 */
function runReceiptBatchWith(geminiJson) {
  const warnings = [];
  const requests = [];
  const appendedRows = [];
  const renamedNames = [];
  const properties = {};

  const context = vm.createContext({
    console: {
      log: () => {},
      warn: (msg) => warnings.push(msg),
      error: (msg) => warnings.push(msg),
    },
    Utilities: {
      sleep: () => {},
      base64Encode: () => '',
      formatDate: () => '2026/12/23 21:00:00',
    },
    UrlFetchApp: {
      fetch: (_url, options) => {
        requests.push(JSON.parse(options.payload));
        return {
          getResponseCode: () => 200,
          getContentText: () =>
            JSON.stringify({
              candidates: [{ content: { parts: [{ text: JSON.stringify(geminiJson) }] } }],
            }),
        };
      },
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (key) => (key in properties ? properties[key] : null),
        setProperty: (key, value) => {
          properties[key] = value;
        },
        deleteProperty: (key) => {
          delete properties[key];
        },
      }),
    },
  });

  [
    'Config',
    'Formatter',
    'GeminiService',
    'DriveService',
    'ExcelService',
    'BatchProcessor',
  ].forEach((name) => {
    const file = path.join('src', `${name}.js`);
    vm.runInContext(fs.readFileSync(path.join(ROOT_DIR, file), 'utf8'), context, {
      filename: file,
    });
  });

  const app = vm.runInContext(
    '({ ConfigService, DriveService, ExcelService, BatchProcessor })',
    context
  );

  const file = {
    getId: () => 'file-1',
    getName: () => 'scan.pdf',
    getMimeType: () => 'application/pdf',
    getBlob: () => ({ getContentType: () => 'application/pdf', getBytes: () => [] }),
  };

  Object.assign(app.ConfigService, {
    getReceiptFolderId: () => 'folder',
    getExcelFileName: () => 'book.xlsx',
    getGeminiApiKey: () => 'dummy',
    getGeminiModel: () => 'model',
  });
  Object.assign(app.DriveService, {
    collectFolderState: () => ({
      folder: { getName: () => 'receipts' },
      pendingFiles: [file],
      totalPendingCount: 1,
      skippedLargeCount: 0,
      existingLowerNames: new Set(),
    }),
    renameFile: (_file, newName) => renamedNames.push(newName),
  });
  Object.assign(app.ExcelService, {
    appendReceiptRows: (_folderId, _fileName, rows) => {
      appendedRows.push(...rows);
      return { duplicateWarningCount: 0 };
    },
  });

  app.BatchProcessor.runReceipts();

  assert.equal(appendedRows.length, 1);
  assert.equal(renamedNames.length, 1);
  assert.equal(appendedRows[0][6], renamedNames[0]);
  return {
    amount: appendedRows[0][3],
    mainItems: appendedRows[0][5],
    fileName: renamedNames[0],
    warnings,
    request: requests[0],
  };
}

function receipt(overrides) {
  return {
    date: '20261220',
    category: '家計',
    companyName: 'カメラ店',
    totalAmount: 10000,
    pointsUsed: 0,
    paidAmount: null,
    paymentMethod: 'Visa',
    mainItems: '家電',
    ...overrides,
  };
}

function assertRecorded(result, amount, mainItems) {
  assert.equal(result.amount, amount);
  assert.equal(result.fileName, `20261220-カメラ店-${amount}円.pdf`);
  assert.equal(result.mainItems, mainItems);
}

describe('レシートのポイント利用 (Issue #30)', () => {
  it('明記された支払額をファイル名とExcelに登録し、利用額を品目に残す', () => {
    const result = runReceiptBatchWith(receipt({ pointsUsed: 3000, paidAmount: 7000 }));
    assertRecorded(result, 7000, '家電（ポイント3000円利用）');
    assert.deepEqual(result.warnings, []);
  });

  it('支払額の記載がない場合は税込合計から利用額を差し引く', () => {
    const result = runReceiptBatchWith(receipt({ pointsUsed: 3000 }));
    assertRecorded(result, 7000, '家電（ポイント3000円利用）');
    assert.deepEqual(result.warnings, []);
  });

  it('全額ポイント払いは支払額の記載有無によらず0円にする', () => {
    [0, null].forEach((paidAmount) => {
      const result = runReceiptBatchWith(receipt({ pointsUsed: 10000, paidAmount }));
      assertRecorded(result, 0, '家電（ポイント10000円利用）');
      assert.deepEqual(result.warnings, []);
    });
  });

  it('ポイント利用がない場合は従来どおり税込合計を登録する', () => {
    [null, 10000, 0].forEach((paidAmount) => {
      const result = runReceiptBatchWith(receipt({ paidAmount }));
      assertRecorded(result, 10000, '家電');
      assert.deepEqual(result.warnings, []);
    });
  });

  it('利用額が負数や単位付き文字列で返されても差し引く', () => {
    [-3000, '-3,000', '3,000ポイント', '3000pt', '3,000 P', '３０００円'].forEach((pointsUsed) => {
      assertRecorded(
        runReceiptBatchWith(receipt({ pointsUsed })),
        7000,
        '家電（ポイント3000円利用）'
      );
    });
  });

  it('支払額がカンマ・記号付き文字列で返されても明記された支払額として扱う', () => {
    // 内訳が一致しない値を使い、合計からの引き算ではなく支払額の採用を確認する
    ['6,500', '¥6,500', '6,500円', '６５００'].forEach((paidAmount) => {
      const result = runReceiptBatchWith(receipt({ pointsUsed: 3000, paidAmount }));
      assertRecorded(result, 6500, '家電（ポイント3000円利用）');
    });
    assertRecorded(
      runReceiptBatchWith(receipt({ pointsUsed: 9000, paidAmount: '0円' })),
      0,
      '家電（ポイント9000円利用）'
    );
  });

  it('読み取れない支払額は0円ではなく記載なしとして扱う', () => {
    ['', '不明', 'null', '円', -1].forEach((paidAmount) => {
      const result = runReceiptBatchWith(receipt({ pointsUsed: 3000, paidAmount }));
      assertRecorded(result, 7000, '家電（ポイント3000円利用）');
      assert.deepEqual(result.warnings, []);
    });
  });

  it('内訳が一致しない場合も明記された支払額を優先し、警告する', () => {
    const result = runReceiptBatchWith(receipt({ pointsUsed: 3000, paidAmount: 6500 }));
    assertRecorded(result, 6500, '家電（ポイント3000円利用）');
    assert.equal(result.warnings.length, 1);
  });

  it('税込合計が不明でも明記された支払額を登録する', () => {
    const result = runReceiptBatchWith(
      receipt({ totalAmount: 0, pointsUsed: 3000, paidAmount: 7000 })
    );
    assertRecorded(result, 7000, '家電（ポイント3000円利用）');
  });

  it('関係を判断できない場合は差し引かず税込合計を登録し、未差引と明記して警告する', () => {
    [
      { pointsUsed: 3000, paidAmount: 10000 },
      { pointsUsed: 3000, paidAmount: 12000 },
      { pointsUsed: 15000, paidAmount: null },
    ].forEach((overrides) => {
      const result = runReceiptBatchWith(receipt(overrides));
      const points = overrides.pointsUsed;
      assertRecorded(result, 10000, `家電（ポイント${points}円利用・未差引）`);
      assert.equal(result.warnings.length, 1);
      assert.match(result.warnings[0], /差し引かず税込合計を採用/);
    });
  });

  it('付与・残高ポイントを除外する指示と必要項目をGeminiへ送る', () => {
    const { request } = runReceiptBatchWith(receipt());
    const prompt = request.contents[0].parts[0].text;
    const schema = request.generationConfig.responseSchema;
    assert.match(prompt, /付与・獲得したポイント、保有ポイント残高.*含めない/);
    assert.match(prompt, /ポイントの利用・付与・残高は品目ではないため含めない/);
    assert.equal(schema.properties.paidAmount.nullable, true);
    ['totalAmount', 'pointsUsed', 'paidAmount'].forEach((key) => {
      assert.ok(schema.required.includes(key));
    });
  });
});
