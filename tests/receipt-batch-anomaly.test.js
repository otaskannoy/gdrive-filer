'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { loadGasModules } = require('./helpers/load-gas');

function runBatch(fileName, geminiJson) {
  const appended = [];
  const rescanArgs = [];
  const renamed = [];
  const { exports: app, warnings } = loadGasModules(
    ['Config', 'Formatter', 'GeminiService', 'DriveService', 'ExcelService', 'BatchProcessor'],
    {
      sandbox: {
        UrlFetchApp: {
          fetch: () => ({
            getResponseCode: () => 200,
            getContentText: () =>
              JSON.stringify({
                candidates: [{ content: { parts: [{ text: JSON.stringify(geminiJson) }] } }],
              }),
          }),
        },
        Utilities: {
          base64Encode: () => 'dummy',
          formatDate: () => '2026/12/26 12:00:00',
        },
      },
      configService: {
        getReceiptFolderId: () => 'folder-1',
        getExcelFileName: () => 'book.xlsx',
        getGeminiApiKey: () => 'dummy',
        getGeminiModel: () => 'model',
        getPendingReceiptRenames: () => ({}),
        savePendingReceiptRenames: () => {},
      },
    }
  );
  const file = {
    getId: () => 'file-1',
    getName: () => fileName,
    getMimeType: () => 'application/pdf',
    getBlob: () => ({ getContentType: () => 'application/pdf', getBytes: () => [] }),
  };
  Object.assign(app.DriveService, {
    collectFolderState: () => ({
      folder: { getName: () => 'receipts' },
      pendingFiles: [file],
      totalPendingCount: 1,
      skippedLargeCount: 0,
      existingLowerNames: new Set(),
    }),
    renameFile: (_f, newName) => renamed.push(newName),
  });
  Object.assign(app.ExcelService, {
    appendReceiptRows: (_folderId, _excelName, rows, rescanTargets) => {
      appended.push(...rows);
      rescanArgs.push(...(rescanTargets || []));
      return { appendedCount: rows.length, replacedCount: 0, duplicateWarningCount: 0 };
    },
  });
  app.BatchProcessor.runReceipts();
  return { app, appended, rescanArgs, renamed, warnings };
}

describe('GeminiService schema and prompt', () => {
  it('RECEIPT_RESPONSE_SCHEMA contains itemAmounts, hasTotalSection, bottomVisible', () => {
    const { exports: app } = loadGasModules(['Config', 'Formatter', 'GeminiService']);
    const schema = app.GeminiService.RECEIPT_RESPONSE_SCHEMA;

    assert.ok(schema.properties.itemAmounts);
    assert.equal(schema.properties.itemAmounts.type, 'ARRAY');
    assert.equal(schema.properties.itemAmounts.items.type, 'INTEGER');

    assert.ok(schema.properties.hasTotalSection);
    assert.equal(schema.properties.hasTotalSection.type, 'BOOLEAN');

    assert.ok(schema.properties.bottomVisible);
    assert.equal(schema.properties.bottomVisible.type, 'BOOLEAN');

    assert.ok(Array.isArray(schema.required));
    assert.ok(schema.required.includes('itemAmounts'));
    assert.ok(schema.required.includes('hasTotalSection'));
    assert.ok(schema.required.includes('bottomVisible'));
  });

  it('RECEIPT_PROMPT contains items 9-11 and "計算・推測せず 0"', () => {
    const { exports: app } = loadGasModules(['Config', 'Formatter', 'GeminiService']);
    const prompt = app.GeminiService.RECEIPT_PROMPT;

    assert.ok(prompt.includes('9. itemAmounts:'));
    assert.ok(prompt.includes('10. hasTotalSection:'));
    assert.ok(prompt.includes('11. bottomVisible:'));
    assert.match(prompt, /推測せず\s*0/);
  });
});

describe('BatchProcessor anomaly detection', () => {
  it('anomalous response sets row[8] to warning and logs anomaly', () => {
    const geminiJson = {
      date: '20261220',
      companyName: 'ガスト',
      amount: 0,
      category: '家計',
      paymentMethod: 'クレジット',
      mainItems: ['商品A'],
      totalAmount: 0,
      pointsUsed: 0,
      paidAmount: null,
      hasTotalSection: false,
      bottomVisible: false,
      itemAmounts: [],
    };

    const { appended, warnings } = runBatch('scan.pdf', geminiJson);

    assert.equal(appended.length, 1);
    assert.equal(appended[0][8], '要確認:金額0円・合計欄なし・下端切れ疑い');
    assert.ok(warnings.some((w) => w.includes('[ReceiptBatch] スキャン異常の疑い')));
  });

  it('anomalous response with filename "再_..." passes rescanArgs', () => {
    const geminiJson = {
      date: '20261220',
      companyName: 'ガスト',
      amount: 0,
      category: '家計',
      paymentMethod: 'クレジット',
      mainItems: ['商品A'],
      totalAmount: 0,
      pointsUsed: 0,
      paidAmount: null,
      hasTotalSection: false,
      bottomVisible: false,
      itemAmounts: [],
    };

    const { rescanArgs } = runBatch('再_20261220-ガスト-0円.pdf', geminiJson);

    assert.deepEqual(Array.from(rescanArgs), ['20261220-ガスト-0円.pdf']);
  });

  it('normal response sets row[8] to empty string and no warnings', () => {
    const geminiJson = {
      date: '20261220',
      companyName: 'ガスト',
      amount: 1000,
      category: '家計',
      paymentMethod: 'クレジット',
      mainItems: ['商品A'],
      totalAmount: 1000,
      pointsUsed: 0,
      paidAmount: null,
      hasTotalSection: true,
      bottomVisible: true,
      itemAmounts: [1000],
    };

    const { appended, rescanArgs, warnings } = runBatch('scan.pdf', geminiJson);

    assert.equal(appended.length, 1);
    assert.equal(appended[0][8], '');
    assert.deepEqual(Array.from(rescanArgs), ['']);
    assert.equal(warnings.length, 0);
  });
});
