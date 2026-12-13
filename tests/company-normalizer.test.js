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

function createNormalizerContext(overrides = {}) {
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
  };

  const context = vm.createContext(sandbox);

  const rootDir = path.resolve(__dirname, '..');
  const files = [
    path.join('src', 'Config.js'),
    path.join('src', 'Formatter.js'),
    path.join('src', 'CompanyNormalizer.js'),
    path.join('src', 'NotificationService.js'),
    path.join('src', 'ReportService.js'),
  ];

  for (const relFile of files) {
    const code = fs.readFileSync(path.join(rootDir, relFile), 'utf8');
    vm.runInContext(code, context, { filename: relFile });
  }

  const exports = vm.runInContext(
    '({ CONFIG, ConfigService, Formatter, CompanyNormalizer, NotificationService, ReportService })',
    context
  );

  if (overrides.ConfigService) {
    Object.assign(exports.ConfigService, overrides.ConfigService);
  }

  return { context, exports, logs, warnings };
}

describe('CompanyNormalizer.normalizeByRules', () => {
  it('NFKC正規化で全角英数字・半角カタカナを統一し㈱を(株)に展開してから除去する', () => {
    const { exports } = createNormalizerContext();
    assert.equal(exports.CompanyNormalizer.normalizeByRules('ＡＢＣ１２３'), 'ABC123');
    assert.equal(exports.CompanyNormalizer.normalizeByRules('ｱｲｳｴｵ'), 'アイウエオ');
    // ㈱ → NFKC で (株) に展開されるが、略称除去で削除されてテストのみ残る
    assert.equal(exports.CompanyNormalizer.normalizeByRules('㈱テスト'), 'テスト');
  });

  it('法人格表記を削除し通常の店舗名に含まれる漢字は誤削除しない', () => {
    const { exports } = createNormalizerContext();
    assert.equal(exports.CompanyNormalizer.normalizeByRules('株式会社テスト'), 'テスト');
    assert.equal(exports.CompanyNormalizer.normalizeByRules('有限会社サンプル'), 'サンプル');
    assert.equal(exports.CompanyNormalizer.normalizeByRules('合同会社デモ'), 'デモ');
    assert.equal(exports.CompanyNormalizer.normalizeByRules('(株)商品'), '商品');
    assert.equal(exports.CompanyNormalizer.normalizeByRules('NPO法人活動'), '活動');
    assert.equal(exports.CompanyNormalizer.normalizeByRules('生活協同組合コープ'), 'コープ');
    assert.equal(exports.CompanyNormalizer.normalizeByRules('(公財)日本協会'), '日本協会');
    // リテラル括弧付き略称のみ削除するため、通常語中の「有」「資」「福」「学」「名」等は保持される
    assert.equal(exports.CompanyNormalizer.normalizeByRules('有楽町マルイ'), '有楽町マルイ');
    assert.equal(exports.CompanyNormalizer.normalizeByRules('資生堂'), '資生堂');
    assert.equal(exports.CompanyNormalizer.normalizeByRules('福岡大学'), '福岡大学');
    assert.equal(exports.CompanyNormalizer.normalizeByRules('名古屋駅'), '名古屋駅');
  });

  it('記号・空白・中黒を除去し長音記号と英字大文字小文字を保持する', () => {
    const { exports } = createNormalizerContext();
    assert.equal(exports.CompanyNormalizer.normalizeByRules('テスト・サンプル'), 'テストサンプル');
    assert.equal(exports.CompanyNormalizer.normalizeByRules('テ ス ト'), 'テスト');
    assert.equal(exports.CompanyNormalizer.normalizeByRules('コーヒー'), 'コーヒー');
    assert.equal(exports.CompanyNormalizer.normalizeByRules('ABC-def'), 'ABCdef');
  });

  it('null/undefined/空文字/記号のみの入力で不明を返す', () => {
    const { exports } = createNormalizerContext();
    assert.equal(exports.CompanyNormalizer.normalizeByRules(null), '不明');
    assert.equal(exports.CompanyNormalizer.normalizeByRules(undefined), '不明');
    assert.equal(exports.CompanyNormalizer.normalizeByRules(''), '不明');
    assert.equal(exports.CompanyNormalizer.normalizeByRules('---'), '不明');
    assert.equal(exports.CompanyNormalizer.normalizeByRules('!!!'), '不明');
  });
});

