'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { loadGasModules } = require('./helpers/load-gas');

const HEADERS = [
  '日付',
  '区分(家計/事業用)',
  '店舗・会社名',
  '税込金額',
  '決済手段',
  '主な品目',
  'ファイル名',
  '記録日時',
  '警告',
];

function receiptRow(company, amount, fileName, warning = '') {
  return [
    '2026/12/20',
    '家計',
    company,
    amount,
    '現金',
    '食品',
    fileName,
    '2026/12/26 10:00:00',
    warning,
  ];
}

/** 2次元配列を保持する擬似シート。GAS と同様に 0 行の getRange は例外にする。 */
function createFakeSheet(initialData, maxColumns) {
  const data = initialData.map((row) => row.slice());
  let columns = maxColumns;

  return {
    data,
    getLastRow: () => data.length,
    getMaxColumns: () => columns,
    insertColumnsAfter: (_, count) => {
      columns += count;
    },
    setFrozenRows: () => {},
    getRange(row, column, numRows = 1, numColumns = 1) {
      assert.ok(numRows >= 1 && numColumns >= 1, 'getRange の行数・列数は1以上');
      assert.ok(column + numColumns - 1 <= columns, '列数の範囲外');
      const read = () =>
        Array.from({ length: numRows }, (_, r) =>
          Array.from({ length: numColumns }, (_, c) => data[row - 1 + r]?.[column - 1 + c] ?? '')
        );
      const range = {
        getValues: read,
        getDisplayValues: () => read().map((values) => values.map(String)),
        getValue: () => read()[0][0],
        setValue: (value) => range.setValues([[value]]),
        setValues: (values) => {
          assert.equal(values.length, numRows);
          values.forEach((rowValues, r) => {
            assert.equal(rowValues.length, numColumns);
            data[row - 1 + r] = data[row - 1 + r] || [];
            rowValues.forEach((value, c) => {
              data[row - 1 + r][column - 1 + c] = value;
            });
          });
        },
        setNumberFormat: () => {},
        setFontWeight: () => {},
      };
      return range;
    },
  };
}

/** テスト用の ExcelService を読み込む。 */
function setup(existingRows, { headers = HEADERS } = {}) {
  const sheet = createFakeSheet([headers, ...existingRows], headers.length);

  const loaded = loadGasModules(['Config', 'Formatter', 'ExcelService'], {
    sandbox: {},
  });

  return { sheet, ExcelService: loaded.exports.ExcelService };
}

