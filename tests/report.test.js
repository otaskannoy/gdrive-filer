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

  if (format === 'yyyy/MM') {
    return `${map.year}/${map.month}`;
  }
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

function createReportContext(overrides = {}) {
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
    ExcelService: {
      readSheetRows: () => ({ exists: false, fileUrl: '', sheetName: '', rows: [] }),
      ...(overrides.ExcelService || {}),
    },
    DriveService: overrides.DriveService || {},
    MailApp: overrides.MailApp || {},
    LockService: overrides.LockService || {
      getScriptLock: () => ({
        tryLock: () => true,
        releaseLock: () => {},
      }),
    },
    ScriptApp: overrides.ScriptApp || {
      newTrigger: () => ({
        timeBased: () => ({
          everyDays: () => ({
            atHour: () => ({
              create: () => {},
            }),
          }),
        }),
      }),
      getProjectTriggers: () => [],
      deleteTrigger: () => {},
    },
  };

  const context = vm.createContext(sandbox);

  const rootDir = path.resolve(__dirname, '..');
  const files = [
    path.join('src', 'Config.js'),
    path.join('src', 'Formatter.js'),
    path.join('src', 'CompanyNormalizer.js'),
    path.join('src', 'NotificationService.js'),
    path.join('src', 'ReportService.js'),
    path.join('src', 'Main.js'),
  ];

  for (const relFile of files) {
    const code = fs.readFileSync(path.join(rootDir, relFile), 'utf8');
    vm.runInContext(code, context, { filename: relFile });
  }

  const exports = vm.runInContext(
    '({ CONFIG, ConfigService, Formatter, CompanyNormalizer, NotificationService, ReportService, runMonthlyReportTask, setupTriggers, clearTriggers })',
    context
  );

  if (overrides.ConfigService) {
    Object.assign(exports.ConfigService, overrides.ConfigService);
  }

  return { context, exports, logs, warnings };
}

describe('ReportService.resolveTargetYearMonth_ / getPreviousYearMonth_', () => {
  it('now省略時はJST年跨ぎ境界で前月を返す', () => {
    const { exports } = createReportContext();
    // UTC 2026-12-31 15:30 = JST 2027/01/01 00:30 → 前月 '2026/12'
    const now = new Date(Date.UTC(2026, 11, 31, 15, 30, 0));

    const result = exports.ReportService.resolveTargetYearMonth_(undefined, now);

    assert.equal(result, '2026/12');
  });

  it('getPreviousYearMonth_は年跨ぎ・通常月を正しく算出する', () => {
    const { exports } = createReportContext();

    assert.equal(exports.ReportService.getPreviousYearMonth_('2026/01'), '2025/12');
    assert.equal(exports.ReportService.getPreviousYearMonth_('2026/12'), '2026/11');
  });

  it('明示指定時は正規化して返す', () => {
    const { exports } = createReportContext();

    assert.equal(exports.ReportService.resolveTargetYearMonth_('2026/11'), '2026/11');
    assert.equal(exports.ReportService.resolveTargetYearMonth_('2026-5'), '2026/05');
    assert.equal(exports.ReportService.resolveTargetYearMonth_('２０２６/０３'), '2026/03');
  });

  it('不正値は空文字を返す', () => {
    const { exports } = createReportContext();

    assert.equal(exports.ReportService.resolveTargetYearMonth_('2026/13'), '');
    assert.equal(exports.ReportService.resolveTargetYearMonth_('2026/00'), '');
    assert.equal(exports.ReportService.resolveTargetYearMonth_('abc'), '');
  });
});