describe('CompanyNormalizer.buildDictionaryMap / normalize / normalizeWithMeta', () => {
  it('辞書の1列目にもルール正規化を適用し大文字小文字を区別せず完全一致照合する', () => {
    const { exports } = createNormalizerContext();
    const rows = [
      ['株式会社テスト', 'テスト株式会社'],
      ['Ａｍａｚｏｎ．ｃｏ．ｊｐ', 'Amazon'],
      ['セブン', 'セブン-\nイレブン'],
      null,
      undefined,
      ['---', '無効行'],
      ['', '空キー'],
    ];
    const map = exports.CompanyNormalizer.buildDictionaryMap(rows);

    assert.equal(map.size, 3);
    assert.equal(map.get('テスト'), 'テスト株式会社');
    assert.equal(map.get('amazoncojp'), 'Amazon');
    assert.equal(map.get('セブン'), 'セブン- イレブン');

    const upperMatch = exports.CompanyNormalizer.normalizeWithMeta('AMAZON.CO.JP', map);
    assert.equal(upperMatch.name, 'Amazon');
    assert.equal(upperMatch.registered, true);

    const lowerMatch = exports.CompanyNormalizer.normalizeWithMeta('amazon co jp', map);
    assert.equal(lowerMatch.name, 'Amazon');
    assert.equal(lowerMatch.registered, true);

    assert.equal(exports.CompanyNormalizer.normalize('テスト', map), 'テスト株式会社');
  });

  it('同一キー重複時は先勝ちで後続を無視し警告ログを出す', () => {
    const { exports, warnings } = createNormalizerContext();
    const rows = [
      ['株式会社テスト', '最初の正規化名'],
      ['テスト', '二番目の正規化名'],
    ];
    const map = exports.CompanyNormalizer.buildDictionaryMap(rows);

    assert.equal(map.get('テスト'), '最初の正規化名');
    assert.ok(warnings.some((w) => w.includes('重複キーを検出しました')));
  });

  it('1パスのみ照合し再照合や無限ループしない', () => {
    const { exports } = createNormalizerContext();
    const rows1 = [
      ['A', 'B'],
      ['B', 'C'],
    ];
    const map1 = exports.CompanyNormalizer.buildDictionaryMap(rows1);
    assert.equal(exports.CompanyNormalizer.normalize('A', map1), 'B');

    const rows2 = [
      ['A', 'B'],
      ['B', 'A'],
    ];
    const map2 = exports.CompanyNormalizer.buildDictionaryMap(rows2);
    assert.equal(exports.CompanyNormalizer.normalize('A', map2), 'B');
  });

  it('未登録店舗ではregistered: falseでruleNormalizedと同じ名前を返す', () => {
    const { exports } = createNormalizerContext();
    const rows = [['株式会社テスト', 'テスト']];
    const map = exports.CompanyNormalizer.buildDictionaryMap(rows);

    const result = exports.CompanyNormalizer.normalizeWithMeta('サンプル', map);
    assert.equal(result.name, 'サンプル');
    assert.equal(result.ruleNormalized, 'サンプル');
    assert.equal(result.registered, false);
  });
});

