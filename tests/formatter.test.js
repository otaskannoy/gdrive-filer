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
  it('全角数字を半角数字に変換する', () => {
    assert.equal(Formatter.toHalfWidthDigits('０１２３４５６７８９'), '0123456789');
  });

  it('英字・記号・全角漢字が混在していても半角数字のみ変換する', () => {
    assert.equal(Formatter.toHalfWidthDigits('ＡＢＣ123!@#漢字４５６'), 'ＡＢＣ123!@#漢字456');
  });

  it('null / undefined / 空文字は空文字を返す', () => {
    assert.equal(Formatter.toHalfWidthDigits(null), '');
    assert.equal(Formatter.toHalfWidthDigits(undefined), '');
    assert.equal(Formatter.toHalfWidthDigits(''), '');
  });
});

describe('Formatter.normalizeDateYyyyMmDd', () => {
  it('8桁・スラッシュ区切り・全角年月日を8桁に正規化する', () => {
    assert.equal(Formatter.normalizeDateYyyyMmDd('20261205'), '20261205');
    assert.equal(Formatter.normalizeDateYyyyMmDd('2026/1/5'), '20260105');
    assert.equal(Formatter.normalizeDateYyyyMmDd('２０２６年２月３日'), '20260203');
  });

  it('うるう年は有効、平年の2月29日は00000000を返す', () => {
    assert.equal(Formatter.normalizeDateYyyyMmDd('20240229'), '20240229');
    assert.equal(Formatter.normalizeDateYyyyMmDd('20230229'), '00000000');
  });

  it('範囲外年・00000000・空文字・不正文字列は00000000を返す', () => {
    assert.equal(Formatter.normalizeDateYyyyMmDd('18991231'), '00000000');
    assert.equal(Formatter.normalizeDateYyyyMmDd('21010101'), '00000000');
    assert.equal(Formatter.normalizeDateYyyyMmDd('00000000'), '00000000');
    assert.equal(Formatter.normalizeDateYyyyMmDd(''), '00000000');
    assert.equal(Formatter.normalizeDateYyyyMmDd('不正文字列'), '00000000');
  });
});

describe('Formatter.formatDateSlash', () => {
  it('YYYYMMDD を YYYY/MM/DD に変換する', () => {
    assert.equal(Formatter.formatDateSlash('20261205'), '2026/12/05');
  });

  it('00000000・空文字・不正文字列は「不明」を返す', () => {
    assert.equal(Formatter.formatDateSlash('00000000'), '不明');
    assert.equal(Formatter.formatDateSlash(''), '不明');
    assert.equal(Formatter.formatDateSlash('2026125'), '不明');
  });
});

describe('Formatter.sanitizeCompanyName / Formatter.sanitizeDocumentTitle', () => {
  it('ファイル名禁止文字と半角ハイフンを除去し、長音記号は保持する', () => {
    assert.equal(Formatter.sanitizeCompanyName('ア<バ>コ:ト\\ス*タ?ー"ト|'), 'アバコトスタート');
    assert.equal(Formatter.sanitizeCompanyName('スーパーマーケット-コーヒー-'), 'スーパーマーケットコーヒー');
    assert.equal(Formatter.sanitizeDocumentTitle('コーヒー明細書-2026'), 'コーヒー明細書2026');
  });

  it('最大文字数制限と末尾ドット・空白のトリムを行う', () => {
    const longCompanyName = 'ア'.repeat(60);
    assert.equal(Formatter.sanitizeCompanyName(longCompanyName).length, 50);
    assert.equal(Formatter.sanitizeCompanyName('会社名   '), '会社名');
    assert.equal(Formatter.sanitizeCompanyName('会社名...'), '会社名');

    const longTitle = '明'.repeat(40);
    assert.equal(Formatter.sanitizeDocumentTitle(longTitle).length, 30);
    assert.equal(Formatter.sanitizeDocumentTitle('住民票 . '), '住民票');
  });

  it('空文字 / null / 禁止文字のみの場合は「不明」を返す', () => {
    assert.equal(Formatter.sanitizeCompanyName(''), '不明');
    assert.equal(Formatter.sanitizeCompanyName(null), '不明');
    assert.equal(Formatter.sanitizeCompanyName('\\/:*?"<>|-'), '不明');
    assert.equal(Formatter.sanitizeDocumentTitle(''), '不明');
    assert.equal(Formatter.sanitizeDocumentTitle(undefined), '不明');
    assert.equal(Formatter.sanitizeDocumentTitle('---'), '不明');
  });
});