describe('ReportService.extractMonthlyItems_', () => {
  it('1列目日付基準で抽出し8列目記録日時が翌月でも当月に含む', () => {
    const { exports } = createReportContext();
    const rows = [
      [
        '2026/11/30',
        '家計',
        'スーパーA',
        1000,
        '現金',
        '食料品',
        'file1.jpg',
        '2026/12/01 09:00:00',
        '',
      ],
    ];

    const result = exports.ReportService.extractMonthlyItems_(rows, '2026/11');

    assert.equal(result.items.length, 1);
    assert.equal(result.items[0].date, '2026/11/30');
    assert.equal(result.items[0].companyName, 'スーパーA');
    assert.equal(result.items[0].amount, 1000);
    assert.equal(result.excludedInvalidDateCount, 0);
  });

  it('空行・不正日付・不明日付は除外されカウントされる', () => {
    const { exports } = createReportContext();
    const rows = [
      ['', '', '', '', '', '', '', '', ''], // 空行
      ['2026-13-45', '家計', '不正店舗', 500, '現金', '', '', '', ''], // 不正日付
      ['不明', '家計', '不明店舗', 800, '現金', '', '', '', ''], // 不明日付
      [
        '2026/11/15',
        '家計',
        '正常店舗',
        1200,
        'PayPay',
        '日用品',
        'file2.jpg',
        '2026/11/15 12:00:00',
        '',
      ], // 正常
    ];

    const result = exports.ReportService.extractMonthlyItems_(rows, '2026/11');

    assert.equal(result.items.length, 1);
    assert.equal(result.items[0].companyName, '正常店舗');
    assert.equal(result.excludedInvalidDateCount, 2); // 不正日付 + 不明日付
  });
});

