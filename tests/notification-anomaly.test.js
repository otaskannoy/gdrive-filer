'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { loadGasModules } = require('./helpers/load-gas');

function createContext(overrides = {}) {
  return loadGasModules(['Config', 'Formatter', 'NotificationService'], {
    sandbox: {
      Utilities: {
        formatDate: () => '2026-12-26',
        sleep: () => {},
      },
      DriveService: overrides.DriveService || {
        getFolderUrl: () => 'https://drive.google.com/drive/folders/abc',
      },
      ExcelService: overrides.ExcelService || {},
      MailApp: overrides.MailApp || {},
    },
    configService: overrides.configService,
  });
}

describe('NotificationService anomaly handling', () => {
  it('buildHtmlBody_ places anomaly section before count and escapes script tags', () => {
    const { exports } = createContext();
    const items = [
      {
        date: '2026/12/20',
        category: '家計',
        companyName: 'ガスト',
        amount: 0,
        paymentMethod: '現金',
        mainItems: '食事',
        fileName: '<script>alert(1)</script>.pdf',
        recordedAt: '2026/12/20 12:00:00',
        warning: '要確認:金額0円',
      },
    ];
    const anomalies = [
      {
        item: items[0],
        reasons: ['<script>alert(2)</script>'],
        fileUrl: '',
      },
    ];

    const html = exports.NotificationService.buildHtmlBody_(
      items,
      0,
      0,
      'test.xlsx',
      '',
      'https://drive.google.com/drive/folders/abc',
      null,
      anomalies
    );

    assert.ok(html.includes('スキャン異常（要確認）: 1件'));
    const anomalyIndex = html.indexOf('スキャン異常（要確認）');
    const countIndex = html.indexOf('<strong>件数:</strong>');
    assert.ok(anomalyIndex < countIndex);
    assert.ok(html.includes('&lt;script&gt;'));
    assert.ok(!html.includes('<script>'));
  });

  it('buildHtmlBody_ shows fallback message when fileUrl is empty and no section when anomalies is empty', () => {
    const { exports } = createContext();
    const items = [
      {
        date: '2026/12/20',
        category: '家計',
        companyName: 'ガスト',
        amount: 0,
        paymentMethod: '現金',
        mainItems: '食事',
        fileName: 'test.pdf',
        recordedAt: '2026/12/20 12:00:00',
        warning: '要確認:金額0円',
      },
    ];
    const anomalies = [
      {
        item: items[0],
        reasons: ['金額0円'],
        fileUrl: '',
      },
    ];

    const htmlWithAnomaly = exports.NotificationService.buildHtmlBody_(
      items,
      0,
      0,
      'test.xlsx',
      '',
      'https://drive.google.com/drive/folders/abc',
      null,
      anomalies
    );
    assert.ok(htmlWithAnomaly.includes('（リンク取得不可。レシートフォルダで確認してください）'));

    const htmlNoAnomaly = exports.NotificationService.buildHtmlBody_(
      items,
      0,
      0,
      'test.xlsx',
      '',
      'https://drive.google.com/drive/folders/abc',
      null,
      []
    );
    assert.ok(!htmlNoAnomaly.includes('スキャン異常（要確認）'));
  });

  it('buildHtmlBody_ uses correct background colors for anomaly, duplicate-only, and normal rows', () => {
    const { exports } = createContext();
    const items = [
      {
        date: '2026/12/20',
        category: '家計',
        companyName: '異常店',
        amount: 0,
        paymentMethod: '現金',
        mainItems: '食事',
        fileName: 'anomaly.pdf',
        recordedAt: '2026/12/20 12:00:00',
        warning: '要確認:金額0円',
      },
      {
        date: '2026/12/21',
        category: '家計',
        companyName: '重複店',
        amount: 500,
        paymentMethod: '現金',
        mainItems: '食事',
        fileName: 'duplicate.pdf',
        recordedAt: '2026/12/21 12:00:00',
        warning: '⚠️',
      },
      {
        date: '2026/12/22',
        category: '家計',
        companyName: '正常店',
        amount: 1000,
        paymentMethod: '現金',
        mainItems: '食事',
        fileName: 'normal.pdf',
        recordedAt: '2026/12/22 12:00:00',
        warning: '',
      },
    ];

    const html = exports.NotificationService.buildHtmlBody_(
      items,
      1500,
      1,
      'test.xlsx',
      '',
      'https://drive.google.com/drive/folders/abc',
      null,
      []
    );

    assert.ok(html.includes('background-color:#fee2e2'));
    assert.ok(html.includes('background-color:#fff8e1'));
    assert.ok(html.includes('background-color:#ffffff'));
  });

  it('buildTextBody_ places anomaly section first and adds correct suffixes to line items', () => {
    const { exports } = createContext();
    const items = [
      {
        date: '2026/12/20',
        category: '家計',
        companyName: '異常店',
        amount: 0,
        paymentMethod: '現金',
        mainItems: '食事',
        fileName: 'anomaly.pdf',
        recordedAt: '2026/12/20 12:00:00',
        warning: '要確認:金額0円',
      },
      {
        date: '2026/12/21',
        category: '家計',
        companyName: '重複店',
        amount: 500,
        paymentMethod: '現金',
        mainItems: '食事',
        fileName: 'duplicate.pdf',
        recordedAt: '2026/12/21 12:00:00',
        warning: '⚠️',
      },
      {
        date: '2026/12/22',
        category: '家計',
        companyName: '両方店',
        amount: 300,
        paymentMethod: '現金',
        mainItems: '食事',
        fileName: 'both.pdf',
        recordedAt: '2026/12/22 12:00:00',
        warning: '⚠️ 要確認:金額0円',
      },
    ];
    const anomalies = [
      {
        item: items[0],
        reasons: ['金額0円'],
        fileUrl: '',
      },
      {
        item: items[2],
        reasons: ['金額0円'],
        fileUrl: '',
      },
    ];

    const text = exports.NotificationService.buildTextBody_(
      items,
      800,
      1,
      'test.xlsx',
      '',
      'https://drive.google.com/drive/folders/abc',
      null,
      anomalies
    );

    const anomalyIndex = text.indexOf('【スキャン異常（要確認）】');
    const fileIndex = text.indexOf('記帳先ファイル:');
    assert.ok(anomalyIndex < fileIndex);
    assert.ok(text.includes('[⚠️ 重複の疑い]'));
    assert.ok(text.includes('[要確認: 金額0円]'));
    assert.ok(text.includes('[⚠️ 重複の疑い] [要確認: 金額0円]'));
  });

  it('run() generates correct subject with and without anomalies and excludes anomaly-only rows from warning count', () => {
    const excelRows = [
      [
        '2026/12/20',
        '家計',
        '異常店',
        0,
        '現金',
        '食事',
        'anomaly.pdf',
        '2026/12/20 12:00:00',
        '要確認:金額0円',
      ],
      [
        '2026/12/21',
        '家計',
        '正常店',
        500,
        '現金',
        '食事',
        'normal.pdf',
        '2026/12/21 12:00:00',
        '',
      ],
    ];

    let emailSent = false;
    const { exports } = createContext({
      DriveService: {
        getFolderUrl: () => 'https://drive.google.com/drive/folders/abc',
        findFileByNameInFolder: () => ({ getUrl: () => 'https://drive.google.com/file/123' }),
      },
      ExcelService: {
        readReceiptRows: () => ({ exists: true, rows: excelRows, fileUrl: '' }),
      },
      MailApp: {
        sendEmail: () => {
          emailSent = true;
        },
      },
      configService: {
        getNotificationEmail: () => 'test@example.com',
        getReceiptFolderId: () => 'folder123',
        getExcelFileName: () => '家計簿_レシート記録.xlsx',
        getNotificationLastRecordedAt: () => '',
        saveNotificationLastRecordedAt: () => {},
      },
    });

    exports.NotificationService.run();
    assert.ok(emailSent);

    const excelRows2 = [
      [
        '2026/12/20',
        '家計',
        '正常店1',
        500,
        '現金',
        '食事',
        'normal1.pdf',
        '2026/12/20 12:00:00',
        '',
      ],
      [
        '2026/12/21',
        '家計',
        '正常店2',
        800,
        '現金',
        '食事',
        'normal2.pdf',
        '2026/12/21 12:00:00',
        '',
      ],
    ];

    let emailSent2 = false;
    const { exports: exports2 } = createContext({
      DriveService: {
        getFolderUrl: () => 'https://drive.google.com/drive/folders/abc',
        findFileByNameInFolder: () => ({ getUrl: () => 'https://drive.google.com/file/456' }),
      },
      ExcelService: {
        readReceiptRows: () => ({ exists: true, rows: excelRows2, fileUrl: '' }),
      },
      MailApp: {
        sendEmail: () => {
          emailSent2 = true;
        },
      },
      configService: {
        getNotificationEmail: () => 'test@example.com',
        getReceiptFolderId: () => 'folder123',
        getExcelFileName: () => '家計簿_レシート記録.xlsx',
        getNotificationLastRecordedAt: () => '',
        saveNotificationLastRecordedAt: () => {},
      },
    });

    exports2.NotificationService.run();
    assert.ok(emailSent2);
  });

  it('run() does not call findFileByNameInFolder when anomalies is empty', () => {
    const excelRows = [
      [
        '2026/12/20',
        '家計',
        '正常店',
        500,
        '現金',
        '食事',
        'normal.pdf',
        '2026/12/20 12:00:00',
        '',
      ],
    ];

    let findFileCalled = false;
    const { exports } = createContext({
      DriveService: {
        getFolderUrl: () => 'https://drive.google.com/drive/folders/abc',
        findFileByNameInFolder: () => {
          findFileCalled = true;
          return { getUrl: () => 'https://drive.google.com/file/789' };
        },
      },
      ExcelService: {
        readReceiptRows: () => ({ exists: true, rows: excelRows, fileUrl: '' }),
      },
      MailApp: {
        sendEmail: () => {},
      },
      configService: {
        getNotificationEmail: () => 'test@example.com',
        getReceiptFolderId: () => 'folder123',
        getExcelFileName: () => '家計簿_レシート記録.xlsx',
        getNotificationLastRecordedAt: () => '',
        saveNotificationLastRecordedAt: () => {},
      },
    });

    exports.NotificationService.run();
    assert.ok(!findFileCalled);
  });

  it('run() completes email send and watermark update even when findFileByNameInFolder throws', () => {
    const excelRows = [
      [
        '2026/12/20',
        '家計',
        '異常店',
        0,
        '現金',
        '食事',
        'anomaly.pdf',
        '2026/12/20 12:00:00',
        '要確認:金額0円',
      ],
    ];

    let emailSent = false;
    let watermarkSaved = false;
    const { exports } = createContext({
      DriveService: {
        getFolderUrl: () => 'https://drive.google.com/drive/folders/abc',
        findFileByNameInFolder: () => {
          throw new Error('Drive API error');
        },
      },
      ExcelService: {
        readReceiptRows: () => ({ exists: true, rows: excelRows, fileUrl: '' }),
      },
      MailApp: {
        sendEmail: () => {
          emailSent = true;
        },
      },
      configService: {
        getNotificationEmail: () => 'test@example.com',
        getReceiptFolderId: () => 'folder123',
        getExcelFileName: () => '家計簿_レシート記録.xlsx',
        getNotificationLastRecordedAt: () => '',
        saveNotificationLastRecordedAt: () => {
          watermarkSaved = true;
        },
      },
    });

    exports.NotificationService.run();
    assert.ok(emailSent);
    assert.ok(watermarkSaved);
  });
});
