'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function formatDateInTimeZone(date, timeZone, format) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);

  const map = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  const ymd = `${map.year}/${map.month}/${map.day}`;

  if (format === 'yyyy/MM/dd') {
    return ymd;
  }
  if (format === 'yyyy-MM-dd') {
    return `${map.year}-${map.month}-${map.day}`;
  }
  if (format === 'yyyy/MM/dd HH:mm:ss') {
    return `${ymd} ${map.hour}:${map.minute}:${map.second}`;
  }
  throw new Error(`Unsupported mock format: ${format}`);
}

function createNotificationContext(overrides = {}) {
  const warnings = [];
  const logs = [];

  const mockConsole = {
    log: (...args) => logs.push(args.join(' ')),
    warn: (...args) => warnings.push(args.join(' ')),
  };

  const sandbox = {
    console: mockConsole,
    Utilities: {
      formatDate: formatDateInTimeZone,
    },
    PropertiesService: overrides.PropertiesService || {
      getScriptProperties: () => ({
        getProperty: () => 'dummy',
      }),
    },
    ExcelService: overrides.ExcelService || {},
    DriveService: overrides.DriveService || {},
    MailApp: overrides.MailApp || {},
  };

  const context = vm.createContext(sandbox);

  const rootDir = path.resolve(__dirname, '..');
  const files = [
    path.join('src', 'Config.js'),
    path.join('src', 'Formatter.js'),
    path.join('src', 'NotificationService.js'),
  ];

  for (const relFile of files) {
    const code = fs.readFileSync(path.join(rootDir, relFile), 'utf8');
    vm.runInContext(code, context, { filename: relFile });
  }

  const exports = vm.runInContext(
    '({ CONFIG, ConfigService, Formatter, NotificationService })',
    context
  );

  if (overrides.ConfigService) {
    Object.assign(exports.ConfigService, overrides.ConfigService);
  }

  return { context, exports, logs, warnings };
}

describe('NotificationService.buildSummaries_', () => {
  it('区分別集計は固定順（家計・事業用）で0件区分も含まれる', () => {
    const { exports } = createNotificationContext();
    const items = [
      { category: '家計', amount: 1000 },
      { category: '家計', amount: 2000 },
    ];

    const result = exports.NotificationService.buildSummaries_(items);

    assert.equal(result.categories.length, 2);
    assert.equal(result.categories[0].label, '家計');
    assert.equal(result.categories[0].count, 2);
    assert.equal(result.categories[0].amount, 3000);
    assert.equal(result.categories[1].label, '事業用');
    assert.equal(result.categories[1].count, 0);
    assert.equal(result.categories[1].amount, 0);
  });

  it('決済手段別集計は金額降順・件数降順・コードユニット昇順でソートされる', () => {
    const { exports } = createNotificationContext();
    const items = [
      { paymentMethod: '不明', amount: 1000 },
      { paymentMethod: '不明', amount: 2000 },
      { paymentMethod: '現金', amount: 3000 },
      { paymentMethod: 'PayPay', amount: 5000 },
      { paymentMethod: 'Visa', amount: 5000 },
    ];

    const result = exports.NotificationService.buildSummaries_(items);

    assert.equal(result.paymentMethods.length, 4);
    // PayPay(5000) と Visa(5000) は同額・同件数なのでコードユニット昇順
    assert.equal(result.paymentMethods[0].label, 'PayPay');
    assert.equal(result.paymentMethods[0].amount, 5000);
    assert.equal(result.paymentMethods[1].label, 'Visa');
    assert.equal(result.paymentMethods[1].amount, 5000);
    // 現金(3000) は1件、不明(3000) は2件なので件数降順で不明が先
    assert.equal(result.paymentMethods[2].label, '不明');
    assert.equal(result.paymentMethods[2].count, 2);
    assert.equal(result.paymentMethods[2].amount, 3000);
    assert.equal(result.paymentMethods[3].label, '現金');
    assert.equal(result.paymentMethods[3].count, 1);
    assert.equal(result.paymentMethods[3].amount, 3000);
  });

  it('決済手段別集計で空文字・nullは不明として合算される', () => {
    const { exports } = createNotificationContext();
    const items = [
      { paymentMethod: '', amount: 100 },
      { paymentMethod: null, amount: 200 },
      { paymentMethod: '   ', amount: 300 },
    ];

    const result = exports.NotificationService.buildSummaries_(items);

    assert.equal(result.paymentMethods.length, 1);
    assert.equal(result.paymentMethods[0].label, '不明');
    assert.equal(result.paymentMethods[0].count, 3);
    assert.equal(result.paymentMethods[0].amount, 600);
  });

  it('区分別小計と決済手段別小計の合計が全体合計金額と一致する', () => {
    const { exports } = createNotificationContext();
    const items = [
      { category: '家計', paymentMethod: '現金', amount: 1000 },
      { category: '事業用', paymentMethod: 'カード', amount: 2000 },
      { category: '家計', paymentMethod: '電子マネー', amount: 3000 },
    ];

    const result = exports.NotificationService.buildSummaries_(items);
    const totalAmount = items.reduce((sum, item) => sum + item.amount, 0);

    const categoryTotal = result.categories.reduce((sum, cat) => sum + cat.amount, 0);
    const paymentTotal = result.paymentMethods.reduce((sum, pm) => sum + pm.amount, 0);

    assert.equal(categoryTotal, totalAmount);
    assert.equal(paymentTotal, totalAmount);
  });
});

