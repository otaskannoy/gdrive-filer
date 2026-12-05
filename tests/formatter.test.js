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
  if (format === 'yyyy/MM/dd HH:mm:ss') {
    return `${ymd} ${map.hour}:${map.minute}:${map.second}`;
  }
  throw new Error(`Unsupported mock format: ${format}`);
}

function loadFormatter() {
  const rootDir = path.resolve(__dirname, '..');
  const configCode = fs.readFileSync(path.join(rootDir, 'src', 'Config.js'), 'utf8');
  const formatterCode = fs.readFileSync(path.join(rootDir, 'src', 'Formatter.js'), 'utf8');

  const context = vm.createContext({
    Utilities: {
      formatDate: formatDateInTimeZone,
    },
  });

  vm.runInContext(configCode, context, { filename: 'src/Config.js' });
  vm.runInContext(formatterCode, context, { filename: 'src/Formatter.js' });

  return vm.runInContext('({ CONFIG, Formatter, VmDate: Date })', context);
}

const { Formatter } = loadFormatter();

describe('Formatter.isAlreadyRenamed', () => {
  it('3セグメントのレシート形式をリネーム済みと判定する', () => {
    assert.equal(Formatter.isAlreadyRenamed('20261205-セブンイレブン-540.pdf'), true);
    assert.equal(Formatter.isAlreadyRenamed('20261205-コーヒーショップ-1200_1.jpg'), true);
  });

  it('4セグメントの書類形式と大文字拡張子・jpegをリネーム済みと判定する', () => {
    assert.equal(Formatter.isAlreadyRenamed('20261205-市役所-0-住民票.PDF'), true);
    assert.equal(Formatter.isAlreadyRenamed('20261205-電力会社-4500-請求書_2.jpeg'), true);
    assert.equal(Formatter.isAlreadyRenamed('20261205-駐車場-800.JPG'), true);
  });

  it('未処理ファイル名を未リネームと判定する', () => {
    assert.equal(Formatter.isAlreadyRenamed('scan_0001.pdf'), false);
    assert.equal(Formatter.isAlreadyRenamed('20261205-store.pdf'), false);
    assert.equal(Formatter.isAlreadyRenamed('20261205-store-abc.pdf'), false);
    assert.equal(Formatter.isAlreadyRenamed('20261205-store-100.png'), false);
  });
});

describe('Formatter.extractExtension', () => {
  it('元の拡張子と大文字小文字を維持して抽出する', () => {
    assert.equal(Formatter.extractExtension('receipt.pdf', 'application/pdf'), '.pdf');
    assert.equal(Formatter.extractExtension('SCAN_01.PDF', 'application/pdf'), '.PDF');
    assert.equal(Formatter.extractExtension('photo.JPG', 'image/jpeg'), '.JPG');
    assert.equal(Formatter.extractExtension('photo.jpeg', 'image/jpeg'), '.jpeg');
  });

  it('拡張子がない場合はMIMEタイプから補完する', () => {
    assert.equal(Formatter.extractExtension('no_ext_file', 'application/pdf'), '.pdf');
    assert.equal(Formatter.extractExtension('no_ext_file', 'image/jpeg'), '.jpg');
    assert.equal(Formatter.extractExtension('', 'image/jpeg'), '.jpg');
  });
});

describe('Formatter.toHalfWidthDigits', () => {
  const { Formatter } = loadFormatter();

  it('全角数字を半角数字に変換する', () => {
    assert.equal(Formatter.toHalfWidthDigits('０１２３４５６７８９'), '0123456789');
  });

  it('英字・記号・漢字が混在していても半角数字のみ変換する', () => {
    assert.equal(Formatter.toHalfWidthDigits('ＡＢＣ１２３＃！'), 'ＡＢＣ123＃！');
  });

  it('null / undefined / 空文字列は空文字列を返す', () => {
    assert.equal(Formatter.toHalfWidthDigits(null), '');
    assert.equal(Formatter.toHalfWidthDigits(undefined), '');
    assert.equal(Formatter.toHalfWidthDigits(''), '');
  });
});