describe('ReportService.buildMonthlySummary_', () => {
  it('区分別集計は固定順（家計・事業用）で0件区分も含まれる', () => {
    const { exports } = createReportContext();
    const targetItems = [
      { category: '家計', amount: 1000, warning: '' },
      { category: '家計', amount: 2000, warning: '' },
    ];
    const previousItems = [];

    const result = exports.ReportService.buildMonthlySummary_(targetItems, previousItems);

    assert.equal(result.categories.length, 2);
    assert.equal(result.categories[0].label, '家計');
    assert.equal(result.categories[0].count, 2);
    assert.equal(result.categories[0].amount, 3000);
    assert.equal(result.categories[1].label, '事業用');
    assert.equal(result.categories[1].count, 0);
    assert.equal(result.categories[1].amount, 0);
  });

  it('⚠️重複警告行もtotalAmountに含めwarningCountを計上する', () => {
    const { exports } = createReportContext();
    const targetItems = [
      { category: '家計', amount: 1000, warning: '' },
      { category: '家計', amount: 2000, warning: '⚠️' },
      { category: '事業用', amount: 500, warning: '⚠️' },
    ];
    const previousItems = [];

    const result = exports.ReportService.buildMonthlySummary_(targetItems, previousItems);

    assert.equal(result.totalCount, 3);
    assert.equal(result.totalAmount, 3500);
    assert.equal(result.warningCount, 2);
  });

  it('sharePercentは小数第1位四捨五入で算出される', () => {
    const { exports } = createReportContext();
    const targetItems = [
      { category: '家計', amount: 333, warning: '' },
      { category: '事業用', amount: 667, warning: '' },
    ];
    const previousItems = [];

    const result = exports.ReportService.buildMonthlySummary_(targetItems, previousItems);

    // 家計: 333/1000 * 100 = 33.3%
    assert.equal(result.categories[0].sharePercent, 33.3);
    // 事業用: 667/1000 * 100 = 66.7%
    assert.equal(result.categories[1].sharePercent, 66.7);
  });

  it('合計0円時はsharePercentが0になる', () => {
    const { exports } = createReportContext();
    const targetItems = [
      { category: '家計', amount: 0, warning: '' },
      { category: '事業用', amount: 0, warning: '' },
    ];
    const previousItems = [];

    const result = exports.ReportService.buildMonthlySummary_(targetItems, previousItems);

    assert.equal(result.categories[0].sharePercent, 0);
    assert.equal(result.categories[1].sharePercent, 0);
  });

  it('前月比momDiffは増加・減少・前月0円を正しく算出する', () => {
    const { exports } = createReportContext();

    // 増加ケース: 前月1000 → 当月1500 (+50%)
    const targetItems1 = [{ category: '家計', amount: 1500, warning: '' }];
    const previousItems1 = [{ category: '家計', amount: 1000, warning: '' }];
    const result1 = exports.ReportService.buildMonthlySummary_(targetItems1, previousItems1);

    assert.equal(result1.momDiff.diffAmount, 500);
    assert.equal(result1.momDiff.diffPercent, 50.0);

    // 減少ケース: 前月2000 → 当月1200 (-40%)
    const targetItems2 = [{ category: '家計', amount: 1200, warning: '' }];
    const previousItems2 = [{ category: '家計', amount: 2000, warning: '' }];
    const result2 = exports.ReportService.buildMonthlySummary_(targetItems2, previousItems2);

    assert.equal(result2.momDiff.diffAmount, -800);
    assert.equal(result2.momDiff.diffPercent, -40.0);

    // 前月0円ケース: diffPercentはnull
    const targetItems3 = [{ category: '家計', amount: 500, warning: '' }];
    const previousItems3 = [];
    const result3 = exports.ReportService.buildMonthlySummary_(targetItems3, previousItems3);

    assert.equal(result3.momDiff.diffAmount, 500);
    assert.equal(result3.momDiff.diffPercent, null);
  });

  it('paymentMethodsは小計降順・件数降順・コードユニット昇順でソートされる', () => {
    const { exports } = createReportContext();
    const targetItems = [
      { category: '家計', amount: 5000, paymentMethod: 'Visa', warning: '' },
      { category: '家計', amount: 5000, paymentMethod: 'PayPay', warning: '' },
      { category: '家計', amount: 3000, paymentMethod: '現金', warning: '' },
      { category: '家計', amount: 1000, paymentMethod: '不明', warning: '' },
      { category: '家計', amount: 2000, paymentMethod: '不明', warning: '' },
    ];
    const previousItems = [];

    const result = exports.ReportService.buildMonthlySummary_(targetItems, previousItems);

    assert.equal(result.paymentMethods.length, 4);
    // PayPay(5000) と Visa(5000) は同額・同件数なのでコードユニット昇順
    assert.equal(result.paymentMethods[0].label, 'PayPay');
    assert.equal(result.paymentMethods[1].label, 'Visa');
    // 現金(3000, 1件) と 不明(3000, 2件) は同額なので件数降順で不明が先
    assert.equal(result.paymentMethods[2].label, '不明');
    assert.equal(result.paymentMethods[3].label, '現金');
  });

  it('topStoresはCompanyNormalizerのルール正規化＋名寄せ辞書適用で合算・ソートされる', () => {
    const { exports } = createReportContext();
    // 名寄せ辞書: ルール正規化名 → 正式名（キーは小文字）
    const dictionaryMap = new Map([['スーパーa', 'スーパーA']]);
    const targetItems = [
      { category: '家計', amount: 1000, companyName: 'スーパーA', warning: '' },
      { category: '家計', amount: 2000, companyName: 'スーパー A', warning: '' }, // ルール正規化で空白除去され同一視される
      { category: '家計', amount: 1500, companyName: '株式会社スーパーA', warning: '' }, // 法人格除去で同一視される
    ];
    const previousItems = [];

    const result = exports.ReportService.buildMonthlySummary_(
      targetItems,
      previousItems,
      dictionaryMap
    );

    // 3件すべて 'スーパーA' に統合合算（1000+2000+1500=4500）され1店舗のみ
    assert.equal(result.topStores.length, 1);
    assert.equal(result.topStores[0].label, 'スーパーA');
    assert.equal(result.topStores[0].count, 3);
    assert.equal(result.topStores[0].amount, 4500);
    // 辞書登録済み（registered: true）のため未登録店舗一覧は空
    assert.deepEqual(Array.from(result.unregisteredStores), []);
  });

  it('topStoresは辞書なしでもルール正規化で統合合算され、未登録店舗がunregisteredStoresに列挙される', () => {
    const { exports } = createReportContext();
    const targetItems = [
      { category: '家計', amount: 1000, companyName: 'スーパーA', warning: '' },
      { category: '家計', amount: 2000, companyName: 'スーパー A', warning: '' },
      { category: '家計', amount: 1500, companyName: '株式会社スーパーA', warning: '' },
      { category: '家計', amount: 800, companyName: 'カフェB', warning: '' },
    ];
    const previousItems = [];

    // 第3引数省略（辞書なし）でも従来どおり動作する
    const result = exports.ReportService.buildMonthlySummary_(targetItems, previousItems);

    assert.equal(result.topStores.length, 2);
    // スーパーA (1000+2000+1500=4500) が最上位
    assert.equal(result.topStores[0].label, 'スーパーA');
    assert.equal(result.topStores[0].amount, 4500);
    // カフェB (800) が2位
    assert.equal(result.topStores[1].label, 'カフェB');
    assert.equal(result.topStores[1].amount, 800);
    // ルール正規化名が重複除去されて列挙される
    assert.deepEqual(Array.from(result.unregisteredStores).sort(), ['カフェB', 'スーパーA']);
  });

  it('topStoresは12店舗入力時に上位10件へ制限される', () => {
    const { exports } = createReportContext();
    const targetItems = [];

    // 12店舗を生成（金額は降順になるよう調整）
    for (let i = 1; i <= 12; i++) {
      targetItems.push({
        category: '家計',
        amount: 1000 * (13 - i), // 店1: 12000, 店2: 11000, ..., 店12: 1000
        companyName: `店舗${String(i).padStart(2, '0')}`,
        warning: '',
      });
    }

    const previousItems = [];
    const result = exports.ReportService.buildMonthlySummary_(targetItems, previousItems);

    assert.equal(result.topStores.length, 10); // TOP_STORES_LIMIT
    assert.equal(result.topStores[0].label, '店舗01');
    assert.equal(result.topStores[0].amount, 12000);
    assert.equal(result.topStores[9].label, '店舗10');
    assert.equal(result.topStores[9].amount, 3000);
  });
});