describe('NotificationService.buildHtmlBody_ / buildTextBody_', () => {
  it('HTML形式で区分別集計と決済手段別集計が出力される', () => {
    const { exports } = createNotificationContext();
    const items = [
      {
        date: '2026/12/01',
        category: '家計',
        companyName: 'テスト店',
        amount: 1000,
        paymentMethod: '現金',
        mainItems: '品目A',
        fileName: 'file1.pdf',
        warning: '',
      },
    ];

    const html = exports.NotificationService.buildHtmlBody_(
      items,
      1000,
      0,
      'test.xlsx',
      'https://example.com/file.xlsx',
      'https://drive.google.com/folder'
    );

    assert.ok(html.includes('区分'));
    assert.ok(html.includes('決済手段'));
    assert.ok(html.includes('¥1,000'));
    assert.ok(html.includes('家計'));
    assert.ok(html.includes('現金'));
  });

  it('テキスト形式で区分別集計と決済手段別集計が出力される', () => {
    const { exports } = createNotificationContext();
    const items = [
      {
        date: '2026/12/01',
        category: '家計',
        companyName: 'テスト店',
        amount: 1000,
        paymentMethod: '現金',
        mainItems: '品目A',
        fileName: 'file1.pdf',
        warning: '',
      },
    ];

    const text = exports.NotificationService.buildTextBody_(
      items,
      1000,
      0,
      'test.xlsx',
      'https://example.com/file.xlsx',
      'https://drive.google.com/folder'
    );

    assert.ok(text.includes('【区分別集計】'));
    assert.ok(text.includes('【決済手段別集計】'));
    assert.ok(text.includes('¥1,000'));
    assert.ok(text.includes('家計'));
    assert.ok(text.includes('現金'));
  });

  it('summaries引数を省略しても後方互換で集計が出力される', () => {
    const { exports } = createNotificationContext();
    const items = [
      {
        date: '2026/12/01',
        category: '家計',
        companyName: 'テスト店',
        amount: 1000,
        paymentMethod: '現金',
        mainItems: '品目A',
        fileName: 'file1.pdf',
        warning: '',
      },
    ];

    // 6引数呼び出し（summaries省略）
    const html = exports.NotificationService.buildHtmlBody_(
      items,
      1000,
      0,
      'test.xlsx',
      'https://example.com/file.xlsx',
      'https://drive.google.com/folder'
    );
    const text = exports.NotificationService.buildTextBody_(
      items,
      1000,
      0,
      'test.xlsx',
      'https://example.com/file.xlsx',
      'https://drive.google.com/folder'
    );

    assert.ok(html.includes('区分'));
    assert.ok(text.includes('【区分別集計】'));
  });

  it('HTML形式で店舗名と決済手段の特殊文字がエスケープされる', () => {
    const { exports } = createNotificationContext();
    const items = [
      {
        date: '2026/12/01',
        category: '家計',
        companyName: '<script>alert(1)</script>&"\'',
        amount: 1000,
        paymentMethod: '<img src=x onerror=alert(2)>',
        mainItems: '品目A',
        fileName: 'file1.pdf',
        warning: '',
      },
    ];

    const html = exports.NotificationService.buildHtmlBody_(
      items,
      1000,
      0,
      'test.xlsx',
      'https://example.com/file.xlsx',
      'https://drive.google.com/folder'
    );

    assert.ok(!html.includes('<script>'));
    assert.ok(!html.includes('<img src=x'));
    assert.ok(html.includes('&lt;img src=x onerror=alert(2)&gt;'));
    assert.ok(html.includes('&lt;'));
    assert.ok(html.includes('&gt;'));
    assert.ok(html.includes('&amp;'));
    assert.ok(html.includes('&quot;'));
    assert.ok(html.includes('&#39;'));
  });

  it('HTTP URLのみがリンク化されjavascript:はリンクにならない', () => {
    const { exports } = createNotificationContext();
    const items = [
      {
        date: '2026/12/01',
        category: '家計',
        companyName: 'テスト店',
        amount: 1000,
        paymentMethod: '現金',
        mainItems: '品目A',
        fileName: 'file1.pdf',
        warning: '',
      },
    ];

    const html = exports.NotificationService.buildHtmlBody_(
      items,
      1000,
      0,
      'test.xlsx',
      'https://example.com/file.xlsx',
      'javascript:alert(1)'
    );

    assert.ok(html.includes('<a href="https://example.com/file.xlsx"'));
    assert.ok(!html.includes('href="javascript:'));
    assert.ok(!html.includes('href=javascript:'));
  });
});