describe('CompanyNormalizer.loadCompanyDictionary / ReportService.run() 統合', () => {
  it('辞書ファイル不在時はルール正規化のみで動作し情報ログ1回だけ出す', () => {
    const { exports, logs } = createNormalizerContext({
      ExcelService: {
        readSheetRows: () => ({ exists: false, fileUrl: '', sheetName: '', rows: [] }),
      },
    });

    const result = exports.CompanyNormalizer.loadCompanyDictionary('dummy-folder-id');
    assert.equal(result.exists, false);
    assert.equal(result.map.size, 0);
    assert.ok(logs.some((l) => l.includes('名寄せ辞書ファイル') && l.includes('見つからない')));
    assert.ok(!logs.some((l) => l.includes('未登録の店舗')));
  });

  it('辞書ファイル存在時はReportService.run()で正規化名が使用され未登録一覧がログ出力される', () => {
    const sentEmails = [];
    const { exports, logs } = createNormalizerContext({
      PropertiesService: {
        getScriptProperties: () => ({
          getProperty: (key) => {
            if (key === 'NOTIFICATION_EMAIL') return 'test@example.com';
            if (key === 'RECEIPT_FOLDER_ID') return 'dummy-folder-id';
            return null; // Return null for unset properties to use defaults
          },
        }),
      },
      ExcelService: {
        readSheetRows: (folderId, fileName) => {
          if (fileName.includes('名寄せ辞書')) {
            return {
              exists: true,
              fileUrl: 'https://example.com/dict.xlsx',
              sheetName: '店舗名',
              rows: [
                ['株式会社テスト', 'テスト'],
                ['サンプル', 'サンプル株式会社'],
              ],
            };
          }
          return { exists: false, fileUrl: '', sheetName: '', rows: [] };
        },
        readReceiptRows: () => {
          return {
            exists: true,
            fileUrl: 'https://example.com/receipts.xlsx',
            sheetName: 'レシート記録',
            rows: [
              [
                '2026/12/01',
                '家計',
                '株式会社テスト',
                1000,
                'クレジットカード',
                '品目A',
                'file1.pdf',
                '2026/12/01 10:00:00',
                '',
              ],
              [
                '2026/12/02',
                '家計',
                'サンプル商店',
                2000,
                '現金',
                '品目B',
                'file2.pdf',
                '2026/12/02 11:00:00',
                '',
              ],
              [
                '2026/12/03',
                '家計',
                '株式会社サンプル商店',
                1500,
                '現金',
                '品目C',
                'file3.pdf',
                '2026/12/03 12:00:00',
                '',
              ],
            ],
          };
        },
      },
      DriveService: {
        getFolderUrl: () => 'https://drive.google.com/drive/folders/dummy-folder-id',
      },
      MailApp: {
        sendEmail: (opts) => sentEmails.push(opts),
      },
    });

    // 対象年月を明示指定（テスト時は現在月ではなく過去月のデータを想定）
    exports.ReportService.run('2026/12');

    assert.equal(sentEmails.length, 1);
    assert.ok(logs.some((l) => l.includes('名寄せ辞書を読み込みました')));
    const unregisteredLogs = logs.filter((l) => l.includes('名寄せ辞書未登録の店舗'));
    assert.equal(unregisteredLogs.length, 1);
    // 重複除去された「サンプル商店」のみ1回含まれる
    assert.equal(unregisteredLogs[0].split('サンプル商店').length - 1, 1);

    const { htmlBody, body } = sentEmails[0];
    assert.ok(htmlBody.includes('テスト'));
    assert.ok(body.includes('テスト'));
    assert.ok(!htmlBody.includes('株式会社テスト'));
    assert.ok(!body.includes('株式会社テスト'));
    assert.ok(!htmlBody.includes('未登録'));
    assert.ok(!body.includes('未登録'));
  });

  it('ExcelService.readSheetRows例外時は警告のみで中断せずルール正規化でレポート送信完了', () => {
    const sentEmails = [];
    const { exports, warnings } = createNormalizerContext({
      PropertiesService: {
        getScriptProperties: () => ({
          getProperty: (key) => {
            if (key === 'NOTIFICATION_EMAIL') return 'test@example.com';
            if (key === 'RECEIPT_FOLDER_ID') return 'dummy-folder-id';
            return null; // Return null for unset properties to use defaults
          },
        }),
      },
      ExcelService: {
        readSheetRows: (folderId, fileName) => {
          if (fileName.includes('名寄せ辞書')) {
            throw new Error('Dictionary file read error');
          }
          return { exists: false, fileUrl: '', sheetName: '', rows: [] };
        },
        readReceiptRows: () => {
          return {
            exists: true,
            fileUrl: 'https://example.com/receipts.xlsx',
            sheetName: 'レシート記録',
            rows: [
              [
                '2026/12/01',
                '家計',
                '株式会社テスト',
                1000,
                'クレジットカード',
                '品目A',
                'file1.pdf',
                '2026/12/01 10:00:00',
                '',
              ],
            ],
          };
        },
      },
      DriveService: {
        getFolderUrl: () => 'https://drive.google.com/drive/folders/dummy-folder-id',
      },
      MailApp: {
        sendEmail: (opts) => sentEmails.push(opts),
      },
    });

    // 対象年月を明示指定
    exports.ReportService.run('2026/12');

    assert.equal(sentEmails.length, 1);
    assert.ok(warnings.some((w) => w.includes('名寄せ辞書の読み込みに失敗しました')));
  });
});

