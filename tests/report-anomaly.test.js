'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { loadGasModules } = require('./helpers/load-gas');

function createContext(overrides = {}) {
  return loadGasModules(
    ['Config', 'Formatter', 'CompanyNormalizer', 'NotificationService', 'ReportService'],
    {
      sandbox: {
        DriveService: overrides.DriveService || {
          getFolderUrl: () => 'https://drive.google.com/drive/folders/abc',
        },
        ExcelService: overrides.ExcelService || {},
        MailApp: overrides.MailApp || {},
      },
      configService: overrides.configService,
    }
  ).exports;
}

function createItem(overrides = {}) {
  return {
    date: '2026/12/20',
    category: '家計',
    companyName: 'A店',
    amount: 1000,
    paymentMethod: '現金',
    warning: '',
    mainItems: '食料品',
    ...overrides,
  };
}

const ANOMALY_NOTE =
  '※ スキャン異常（要確認） 2件 / 0円レシート 1件（全額ポイント払いを除く）を含む';

function assertNoteOrder(body) {
  const totalIndex = body.indexOf('合計金額:');
  const noteIndex = body.indexOf(ANOMALY_NOTE);
  const duplicateIndex = body.indexOf('※ 重複の疑い行');

  assert.ok(totalIndex >= 0, '合計金額が出力される');
  assert.ok(noteIndex > totalIndex, '異常注記は合計金額の後');
  assert.ok(duplicateIndex > noteIndex, '異常注記は重複注記の前');
}

describe('ReportService スキャン異常の月次集計', () => {
  it('重複件数と異常件数を別々に集計し、両方持つ行は両方に数える', () => {
    const app = createContext();

    const summary = app.ReportService.buildMonthlySummary_(
      [
        createItem(),
        createItem({ warning: '⚠️' }),
        createItem({ warning: '要確認:下端切れ疑い' }),
        createItem({ warning: '要確認:合計欄なし' }),
        createItem({ warning: '⚠️ 要確認:金額0円', amount: 0 }),
      ],
      [],
      new Map()
    );

    assert.equal(summary.warningCount, 2);
    assert.equal(summary.anomalyCount, 3);
  });

  it('zeroAmountCountは全額ポイント払いを除き、未差引と通常の0円行を含める', () => {
    const app = createContext();

    const summary = app.ReportService.buildMonthlySummary_(
      [
        createItem({ amount: 0, mainItems: '食料品（ポイント1000円利用）' }),
        createItem({ amount: 0, mainItems: '食料品（ポイント1000円利用・未差引）' }),
        createItem({ amount: 0 }),
        createItem(),
      ],
      [],
      new Map()
    );

    assert.equal(summary.zeroAmountCount, 2);
  });

  it('buildAnomalyNote_は件数の組み合わせに応じた注記を返す', () => {
    const app = createContext();
    const note = (anomalyCount, zeroAmountCount) =>
      app.ReportService.buildAnomalyNote_({ anomalyCount, zeroAmountCount });

    assert.equal(note(2, 0), '※ スキャン異常（要確認） 2件を含む');
    assert.equal(note(0, 1), '※ 0円レシート 1件（全額ポイント払いを除く）を含む');
    assert.equal(note(2, 1), ANOMALY_NOTE);
    assert.equal(note(0, 0), '');
  });

  it('HTML・テキストとも異常注記は合計金額の後、重複注記の前に出力される', () => {
    const app = createContext();
    const summary = app.ReportService.buildMonthlySummary_(
      [
        createItem({ warning: '⚠️' }),
        createItem({ warning: '要確認:下端切れ疑い' }),
        createItem({ warning: '要確認:金額0円', amount: 0 }),
      ],
      [],
      new Map()
    );
    const args = ['2026/12', '2026/11', summary, 'receipts.xlsx', '', ''];

    const html = app.ReportService.buildHtmlBody_(...args);
    const text = app.ReportService.buildTextBody_(...args);

    assertNoteOrder(html);
    assertNoteOrder(text);
    assert.match(
      html,
      /<p style="[^"]*color:#b91c1c;font-weight:bold;[^"]*">※ スキャン異常（要確認）/
    );
  });

  it('runは異常ありでも件名を変えず、HTML・テキスト本文に異常注記を含める', () => {
    const sent = [];
    const app = createContext({
      configService: {
        getNotificationEmail: () => 'test@example.com',
        getReceiptFolderId: () => 'folder-id',
        getExcelFileName: () => 'receipts.xlsx',
      },
      ExcelService: {
        readReceiptRows: () => ({
          exists: true,
          fileUrl: 'https://drive.google.com/file/d/xyz',
          rows: [
            [
              '2026/12/20',
              '家計',
              'A店',
              0,
              '現金',
              '食料品',
              '20261220-A店-0円.pdf',
              '2026/12/20 12:00:00',
              '要確認:金額0円',
            ],
            [
              '2026/12/21',
              '家計',
              'B店',
              1500,
              '現金',
              '日用品',
              '20261221-B店-1500円.pdf',
              '2026/12/21 12:00:00',
              '要確認:下端切れ疑い',
            ],
          ],
        }),
      },
      MailApp: { sendEmail: (message) => sent.push(message) },
    });
    Object.assign(app.CompanyNormalizer, {
      loadCompanyDictionary: () => ({ exists: false, map: new Map() }),
    });

    app.ReportService.run('2026/12');

    assert.equal(sent.length, 1);
    assert.equal(sent[0].subject, '[gdrive-filer] 月次レシートレポート: 2026/12 (2件 / ¥1,500)');
    assert.ok(sent[0].htmlBody.includes(ANOMALY_NOTE));
    assert.ok(sent[0].body.includes(ANOMALY_NOTE));
  });
});