describe('NotificationService.run() 統合テスト', () => {
  it('NOTIFICATION_EMAIL 未設定時は送信・ウォーターマーク更新・Excel読取ともに行われない', () => {
    let readReceiptRowsCalls = 0;
    let saveWatermarkCalls = 0;
    let sendEmailCalls = 0;

    const { exports, warnings } = createNotificationContext({
      ConfigService: {
        getNotificationEmail: () => '',
        getReceiptFolderId: () => 'folder-id',
        getExcelFileName: () => '家計簿_レシート記録.xlsx',
        getNotificationLastRecordedAt: () => '',
        saveNotificationLastRecordedAt: () => {
          saveWatermarkCalls += 1;
        },
      },
      ExcelService: {
        readReceiptRows: () => {
          readReceiptRowsCalls += 1;
          return { exists: true, rows: [], fileUrl: '' };
        },
      },
      DriveService: {
        getFolderUrl: () => 'https://drive.google.com/folder',
      },
      MailApp: {
        sendEmail: () => {
          sendEmailCalls += 1;
        },
      },
    });

    exports.NotificationService.run();

    assert.equal(sendEmailCalls, 0);
    assert.equal(saveWatermarkCalls, 0);
    assert.equal(readReceiptRowsCalls, 0);
    assert.equal(warnings.length, 0);
  });

  it('Excel ファイル不在時は readReceiptRows のみ 1 回呼ばれ送信・ウォーターマーク更新は行われない', () => {
    let readReceiptRowsCalls = 0;
    let saveWatermarkCalls = 0;
    let sendEmailCalls = 0;

    const { exports, warnings } = createNotificationContext({
      ConfigService: {
        getNotificationEmail: () => 'secret@example.com',
        getReceiptFolderId: () => 'folder-id',
        getExcelFileName: () => '家計簿_レシート記録.xlsx',
        getNotificationLastRecordedAt: () => '',
        saveNotificationLastRecordedAt: () => {
          saveWatermarkCalls += 1;
        },
      },
      ExcelService: {
        readReceiptRows: () => {
          readReceiptRowsCalls += 1;
          return { exists: false, rows: [], fileUrl: '' };
        },
      },
      DriveService: {
        getFolderUrl: () => 'https://drive.google.com/folder',
      },
      MailApp: {
        sendEmail: () => {
          sendEmailCalls += 1;
        },
      },
    });

    exports.NotificationService.run();

    assert.equal(readReceiptRowsCalls, 1);
    assert.equal(sendEmailCalls, 0);
    assert.equal(saveWatermarkCalls, 0);
    assert.equal(warnings.length, 0);
  });

  it('ウォーターマーク不正形式時は readReceiptRows・sendEmail ともに行われず警告が記録される', () => {
    let readReceiptRowsCalls = 0;
    let sendEmailCalls = 0;

    const { exports, warnings } = createNotificationContext({
      ConfigService: {
        getNotificationEmail: () => 'secret@example.com',
        getReceiptFolderId: () => 'folder-id',
        getExcelFileName: () => '家計簿_レシート記録.xlsx',
        getNotificationLastRecordedAt: () => 'invalid-watermark',
        saveNotificationLastRecordedAt: () => {},
      },
      ExcelService: {
        readReceiptRows: () => {
          readReceiptRowsCalls += 1;
          return { exists: true, rows: [], fileUrl: '' };
        },
      },
      DriveService: {
        getFolderUrl: () => 'https://drive.google.com/folder',
      },
      MailApp: {
        sendEmail: () => {
          sendEmailCalls += 1;
        },
      },
    });

    exports.NotificationService.run();

    assert.equal(readReceiptRowsCalls, 0);
    assert.equal(sendEmailCalls, 0);
    assert.ok(warnings.some((w) => w.includes('形式が不正')));
  });

  it('未通知行が 0 件の時は readReceiptRows のみ 1 回呼ばれ送信・ウォーターマーク更新は行われない', () => {
    let readReceiptRowsCalls = 0;
    let saveWatermarkCalls = 0;
    let sendEmailCalls = 0;

    const rows = [
      [
        '2026/12/01',
        '家計',
        'テスト店A',
        1000,
        '現金',
        '品目A',
        'file1.pdf',
        '2026/12/01 10:00:00',
        '',
      ],
      [
        '2026/12/02',
        '事業用',
        'テスト店B',
        2000,
        'PayPay',
        '品目B',
        'file2.pdf',
        '2026/12/02 11:00:00',
        '',
      ],
    ];

    const { exports, warnings } = createNotificationContext({
      ConfigService: {
        getNotificationEmail: () => 'secret@example.com',
        getReceiptFolderId: () => 'folder-id',
        getExcelFileName: () => '家計簿_レシート記録.xlsx',
        getNotificationLastRecordedAt: () => '2026/12/03 00:00:00',
        saveNotificationLastRecordedAt: () => {
          saveWatermarkCalls += 1;
        },
      },
      ExcelService: {
        readReceiptRows: () => {
          readReceiptRowsCalls += 1;
          return { exists: true, rows, fileUrl: 'https://example.com/file.xlsx' };
        },
      },
      DriveService: {
        getFolderUrl: () => 'https://drive.google.com/folder',
      },
      MailApp: {
        sendEmail: () => {
          sendEmailCalls += 1;
        },
      },
    });

    exports.NotificationService.run();

    assert.equal(readReceiptRowsCalls, 1);
    assert.equal(sendEmailCalls, 0);
    assert.equal(saveWatermarkCalls, 0);
    assert.equal(warnings.length, 0);
  });

  it('正常送信時は区分別・決済手段別集計を含むメールが 1 回送信されウォーターマークが更新される', () => {
    const email = 'secret@example.com';
    let sendEmailCalls = 0;
    let savedWatermark = null;
    let capturedSubject = '';
    let capturedHtmlBody = '';
    let capturedBody = '';

    // 空行・不正 recordedAt 行を含むテストデータ
    const rows = [
      [
        '2026/12/01',
        '家計',
        'スーパーA',
        1500,
        '現金',
        '食料品',
        'file1.pdf',
        '2026/12/01 10:30:00',
        '',
      ],
      [
        '2026/12/02',
        '事業用',
        'オフィスB',
        3000,
        'PayPay',
        '文房具',
        'file2.pdf',
        '2026/12/02 14:15:00',
        '',
      ],
      [
        '2026/12/03',
        '家計',
        'カフェC',
        800,
        'Visa',
        '飲み物',
        'file3.pdf',
        '2026/12/03 09:45:00',
        '⚠️',
      ],
      ['', '', '', '', '', '', '', '', ''], // 空行（スキップされる）
      ['2026/12/04', '家計', '不正店D', 500, '現金', '品目D', 'file4.pdf', 'invalid-date', ''], // 不正 recordedAt（スキップ）
    ];

    const { exports, logs, warnings } = createNotificationContext({
      ConfigService: {
        getNotificationEmail: () => email,
        getReceiptFolderId: () => 'folder-id',
        getExcelFileName: () => '家計簿_レシート記録.xlsx',
        getNotificationLastRecordedAt: () => '',
        saveNotificationLastRecordedAt: (recordedAt) => {
          savedWatermark = recordedAt;
        },
      },
      ExcelService: {
        readReceiptRows: () => ({ exists: true, rows, fileUrl: 'https://example.com/file.xlsx' }),
      },
      DriveService: {
        getFolderUrl: () => 'https://drive.google.com/folder',
      },
      MailApp: {
        sendEmail: (args) => {
          sendEmailCalls += 1;
          capturedSubject = args.subject;
          capturedHtmlBody = args.htmlBody;
          capturedBody = args.body;
        },
      },
    });

    exports.NotificationService.run();

    // メール送信が 1 回行われたこと
    assert.equal(sendEmailCalls, 1);

    // subject に yyyy-MM-dd 形式が含まれること
    assert.ok(/\d{4}-\d{2}-\d{2}/.test(capturedSubject));

    // htmlBody と body の双方に区分別集計と決済手段別集計が含まれること
    assert.ok(capturedHtmlBody.includes('>区分</th>'));
    assert.ok(capturedHtmlBody.includes('>決済手段</th>'));
    assert.ok(capturedHtmlBody.includes('家計'));
    assert.ok(capturedHtmlBody.includes('事業用'));
    assert.ok(capturedHtmlBody.includes('¥2,300'));
    assert.ok(capturedHtmlBody.includes('¥5,300'));
    assert.ok(capturedHtmlBody.includes('¥1,500'));
    assert.ok(capturedHtmlBody.includes('¥3,000'));
    assert.ok(capturedHtmlBody.includes('¥800'));

    assert.ok(capturedBody.includes('【区分別集計】'));
    assert.ok(capturedBody.includes('- 家計: 2件 / ¥2,300'));
    assert.ok(capturedBody.includes('- 事業用: 1件 / ¥3,000'));
    assert.ok(capturedBody.includes('【決済手段別集計】'));
    assert.ok(capturedBody.includes('- PayPay: 1件 / ¥3,000'));
    assert.ok(capturedBody.includes('- 現金: 1件 / ¥1,500'));
    assert.ok(capturedBody.includes('- Visa: 1件 / ¥800'));

    // 送信成功後にウォーターマークが更新され、有効行中の最大 recordedAt が渡されること
    assert.equal(savedWatermark, '2026/12/03 09:45:00');

    // コンソール出力に実際のメールアドレスが含まれないこと
    const allOutput = logs.join(' ') + warnings.join(' ');
    assert.ok(!allOutput.includes(email));
  });

  it('MailApp.sendEmail 例外発生時は run() が送出せず警告が記録されウォーターマークは更新されない', () => {
    let sendEmailCalls = 0;
    let saveWatermarkCalls = 0;

    const rows = [
      [
        '2026/12/01',
        '家計',
        'テスト店A',
        1000,
        '現金',
        '品目A',
        'file1.pdf',
        '2026/12/01 10:00:00',
        '',
      ],
    ];

    const { exports, warnings } = createNotificationContext({
      ConfigService: {
        getNotificationEmail: () => 'secret@example.com',
        getReceiptFolderId: () => 'folder-id',
        getExcelFileName: () => '家計簿_レシート記録.xlsx',
        getNotificationLastRecordedAt: () => '',
        saveNotificationLastRecordedAt: () => {
          saveWatermarkCalls += 1;
        },
      },
      ExcelService: {
        readReceiptRows: () => ({ exists: true, rows, fileUrl: 'https://example.com/file.xlsx' }),
      },
      DriveService: {
        getFolderUrl: () => 'https://drive.google.com/folder',
      },
      MailApp: {
        sendEmail: () => {
          sendEmailCalls += 1;
          throw new Error('送信失敗テスト');
        },
      },
    });

    assert.doesNotThrow(() => {
      exports.NotificationService.run();
    });

    assert.equal(sendEmailCalls, 1);
    assert.equal(saveWatermarkCalls, 0);
    assert.ok(warnings.some((w) => w.includes('メール送信に失敗')));
  });
});