function createExcelReadContext({ file, sheetsByName, firstSheet, onSheetOpen } = {}) {
  const removedIds = [];
  let copyCalls = 0;

  const sandbox = {
    console: { log: () => {}, warn: () => {}, error: () => {} },
    Utilities: { formatDate: formatDateInTimeZone },
    DriveService: {
      findFileByNameInFolder: () => file || null,
    },
    Drive: {
      Files: {
        copy: () => {
          copyCalls += 1;
          return { id: 'tmp-sheet-id' };
        },
        remove: (id) => removedIds.push(id),
      },
    },
    SpreadsheetApp: {
      openById: (id) => {
        if (onSheetOpen) onSheetOpen(id);
        return {
          getSheetByName: (name) => (sheetsByName && sheetsByName[name]) || null,
          getSheets: () => (firstSheet ? [firstSheet] : []),
        };
      },
    },
  };

  const context = vm.createContext(sandbox);
  const rootDir = path.resolve(__dirname, '..');
  for (const relFile of ['Config.js', 'Formatter.js', 'ExcelService.js']) {
    const code = fs.readFileSync(path.join(rootDir, 'src', relFile), 'utf8');
    vm.runInContext(code, context, { filename: relFile });
  }

  return {
    ExcelService: vm.runInContext('ExcelService', context),
    removedIds,
    getCopyCalls: () => copyCalls,
  };
}

describe('ExcelService.readSheetRows', () => {
  it('ファイル不在時はexists: falseを返し一時コピーを作成しない', () => {
    const { ExcelService, getCopyCalls } = createExcelReadContext({ file: null });
    const res = ExcelService.readSheetRows('folder-1', 'dict.xlsx', '店舗名', {
      fallbackToFirstSheet: true,
    });
    assert.deepEqual(JSON.parse(JSON.stringify(res)), {
      exists: false,
      fileUrl: '',
      sheetName: '',
      rows: [],
    });
    assert.equal(getCopyCalls(), 0);
  });

  it('対象シート存在時は2行目以降を表示文字列で読み取り一時シートを削除する', () => {
    const sheet = {
      getName: () => '店舗名',
      getLastRow: () => 3,
      getLastColumn: () => 2,
      getRange: (r, c, nr, nc) => {
        assert.deepEqual([r, c, nr, nc], [2, 1, 2, 2]);
        return {
          getDisplayValues: () => [
            ['株式会社A', 'A社'],
            ['Ｂ商店', 'B商店'],
          ],
        };
      },
    };
    const { ExcelService, removedIds } = createExcelReadContext({
      file: { getId: () => 'dict-id', getUrl: () => 'https://example.com/dict' },
      sheetsByName: { 店舗名: sheet },
    });

    const res = ExcelService.readSheetRows('folder-1', 'dict.xlsx', '店舗名', {
      fallbackToFirstSheet: true,
    });
    assert.deepEqual(JSON.parse(JSON.stringify(res)), {
      exists: true,
      fileUrl: 'https://example.com/dict',
      sheetName: '店舗名',
      rows: [
        ['株式会社A', 'A社'],
        ['Ｂ商店', 'B商店'],
      ],
    });
    assert.deepEqual(removedIds, ['tmp-sheet-id']);
  });

  it('対象シート不在時にfallbackToFirstSheet: trueなら先頭シートを読み取る', () => {
    const sheet1 = {
      getName: () => 'Sheet1',
      getLastRow: () => 2,
      getLastColumn: () => 2,
      getRange: () => ({ getDisplayValues: () => [['旧名', '新名']] }),
    };
    const { ExcelService, removedIds } = createExcelReadContext({
      file: { getId: () => 'dict-id', getUrl: () => 'https://example.com/dict' },
      sheetsByName: {},
      firstSheet: sheet1,
    });

    const res = ExcelService.readSheetRows('folder-1', 'dict.xlsx', '店舗名', {
      fallbackToFirstSheet: true,
    });
    assert.equal(res.sheetName, 'Sheet1');
    assert.deepEqual(res.rows, [['旧名', '新名']]);
    assert.deepEqual(removedIds, ['tmp-sheet-id']);
  });

  it('読み取り例外時もfinallyで一時シートを削除してエラーを再送出する', () => {
    const { ExcelService, removedIds } = createExcelReadContext({
      file: { getId: () => 'dict-id', getUrl: () => 'https://example.com/dict' },
      onSheetOpen: () => {
        throw new Error('broken xlsx');
      },
    });

    assert.throws(
      () => ExcelService.readSheetRows('folder-1', 'dict.xlsx', '店舗名'),
      /broken xlsx/
    );
    assert.deepEqual(removedIds, ['tmp-sheet-id']);
  });
});
