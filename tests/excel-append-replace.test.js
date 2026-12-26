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

/** 既存 .xlsx がある経路の ExcelService を組み立てる。 */
function setup(existingRows, { headers = HEADERS } = {}) {
  const sheet = createFakeSheet([headers, ...existingRows], headers.length);
  const updatedIds = [];
  const removedIds = [];
  const blob = {
    setContentType: () => blob,
    setName: () => blob,
  };

  const loaded = loadGasModules(['Config', 'Formatter', 'ExcelService'], {
    sandbox: {
      DriveService: {
        findFileByNameInFolder: () => ({ getId: () => 'excel-id' }),
        listFilesInFolder: () => [],
        trashFile: () => {},
      },
      Drive: {
        Files: {
          copy: (resource) => ({ id: resource.mimeType ? 'tmp-id' : 'backup-id' }),
          update: (_, id) => updatedIds.push(id),
          remove: (id) => removedIds.push(id),
        },
      },
      SpreadsheetApp: {
        openById: () => ({
          getSpreadsheetTimeZone: () => 'Asia/Tokyo',
          setSpreadsheetTimeZone: () => {},
          getSheetByName: () => sheet,
        }),
        flush: () => {},
      },
      UrlFetchApp: {
        fetch: () => ({ getResponseCode: () => 200, getBlob: () => blob }),
      },
      ScriptApp: { getOAuthToken: () => 'token' },
    },
    configService: { getBackupFolderId: () => 'backup-folder' },
  });

  const append = (rows, rescanTargets) => {
    const result = loaded.exports.ExcelService.appendReceiptRows(
      'folder-id',
      'receipts.xlsx',
      rows,
      rescanTargets
    );
    assert.deepEqual(updatedIds, ['excel-id']);
    assert.deepEqual(removedIds, ['tmp-id']);
    // vm 内オブジェクトはプロトタイプが異なるため、比較用に複製する
    return { ...result };
  };

  return { sheet, append, warnings: loaded.warnings };
}

const warningColumn = (sheet) => sheet.data.slice(1).map((row) => row[8]);
const fileNames = (sheet) => sheet.data.slice(1).map((row) => row[6]);

describe('ExcelService.appendReceiptRows の追記と差し替え', () => {
  it('通常の行は末尾へ追記する', () => {
    const { sheet, append } = setup([receiptRow('A店', 100, 'a.pdf')]);

    const result = append([receiptRow('B店', 200, 'b.pdf')]);

    assert.deepEqual(result, { appendedCount: 1, replacedCount: 0, duplicateWarningCount: 0 });
    assert.deepEqual(fileNames(sheet), ['a.pdf', 'b.pdf']);
    assert.deepEqual(warningColumn(sheet), ['', '']);
  });

  it('差し替えのみの場合は行数を増やさず異常行を上書きする', () => {
    const { sheet, append } = setup([
      receiptRow('A店', 0, 'a.pdf', '要確認:金額0円'),
      receiptRow('B店', 200, 'b.pdf'),
    ]);

    const result = append([receiptRow('A店', 500, 'a2.pdf')], ['a.pdf']);

    assert.deepEqual(result, { appendedCount: 0, replacedCount: 1, duplicateWarningCount: 0 });
    assert.deepEqual(fileNames(sheet), ['a2.pdf', 'b.pdf']);
    assert.equal(sheet.data[1][3], 500);
    assert.deepEqual(warningColumn(sheet), ['', '']);
  });

  it('上書きと末尾追記が混在しても正しい行へ書き込む', () => {
    const { sheet, append } = setup([
      receiptRow('A店', 100, 'a.pdf'),
      receiptRow('B店', 0, 'b.pdf'),
    ]);

    const result = append(
      [receiptRow('C店', 300, 'c.pdf'), receiptRow('B店', 200, 'b2.pdf')],
      ['', 'b.jpg']
    );

    assert.deepEqual(result, { appendedCount: 1, replacedCount: 1, duplicateWarningCount: 0 });
    assert.deepEqual(fileNames(sheet), ['a.pdf', 'b2.pdf', 'c.pdf']);
  });

  it('上書き対象行自身とは重複せず、別の既存行と一致すれば警告する', () => {
    const self = setup([receiptRow('A店', 500, 'a.pdf', '要確認:下端切れ疑い')]);
    const selfResult = self.append([receiptRow('A店', 500, 'a2.pdf')], ['a.pdf']);
    assert.equal(selfResult.duplicateWarningCount, 0);
    assert.deepEqual(warningColumn(self.sheet), ['']);

    const other = setup([
      receiptRow('A店', 0, 'a.pdf', '要確認:金額0円'),
      receiptRow('B店', 200, 'b.pdf'),
    ]);
    const otherResult = other.append([receiptRow('B店', 200, 'b2.pdf')], ['a.pdf']);
    assert.equal(otherResult.duplicateWarningCount, 1);
    assert.deepEqual(warningColumn(other.sheet), ['⚠️', '']);
  });

  it('差し替え対象が見つからなければ追記し「差替え対象なし」を付ける', () => {
    const { sheet, append, warnings } = setup([receiptRow('A店', 100, 'a.pdf')]);

    const result = append(
      [
        receiptRow('B店', 200, 'b.pdf', '要確認:下端切れ疑い'),
        receiptRow('A店', 100, 'a2.pdf'),
        receiptRow('C店', 300, 'c.pdf'),
      ],
      ['missing.pdf', 'a.pdf', '.pdf']
    );

    assert.deepEqual(result, { appendedCount: 3, replacedCount: 0, duplicateWarningCount: 1 });
    assert.deepEqual(fileNames(sheet), ['a.pdf', 'b.pdf', 'a2.pdf', 'c.pdf']);
    assert.deepEqual(warningColumn(sheet), [
      '',
      '要確認:下端切れ疑い・差替え対象なし',
      '⚠️ 要確認:差替え対象なし',
      '要確認:差替え対象なし',
    ]);
    assert.ok(warnings.some((message) => message.includes('"missing.pdf"')));
  });

  it('旧8列シートはヘッダーを補完して追記と差し替えを行う', () => {
    const { sheet, append } = setup([receiptRow('A店', 0, 'a.pdf').slice(0, 8)], {
      headers: HEADERS.slice(0, 8),
    });

    const result = append(
      [receiptRow('A店', 500, 'a2.pdf'), receiptRow('B店', 0, 'b.pdf', '要確認:金額0円')],
      ['a.pdf', '']
    );

    assert.deepEqual(result, { appendedCount: 1, replacedCount: 1, duplicateWarningCount: 0 });
    assert.equal(sheet.data[0][8], '警告');
    assert.deepEqual(fileNames(sheet), ['a2.pdf', 'b.pdf']);
    assert.deepEqual(warningColumn(sheet), ['', '要確認:金額0円']);
  });
});