describe('ReportService.formatMomDiff_ / buildHtmlBody_ / buildTextBody_', () => {
  it('formatMomDiff_は増加・減少・ゼロ・前月0円を正しく整形する', () => {
    const { exports } = createReportContext();

    assert.equal(
      exports.ReportService.formatMomDiff_({ diffAmount: 1000, diffPercent: 25 }),
      '+¥1,000 (+25.0%)'
    );
    assert.equal(
      exports.ReportService.formatMomDiff_({ diffAmount: -500, diffPercent: -10 }),
      '-¥500 (-10.0%)'
    );
    assert.equal(
      exports.ReportService.formatMomDiff_({ diffAmount: 0, diffPercent: 0 }),
      '+¥0 (+0.0%)'
    );
    assert.equal(
      exports.ReportService.formatMomDiff_({ diffAmount: 1000, diffPercent: null }),
      '+¥1,000 (—)'
    );
  });

  it('HTML・テキスト双方に全体・前月比・構成比・決済手段・店舗別・注記が出力される', () => {
    const { exports } = createReportContext();
    const summary = {
      totalCount: 3,
      totalAmount: 5000,
      warningCount: 1,
      previousTotalAmount: 6000,
      momDiff: { diffAmount: -1000, diffPercent: -16.7 },
      categories: [
        {
          label: '家計',
          count: 2,
          amount: 3500,
          sharePercent: 70.0,
          momDiff: { diffAmount: 500, diffPercent: 16.7 },
        },
        {
          label: '事業用',
          count: 1,
          amount: 1500,
          sharePercent: 30.0,
          momDiff: { diffAmount: 1500, diffPercent: null },
        },
      ],
      paymentMethods: [
        { label: 'PayPay', count: 2, amount: 3500 },
        { label: '現金', count: 1, amount: 1500 },
      ],
      topStores: [
        { label: 'スーパーA', count: 2, amount: 3500 },
        { label: '文具店B', count: 1, amount: 1500 },
      ],
    };

    const html = exports.ReportService.buildHtmlBody_(
      '2026/11',
      '2026/10',
      summary,
      '家計簿.xlsx',
      'https://example.com/file.xlsx',
      'https://drive.google.com/folder'
    );
    const text = exports.ReportService.buildTextBody_(
      '2026/11',
      '2026/10',
      summary,
      '家計簿.xlsx',
      'https://example.com/file.xlsx',
      'https://drive.google.com/folder'
    );

    assert.ok(html.includes('2026/11'));
    assert.ok(html.includes('2026/10'));
    assert.ok(html.includes('¥5,000'));
    assert.ok(html.includes('-¥1,000 (-16.7%)'));
    assert.ok(html.includes('+¥1,500 (—)'));
    assert.ok(html.includes('70.0%'));
    assert.ok(html.includes('重複の疑い行 1件を含む'));
    assert.ok(html.includes('100.0%'));
    assert.ok(html.includes('PayPay'));
    assert.ok(html.includes('スーパーA'));

    assert.ok(text.includes('対象月: 2026/11 / 前月比較月: 2026/10'));
    assert.ok(text.includes('合計金額: ¥5,000 / 前月比: -¥1,000 (-16.7%)'));
    assert.ok(text.includes('※ 重複の疑い行 1件を含む'));
    assert.ok(text.includes('【区分別集計】'));
    assert.ok(text.includes('構成比: 70.0%'));
    assert.ok(text.includes('前月比: +¥1,500 (—)'));
    assert.ok(text.includes('【決済手段別集計】'));
    assert.ok(text.includes('【店舗・会社名別（上位10件）】'));
    assert.ok(text.includes('100.0%'));
  });

  it('HTML形式で店舗名と決済手段の特殊文字がエスケープされ安全なURLのみリンク化される', () => {
    const { exports } = createReportContext();
    const summary = {
      totalCount: 1,
      totalAmount: 1000,
      warningCount: 0,
      previousTotalAmount: 0,
      momDiff: { diffAmount: 1000, diffPercent: null },
      categories: [
        {
          label: '家計',
          count: 1,
          amount: 1000,
          sharePercent: 100.0,
          momDiff: { diffAmount: 1000, diffPercent: null },
        },
        {
          label: '事業用',
          count: 0,
          amount: 0,
          sharePercent: 0,
          momDiff: { diffAmount: 0, diffPercent: null },
        },
      ],
      paymentMethods: [{ label: '<img src=x onerror=alert(2)>', count: 1, amount: 1000 }],
      topStores: [{ label: '<script>alert(1)</script>&"\'', count: 1, amount: 1000 }],
    };

    const html = exports.ReportService.buildHtmlBody_(
      '2026/11',
      '2026/10',
      summary,
      '家計簿.xlsx',
      'https://example.com/file.xlsx',
      'javascript:alert(1)'
    );

    assert.ok(!html.includes('<script>'));
    assert.ok(!html.includes('<img src=x'));
    assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;&amp;&quot;&#39;'));
    assert.ok(html.includes('&lt;img src=x onerror=alert(2)&gt;'));
    assert.ok(html.includes('<a href="https://example.com/file.xlsx"'));
    assert.ok(!html.includes('href="javascript:'));
    assert.ok(!html.includes('href=javascript:'));
  });
});