describe('ExcelService.findRescanTargetRow_', () => {
  it('要確認:金額0円 付き行は該当行番号を返す（2始まり）', () => {
    const { sheet, ExcelService } = setup([
      receiptRow('A店', 100, 'a.pdf'),
      receiptRow('B店', 0, 'b.pdf', '要確認:金額0円'),
      receiptRow('C店', 200, 'c.pdf'),
    ]);

    const existingRows = sheet.data.slice(1);
    const result = ExcelService.findRescanTargetRow_(existingRows, 'b.pdf');

    assert.equal(result, 3); // 2行目（シートでは3行目）
  });

  it('警告なし・金額0の行は該当行番号を返す', () => {
    const { sheet, ExcelService } = setup([
      receiptRow('A店', 100, 'a.pdf'),
      receiptRow('B店', 0, 'b.pdf', ''),
    ]);

    const existingRows = sheet.data.slice(1);
    const result = ExcelService.findRescanTargetRow_(existingRows, 'b.pdf');

    assert.equal(result, 3); // 2行目（シートでは3行目）
  });

  it('正常行（警告なし・金額1000）は0を返す', () => {
    const { sheet, ExcelService } = setup([receiptRow('A店', 1000, 'a.pdf')]);

    const existingRows = sheet.data.slice(1);
    const result = ExcelService.findRescanTargetRow_(existingRows, 'a.pdf');

    assert.equal(result, 0);
  });

  it('該当なしの場合は0を返す', () => {
    const { sheet, ExcelService } = setup([receiptRow('A店', 100, 'a.pdf')]);

    const existingRows = sheet.data.slice(1);
    const result = ExcelService.findRescanTargetRow_(existingRows, 'notfound.pdf');

    assert.equal(result, 0);
  });

  it('同じファイル名が複数行ある場合は0を返す', () => {
    const { sheet, ExcelService } = setup([
      receiptRow('A店', 100, 'a.pdf'),
      receiptRow('B店', 200, 'a.pdf'),
    ]);

    const existingRows = sheet.data.slice(1);
    const result = ExcelService.findRescanTargetRow_(existingRows, 'a.pdf');

    assert.equal(result, 0);
  });

  it('target が .pdf や空文字で既存行に空ファイル名があっても誤一致しない', () => {
    const { sheet, ExcelService } = setup([
      receiptRow('A店', 100, '', '要確認:金額0円'),
      receiptRow('B店', 200, '.pdf', '要確認:下端切れ疑い'),
    ]);

    const existingRows = sheet.data.slice(1);

    // target が '' の場合は即座に0
    const result2 = ExcelService.findRescanTargetRow_(existingRows, '');
    assert.equal(result2, 0);

    // target 'b.pdf' は stripExtension で 'b' になり、exact match では '.pdf' 行と一致しない
    const result3 = ExcelService.findRescanTargetRow_(existingRows, 'b.pdf');
    assert.equal(result3, 0);
  });

  it('拡張子違い（既存 .pdf, target .jpg）でも該当行番号を返す', () => {
    const { sheet, ExcelService } = setup([
      receiptRow('A店', 100, '20261220-店-0円.pdf', '要確認:金額0円'),
    ]);

    const existingRows = sheet.data.slice(1);
    const result = ExcelService.findRescanTargetRow_(existingRows, '20261220-店-0円.jpg');

    assert.equal(result, 2); // 1行目（シートでは2行目）
  });

  it('NFD / 大文字小文字違いでも該当行番号を返す', () => {
    const { sheet, ExcelService } = setup([
      receiptRow('A店', 100, '20261220-ガスト-0円.PDF', '要確認:金額0円'),
    ]);

    const existingRows = sheet.data.slice(1);
    const target = '20261220-ガスト-0円.pdf'.normalize('NFD');
    const result = ExcelService.findRescanTargetRow_(existingRows, target);

    assert.equal(result, 2); // 1行目（シートでは2行目）
  });
});

describe('ExcelService.planRescanReplacements_', () => {
  it('rescanTargets が空の通常行は rowNumbers が0で警告列はそのまま', () => {
    const { sheet, ExcelService } = setup([receiptRow('A店', 100, 'a.pdf')]);

    const rows = [receiptRow('B店', 200, 'b.pdf')];
    const rescanTargets = [''];

    const result = ExcelService.planRescanReplacements_(sheet, rows, rescanTargets);

    assert.equal(result.rowNumbers[0], 0);
    assert.equal(result.rows[0][8], ''); // 警告列はそのまま
  });

  it('同一対象を指す2件の差し替えは1件目は行番号、2件目は0で差替え対象なしが付与される', () => {
    const { sheet, ExcelService } = setup([receiptRow('A店', 0, 'a.pdf', '要確認:金額0円')]);

    const rows = [receiptRow('A店', 500, 'a2.pdf'), receiptRow('A店', 600, 'a3.pdf')];
    const rescanTargets = ['a.pdf', 'a.pdf'];

    const result = ExcelService.planRescanReplacements_(sheet, rows, rescanTargets);

    assert.equal(result.rowNumbers[0], 2); // 1件目は該当行
    assert.equal(result.rowNumbers[1], 0); // 2件目は末尾追記

    // 2件目の警告列に差替え対象なしが付与される
    const warningCell = result.rows[1][8];
    assert.ok(warningCell.includes('差替え対象なし'));
  });

  it('既に要確認:金額0円を持つ差し替え行が対象未発見のとき、差替え対象なしが追加される', () => {
    const { sheet, ExcelService } = setup([receiptRow('A店', 100, 'a.pdf')]);

    const rows = [receiptRow('B店', 200, 'b.pdf', '要確認:金額0円')];
    const rescanTargets = ['notfound.pdf'];

    const result = ExcelService.planRescanReplacements_(sheet, rows, rescanTargets);

    assert.equal(result.rowNumbers[0], 0); // 対象未発見なので末尾追記

    // 警告列に差替え対象なしが追加される
    const warningCell = result.rows[0][8];
    assert.ok(warningCell.includes('要確認:金額0円'));
    assert.ok(warningCell.includes('差替え対象なし'));
  });
});