describe('Formatter.normalizeDateYyyyMmDd', () => {
  const { Formatter } = loadFormatter();

  it('コンパクト形式 (YYYYMMDD) をそのまま返す', () => {
    assert.equal(Formatter.normalizeDateYyyyMmDd('20261205'), '20261205');
  });

  it('区切り文字付き (YYYY/M/D) を正規化する', () => {
    assert.equal(Formatter.normalizeDateYyyyMmDd('2026/1/5'), '20260105');
  });

  it('全角数字の年月日を8桁に正規化する', () => {
    assert.equal(Formatter.normalizeDateYyyyMmDd('２０２６年１２月５日'), '20261205');
  });

  it('うるう年 (2/29) は有効として扱う', () => {
    assert.equal(Formatter.normalizeDateYyyyMmDd('20240229'), '20240229');
  });

  it('非うるう年の 2/29 は無効として 00000000 を返す', () => {
    assert.equal(Formatter.normalizeDateYyyyMmDd('20230229'), '00000000');
  });

  it('範囲外の日付・不正値は 00000000 を返す', () => {
    assert.equal(Formatter.normalizeDateYyyyMmDd('18991231'), '00000000'); // year < 1900
    assert.equal(Formatter.normalizeDateYyyyMmDd('21010101'), '00000000'); // year > 2100
    assert.equal(Formatter.normalizeDateYyyyMmDd('20261301'), '00000000'); // month > 12
    assert.equal(Formatter.normalizeDateYyyyMmDd('20261232'), '00000000'); // day > 31
    assert.equal(Formatter.normalizeDateYyyyMmDd('00000000'), '00000000');
    assert.equal(Formatter.normalizeDateYyyyMmDd(''), '00000000');
    assert.equal(Formatter.normalizeDateYyyyMmDd('invalid'), '00000000');
  });
});

describe('Formatter.formatDateSlash', () => {
  const { Formatter } = loadFormatter();

  it('YYYYMMDD を YYYY/MM/DD 形式に変換する', () => {
    assert.equal(Formatter.formatDateSlash('20261205'), '2026/12/05');
  });

  it('不正な日付は「不明」を返す', () => {
    assert.equal(Formatter.formatDateSlash('00000000'), '不明');
    assert.equal(Formatter.formatDateSlash(''), '不明');
    assert.equal(Formatter.formatDateSlash('invalid'), '不明');
  });
});

describe('Formatter.sanitizeCompanyName / sanitizeDocumentTitle', () => {
  const { Formatter } = loadFormatter();

  it('禁止文字とハイフンを除去する', () => {
    assert.equal(Formatter.sanitizeCompanyName('A\\B/C:D*E?F"G<H>I|J-K'), 'ABCDEFGHIJK');
  });

  it('長音記号 (U+30FC) は保持する', () => {
    assert.equal(Formatter.sanitizeCompanyName('コーヒー'), 'コーヒー');
  });

  it('会社名は最大50文字に切り詰め、末尾のドット・空白を除去する', () => {
    const longName = 'あ'.repeat(60);
    const result = Formatter.sanitizeCompanyName(longName);
    assert.equal(result.length, 50);

    const withTrailingDot = 'テスト会社...';
    assert.equal(Formatter.sanitizeCompanyName(withTrailingDot), 'テスト会社');
  });

  it('書類タイトルは最大30文字に切り詰め、末尾のドット・空白を除去する', () => {
    const longTitle = '請'.repeat(40);
    const result = Formatter.sanitizeDocumentTitle(longTitle);
    assert.equal(result.length, 30);

    const withTrailingSpace = '請求書   ';
    assert.equal(Formatter.sanitizeDocumentTitle(withTrailingSpace), '請求書');
  });

  it('空文字列・null・禁止文字のみの場合は「不明」を返す', () => {
    assert.equal(Formatter.sanitizeCompanyName(''), '不明');
    assert.equal(Formatter.sanitizeCompanyName(null), '不明');
    assert.equal(Formatter.sanitizeCompanyName('---'), '不明');

    assert.equal(Formatter.sanitizeDocumentTitle(''), '不明');
    assert.equal(Formatter.sanitizeDocumentTitle(null), '不明');
    assert.equal(Formatter.sanitizeDocumentTitle('///'), '不明');
  });
});