describe('ReportService.run() / Main.runMonthlyReportTask 統合テスト', () => {
  it('NOTIFICATION_EMAIL未設定時は読取・送信ともに行わない', () => {
    let readCalls = 0;
    let sendCalls = 0;
    const { exports, warnings } = createReportContext({
      ConfigService: {
        getNotificationEmail: () => '',
        getReceiptFolderId: () => 'folder-id',
        getExcelFileName: () => '家計簿.xlsx',
      },
      ExcelService: {
        readReceiptRows: () => {
          readCalls += 1;
          return { exists: true, rows: [], fileUrl: '' };
        },
      },
      MailApp: {
        sendEmail: () => {
          sendCalls += 1;
        },
      },
    });

    exports.ReportService.run('2026/11');

    assert.equal(readCalls, 0);
    assert.equal(sendCalls, 0);
    assert.equal(warnings.length, 0);
  });

  it('明示対象年月が不正時は警告を出して読取・送信ともに行わない', () => {
    let readCalls = 0;
    let sendCalls = 0;
    const { exports, warnings } = createReportContext({
      ConfigService: {
        getNotificationEmail: () => 'secret@example.com',
        getReceiptFolderId: () => 'folder-id',
        getExcelFileName: () => '家計簿.xlsx',
      },
      ExcelService: {
        readReceiptRows: () => {
          readCalls += 1;
          return { exists: true, rows: [], fileUrl: '' };
        },
      },
      MailApp: {
        sendEmail: () => {
          sendCalls += 1;
        },
      },
    });

    exports.ReportService.run('2026/13');

    assert.equal(readCalls, 0);
    assert.equal(sendCalls, 0);
    assert.ok(warnings.length > 0);
  });

  it('Excel不在時はreadReceiptRows 1回のみで送信しない', () => {
    let readCalls = 0;
    let sendCalls = 0;
    const { exports, warnings } = createReportContext({
      ConfigService: {
        getNotificationEmail: () => 'secret@example.com',
        getReceiptFolderId: () => 'folder-id',
        getExcelFileName: () => '家計簿.xlsx',
      },
      ExcelService: {
        readReceiptRows: () => {
          readCalls += 1;
          return { exists: false, rows: [], fileUrl: '' };
        },
      },
      MailApp: {
        sendEmail: () => {
          sendCalls += 1;
        },
      },
    });

    exports.ReportService.run('2026/11');

    assert.equal(readCalls, 1);
    assert.equal(sendCalls, 0);
    assert.equal(warnings.length, 0);
  });

  it('対象月0件時はreadReceiptRows 1回のみで送信しない', () => {
    let readCalls = 0;
    let sendCalls = 0;
    const rows = [
      ['2026/10/01', '家計', '前月店', 1000, '現金', '品目', 'f.pdf', '2026/10/01 10:00:00', ''],
    ];
    const { exports, warnings } = createReportContext({
      ConfigService: {
        getNotificationEmail: () => 'secret@example.com',
        getReceiptFolderId: () => 'folder-id',
        getExcelFileName: () => '家計簿.xlsx',
      },
      ExcelService: {
        readReceiptRows: () => {
          readCalls += 1;
          return { exists: true, rows, fileUrl: 'https://example.com/file.xlsx' };
        },
      },
      MailApp: {
        sendEmail: () => {
          sendCalls += 1;
        },
      },
    });

    exports.ReportService.run('2026/11');

    assert.equal(readCalls, 1);
    assert.equal(sendCalls, 0);
    assert.equal(warnings.length, 0);
  });

  it('正常送信時は集計・前月比を送信しウォーターマーク非干渉でメールアドレスもログに出さない', () => {
    const email = 'secret@example.com';
    let sendCalls = 0;
    let watermarkCalls = 0;
    let sentArgs = null;

    const rows = [
      [
        '2026/11/30',
        '家計',
        'スーパーA',
        1500,
        '現金',
        '食料品',
        'f1.pdf',
        '2026/12/01 09:00:00',
        '',
      ],
      [
        '2026/11/10',
        '事業用',
        '文具店B',
        2500,
        'PayPay',
        '備品',
        'f2.pdf',
        '2026/11/10 12:00:00',
        '⚠️',
      ],
      [
        '2026/10/15',
        '家計',
        '前月店C',
        5000,
        '現金',
        '日用品',
        'f3.pdf',
        '2026/10/15 15:00:00',
        '',
      ],
      [
        '2026/09/01',
        '家計',
        '対象外店D',
        9000,
        '現金',
        '雑費',
        'f4.pdf',
        '2026/09/01 10:00:00',
        '',
      ],
      ['', '', '', '', '', '', '', '', ''],
      ['不明', '家計', '不明店E', 100, '現金', '不明', 'f5.pdf', '2026/11/05 10:00:00', ''],
    ];

    const { exports, logs, warnings } = createReportContext({
      ConfigService: {
        getNotificationEmail: () => email,
        getReceiptFolderId: () => 'folder-id',
        getExcelFileName: () => '家計簿.xlsx',
        saveNotificationLastRecordedAt: () => {
          watermarkCalls += 1;
        },
      },
      ExcelService: {
        readReceiptRows: () => ({
          exists: true,
          rows,
          fileUrl: 'https://example.com/file.xlsx',
        }),
      },
      DriveService: {
        getFolderUrl: () => 'https://drive.google.com/folder',
      },
      MailApp: {
        sendEmail: (args) => {
          sendCalls += 1;
          sentArgs = args;
        },
      },
    });

    exports.ReportService.run('2026/11');

    assert.equal(sendCalls, 1);
    assert.equal(watermarkCalls, 0);
    assert.equal(sentArgs.to, email);
    assert.ok(sentArgs.subject.includes('2026/11'));
    assert.ok(sentArgs.subject.includes('¥4,000'));
    assert.ok(sentArgs.htmlBody.includes('¥4,000'));
    assert.ok(sentArgs.htmlBody.includes('-¥1,000 (-20.0%)'));
    assert.ok(sentArgs.htmlBody.includes('37.5%'));
    assert.ok(sentArgs.htmlBody.includes('62.5%'));
    assert.ok(sentArgs.htmlBody.includes('文具店B'));
    assert.ok(sentArgs.htmlBody.includes('スーパーA'));
    assert.ok(sentArgs.htmlBody.includes('重複の疑い行 1件を含む'));
    assert.ok(sentArgs.body.includes('-¥1,000 (-20.0%)'));
    assert.ok(sentArgs.body.includes('※ 重複の疑い行 1件を含む'));

    const allLogs = logs.join('\n') + '\n' + warnings.join('\n');
    assert.ok(!allLogs.includes(email));
  });

  it('MailApp.sendEmail例外時は再送出せず警告を記録する', () => {
    let sendCalls = 0;
    const rows = [
      ['2026/11/01', '家計', '店A', 1000, '現金', '品目', 'f.pdf', '2026/11/01 10:00:00', ''],
    ];
    const { exports, warnings } = createReportContext({
      ConfigService: {
        getNotificationEmail: () => 'secret@example.com',
        getReceiptFolderId: () => 'folder-id',
        getExcelFileName: () => '家計簿.xlsx',
      },
      ExcelService: {
        readReceiptRows: () => ({ exists: true, rows, fileUrl: 'https://example.com/file.xlsx' }),
      },
      DriveService: {
        getFolderUrl: () => 'https://drive.google.com/folder',
      },
      MailApp: {
        sendEmail: () => {
          sendCalls += 1;
          throw new Error('送信エラー');
        },
      },
    });

    assert.doesNotThrow(() => {
      exports.ReportService.run('2026/11');
    });
    assert.equal(sendCalls, 1);
    assert.ok(warnings.some((w) => w.includes('メール送信に失敗')));
  });

  it('Main.runMonthlyReportTaskはロック制御付きで引数を渡しsetupTriggers/clearTriggers非干渉である', () => {
    const events = [];
    const createdHandlers = [];
    const deletedHandlers = [];

    const existingTriggers = [
      { getHandlerFunction: () => 'runReceiptBatch' },
      { getHandlerFunction: () => 'runDocumentBatch' },
      { getHandlerFunction: () => 'runMonthlyReportTask' },
    ];

    const { exports } = createReportContext({
      LockService: {
        getScriptLock: () => ({
          tryLock: () => {
            events.push('tryLock');
            return true;
          },
          releaseLock: () => {
            events.push('releaseLock');
          },
        }),
      },
      ScriptApp: {
        newTrigger: (handler) => {
          createdHandlers.push(handler);
          return {
            timeBased: () => ({
              everyDays: () => ({
                atHour: () => ({
                  create: () => {},
                }),
              }),
            }),
          };
        },
        getProjectTriggers: () => existingTriggers,
        deleteTrigger: (trigger) => {
          deletedHandlers.push(trigger.getHandlerFunction());
        },
      },
    });

    exports.ReportService.run = (ym) => {
      events.push(`run:${ym}`);
    };
    exports.runMonthlyReportTask('2026/11');
    assert.deepEqual(events, ['tryLock', 'run:2026/11', 'releaseLock']);

    // 例外発生時も releaseLock が呼ばれる
    events.length = 0;
    exports.ReportService.run = () => {
      events.push('run:throw');
      throw new Error('boom');
    };
    assert.throws(() => exports.runMonthlyReportTask('2026/11'), /boom/);
    assert.deepEqual(events, ['tryLock', 'run:throw', 'releaseLock']);

    // setupTriggers / clearTriggers の対象外であること
    exports.setupTriggers();
    assert.deepEqual(createdHandlers, ['runReceiptBatch', 'runDocumentBatch']);
    assert.deepEqual(deletedHandlers, ['runReceiptBatch', 'runDocumentBatch']);
  });
});