describe('ExcelService.applyDuplicateWarnings_', () => {
  it('既存行と重複しかつ入力行が要確認:下端切れ疑いを持つとき、⚠️ と理由が併記される', () => {
    const { ExcelService } = setup([]);

    const rows = [receiptRow('A店', 500, 'a.pdf', '要確認:下端切れ疑い')];

    // 既存行との重複キーを作成
    const existingKeyMap = new Map();

    // Formatter.buildReceiptDuplicateKey を直接使用
    const { exports } = loadGasModules(['Config', 'Formatter']);
    const duplicateKey = exports.Formatter.buildReceiptDuplicateKey('2026/12/20', 'A店', 500);
    existingKeyMap.set(duplicateKey, 2);

    const result = ExcelService.applyDuplicateWarnings_(rows, existingKeyMap);

    assert.equal(result.duplicateWarningCount, 1);
    assert.ok(result.rows[0][8].includes('⚠️'));
    assert.ok(result.rows[0][8].includes('要確認:下端切れ疑い'));
  });

  it('重複せずかつ入力行が要確認:金額0円を持つとき、理由が消えずに残る', () => {
    const { ExcelService } = setup([]);

    const rows = [receiptRow('A店', 500, 'a.pdf', '要確認:金額0円')];

    // 重複しない空のマップ
    const existingKeyMap = new Map();

    const result = ExcelService.applyDuplicateWarnings_(rows, existingKeyMap);

    assert.equal(result.duplicateWarningCount, 0);
    assert.ok(result.rows[0][8].includes('要確認:金額0円'));
    assert.ok(!result.rows[0][8].includes('⚠️'));
  });

  it('同一バッチ内の2行が同じキーで、2行目が異常理由を持つとき、1行目は異常のみ・2行目は⚠️と理由が付く', () => {
    const { ExcelService } = setup([]);

    const rows = [
      receiptRow('A店', 500, 'a.pdf'),
      receiptRow('A店', 500, 'b.pdf', '要確認:下端切れ疑い'),
    ];

    // 既存行との重複なし
    const existingKeyMap = new Map();

    const result = ExcelService.applyDuplicateWarnings_(rows, existingKeyMap);

    assert.equal(result.duplicateWarningCount, 1);

    // 1行目は異常理由のみ（重複警告なし）
    assert.ok(!result.rows[0][8].includes('⚠️'));

    // 2行目は重複警告と異常理由の両方が付く
    assert.ok(result.rows[1][8].includes('⚠️'));
    assert.ok(result.rows[1][8].includes('要確認:下端切れ疑い'));
  });
});

describe('ExcelService.collectExistingDuplicateKeys_', () => {
  it('excludedRowNumbers = new Set([2]) を渡すと2行目のキーが含まれず、3行目のキーは含まれる', () => {
    const { sheet, ExcelService } = setup([
      receiptRow('A店', 100, 'a.pdf'), // シートでは2行目
      receiptRow('B店', 200, 'b.pdf'), // シートでは3行目
    ]);

    const excludedRowNumbers = new Set([2]); // 2行目を除外

    const result = ExcelService.collectExistingDuplicateKeys_(
      sheet,
      'Asia/Tokyo',
      excludedRowNumbers
    );

    // 2行目のキーは含まれない
    assert.equal(result.has('2026/12/20\tA店\t100'), false);

    // 3行目のキーは含まれる
    assert.equal(result.has('2026/12/20\tB店\t200'), true);
    assert.equal(result.get('2026/12/20\tB店\t200'), 3); // シートでは3行目
  });
});
