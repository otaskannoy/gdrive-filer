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

const { Formatter, VmDate } = loadFormatter();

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

  it('円ありレシート形式をリネーム済みと判定する', () => {
    assert.equal(Formatter.isAlreadyRenamed('20261205-セブンイレブン-540円.pdf'), true);
    assert.equal(Formatter.isAlreadyRenamed('20261205-コーヒーショップ-1200円_1.JPG'), true);
    assert.equal(Formatter.isAlreadyRenamed('20261205-店-0円.pdf'), true);
  });

  it('円あり書類形式をリネーム済みと判定する', () => {
    assert.equal(Formatter.isAlreadyRenamed('20261205-市役所-0円-住民票.PDF'), true);
    assert.equal(Formatter.isAlreadyRenamed('20261205-電力会社-4500円-請求書_2.jpeg'), true);
  });

  it('未処理ファイル名を未リネームと判定する', () => {
    assert.equal(Formatter.isAlreadyRenamed('scan_0001.pdf'), false);
    assert.equal(Formatter.isAlreadyRenamed('20261205-store.pdf'), false);
    assert.equal(Formatter.isAlreadyRenamed('20261205-store-abc.pdf'), false);
    assert.equal(Formatter.isAlreadyRenamed('20261205-store-100.png'), false);
  });

  it('不正な円あり形式を未リネームと判定する', () => {
    assert.equal(Formatter.isAlreadyRenamed('20261205-store-100円円.pdf'), false);
    assert.equal(Formatter.isAlreadyRenamed('20261205-store-abc円.pdf'), false);
    assert.equal(Formatter.isAlreadyRenamed('20261205-store-円.pdf'), false);
    assert.equal(Formatter.isAlreadyRenamed('20261205-store-100円円-請求書.pdf'), false);
    assert.equal(Formatter.isAlreadyRenamed('20261205-store-abc円-請求書.pdf'), false);
    assert.equal(Formatter.isAlreadyRenamed('20261205-store-円-請求書.pdf'), false);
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

  it('英字・記号・漢字が混在していても半角数字のみ変換する', () => {
    assert.equal(Formatter.toHalfWidthDigits('ＡＢＣ１２３＃！'), 'ＡＢＣ123＃！');
    assert.equal(Formatter.toHalfWidthDigits('令和８年１２月５日'), '令和8年12月5日');
  });

  it('null / undefined / 空文字列は空文字列を返す', () => {
    assert.equal(Formatter.toHalfWidthDigits(null), '');
    assert.equal(Formatter.toHalfWidthDigits(undefined), '');
    assert.equal(Formatter.toHalfWidthDigits(''), '');
  });
});

describe('Formatter.normalizeDateYyyyMmDd', () => {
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

describe('Formatter.normalizeAmount', () => {
  it('数値は四捨五入した非負整数を返す', () => {
    assert.equal(Formatter.normalizeAmount(1234), 1234);
    assert.equal(Formatter.normalizeAmount(1234.5), 1235);
    assert.equal(Formatter.normalizeAmount(0), 0);
  });

  it('負数・NaN・Infinity は 0 を返す', () => {
    assert.equal(Formatter.normalizeAmount(-1), 0);
    assert.equal(Formatter.normalizeAmount(Number.NaN), 0);
    assert.equal(Formatter.normalizeAmount(Number.POSITIVE_INFINITY), 0);
  });

  it('文字列のカンマ・円記号・「円」・空白・全角数字を除去して整数化する', () => {
    assert.equal(Formatter.normalizeAmount('1,234円'), 1234);
    assert.equal(Formatter.normalizeAmount('¥ 1,000'), 1000);
    assert.equal(Formatter.normalizeAmount('￥５４０'), 540);
    assert.equal(Formatter.normalizeAmount('12.5'), 13);
  });

  it('解析不能・負数・空の文字列は 0 を返す', () => {
    assert.equal(Formatter.normalizeAmount('-100'), 0);
    assert.equal(Formatter.normalizeAmount('abc'), 0);
    assert.equal(Formatter.normalizeAmount('1.2.3'), 0);
    assert.equal(Formatter.normalizeAmount(''), 0);
    assert.equal(Formatter.normalizeAmount(null), 0);
    assert.equal(Formatter.normalizeAmount(undefined), 0);
  });
});

describe('Formatter.normalizeCategory', () => {
  it('「事業用」を含む場合は事業用を返す', () => {
    assert.equal(Formatter.normalizeCategory('事業用'), '事業用');
    assert.equal(Formatter.normalizeCategory(' 事業用（経費） '), '事業用');
  });

  it('それ以外・空・null は家計を返す', () => {
    assert.equal(Formatter.normalizeCategory('家計'), '家計');
    assert.equal(Formatter.normalizeCategory('事業'), '家計');
    assert.equal(Formatter.normalizeCategory(''), '家計');
    assert.equal(Formatter.normalizeCategory(null), '家計');
  });
});

describe('Formatter.sanitizeCellText', () => {
  it('改行・タブ・連続空白を単一の半角空白にまとめて前後をトリムする', () => {
    assert.equal(
      Formatter.sanitizeCellText('  牛乳\r\n食パン\t卵   1パック  '),
      '牛乳 食パン 卵 1パック'
    );
  });

  it('空の場合は fallback を返し、未指定なら空文字列を返す', () => {
    assert.equal(Formatter.sanitizeCellText('', '不明'), '不明');
    assert.equal(Formatter.sanitizeCellText(' \n\t ', '不明'), '不明');
    assert.equal(Formatter.sanitizeCellText(null), '');
  });

  it('fallback に空文字列を指定した場合も空文字列を返す', () => {
    assert.equal(Formatter.sanitizeCellText(undefined, ''), '');
  });
});

describe('Formatter.normalizeExcelDateCell', () => {
  // 2026-12-04T15:30:00Z = JST 2026/12/05 00:30:00（日付が UTC と JST で異なる時刻）
  const instant = () => new VmDate(Date.UTC(2026, 11, 4, 15, 30, 0));

  it('Date 型は timeZone 未指定時に CONFIG.TIMEZONE (Asia/Tokyo) で整形する', () => {
    assert.equal(Formatter.normalizeExcelDateCell(instant()), '2026/12/05');
  });

  it('シート TZ がスクリプト TZ と異なる場合は指定 TZ で整形する', () => {
    assert.equal(Formatter.normalizeExcelDateCell(instant(), 'Etc/GMT'), '2026/12/04');
    assert.equal(Formatter.normalizeExcelDateCell(instant(), 'Asia/Tokyo'), '2026/12/05');
  });

  it('文字列は YYYY/MM/DD に正規化し、不正値・無効 Date は「不明」を返す', () => {
    assert.equal(Formatter.normalizeExcelDateCell('2026/12/5'), '2026/12/05');
    assert.equal(Formatter.normalizeExcelDateCell('20261205'), '2026/12/05');
    assert.equal(Formatter.normalizeExcelDateCell(''), '不明');
    assert.equal(Formatter.normalizeExcelDateCell('不明'), '不明');
    assert.equal(Formatter.normalizeExcelDateCell(new VmDate(Number.NaN)), '不明');
  });
});

describe('Formatter.normalizeExcelDateTimeCell', () => {
  const instant = () => new VmDate(Date.UTC(2026, 11, 4, 15, 30, 5));

  it('Date 型は指定 TZ（未指定時 Asia/Tokyo）で yyyy/MM/dd HH:mm:ss に整形する', () => {
    assert.equal(Formatter.normalizeExcelDateTimeCell(instant()), '2026/12/05 00:30:05');
    assert.equal(Formatter.normalizeExcelDateTimeCell(instant(), 'Etc/GMT'), '2026/12/04 15:30:05');
  });

  it('文字列はゼロ埋めし、秒なし形式は :00 を補完する', () => {
    assert.equal(
      Formatter.normalizeExcelDateTimeCell('2026/12/05 09:05:30'),
      '2026/12/05 09:05:30'
    );
    assert.equal(Formatter.normalizeExcelDateTimeCell('2026/12/5 9:05'), '2026/12/05 09:05:00');
    assert.equal(
      Formatter.normalizeExcelDateTimeCell('2026-12-05T09:05:30'),
      '2026/12/05 09:05:30'
    );
    assert.equal(
      Formatter.normalizeExcelDateTimeCell('２０２６/１２/０５ ０９:０５'),
      '2026/12/05 09:05:00'
    );
  });

  it('不正な日時・時刻のみ・空値は空文字列を返す', () => {
    assert.equal(Formatter.normalizeExcelDateTimeCell('2026/02/30 10:00'), '');
    assert.equal(Formatter.normalizeExcelDateTimeCell('2026/12/05 24:00'), '');
    assert.equal(Formatter.normalizeExcelDateTimeCell('2026/12/05 10:60'), '');
    assert.equal(Formatter.normalizeExcelDateTimeCell('1899/12/31 10:00'), '');
    assert.equal(Formatter.normalizeExcelDateTimeCell('09:05'), '');
    assert.equal(Formatter.normalizeExcelDateTimeCell(''), '');
    assert.equal(Formatter.normalizeExcelDateTimeCell(null), '');
    assert.equal(Formatter.normalizeExcelDateTimeCell(new VmDate(Number.NaN)), '');
  });
});

describe('Formatter.buildReceiptDuplicateKey', () => {
  it('日付・サニタイズ済み店舗名・金額をタブ区切りで連結する', () => {
    assert.equal(
      Formatter.buildReceiptDuplicateKey('20261205', 'スーパー-A店', '1,234円'),
      '2026/12/05\tスーパーA店\t1234'
    );
  });

  it('Date 型と文字列の日付が同じキーになる', () => {
    const dateCell = new VmDate(Date.UTC(2026, 11, 4, 15, 30, 0));
    assert.equal(
      Formatter.buildReceiptDuplicateKey(dateCell, 'スーパーA店', 1234),
      Formatter.buildReceiptDuplicateKey('2026/12/05', 'スーパーA店', '1234')
    );
  });

  it('3 項目すべて不明/0 の場合は空文字列を返す', () => {
    assert.equal(Formatter.buildReceiptDuplicateKey('', '', 0), '');
    assert.equal(Formatter.buildReceiptDuplicateKey('不明', '不明', '0'), '');
  });

  it('一部のみ不明の場合はキーを生成する', () => {
    assert.equal(Formatter.buildReceiptDuplicateKey('', 'スーパーA店', 0), '不明\tスーパーA店\t0');
  });
});

describe('Formatter.escapeHtml', () => {
  it('& < > " \' をエスケープする', () => {
    assert.equal(
      Formatter.escapeHtml('<a href="x">A&B\'s</a>'),
      '&lt;a href=&quot;x&quot;&gt;A&amp;B&#39;s&lt;/a&gt;'
    );
  });

  it('数値は文字列化し、null / undefined は空文字列を返す', () => {
    assert.equal(Formatter.escapeHtml(0), '0');
    assert.equal(Formatter.escapeHtml(1234), '1234');
    assert.equal(Formatter.escapeHtml(null), '');
    assert.equal(Formatter.escapeHtml(undefined), '');
  });
});

describe('Formatter.buildUniqueFileName', () => {
  it('重複がなければレシート形式（円付き）のファイル名を返し、追跡セットへ小文字で登録する', () => {
    const names = new Set();
    const result = Formatter.buildUniqueFileName('20261205', 'スーパーA店', 540, '.PDF', names);
    assert.equal(result, '20261205-スーパーA店-540円.PDF');
    assert.equal(names.has('20261205-スーパーa店-540円.pdf'), true);
    assert.equal(Formatter.isAlreadyRenamed(result), true);
  });

  it('title 指定時は書類形式（円付き）のファイル名を返し、追跡セットへ小文字で登録する', () => {
    const names = new Set();
    const result = Formatter.buildUniqueFileName('20261205', '市役所', 0, '.pdf', names, '住民票');
    assert.equal(result, '20261205-市役所-0円-住民票.pdf');
    assert.equal(names.has('20261205-市役所-0円-住民票.pdf'), true);
    assert.equal(Formatter.isAlreadyRenamed(result), true);
  });

  it('大文字小文字を区別せず重複を検出し _1, _2 を順に付与する', () => {
    const names = new Set(['20261205-店-100円.pdf']);
    const result1 = Formatter.buildUniqueFileName('20261205', '店', 100, '.PDF', names);
    assert.equal(result1, '20261205-店-100円_1.PDF');
    assert.equal(Formatter.isAlreadyRenamed(result1), true);

    const result2 = Formatter.buildUniqueFileName('20261205', '店', 100, '.pdf', names);
    assert.equal(result2, '20261205-店-100円_2.pdf');
    assert.equal(Formatter.isAlreadyRenamed(result2), true);
  });

  it('生成した書類ファイル名（重複連番含む）はリネーム済み判定に一致する', () => {
    const names = new Set(['20261205-店-100円-請求書.jpg']);
    const result = Formatter.buildUniqueFileName('20261205', '店', 100, '.jpg', names, '請求書');
    assert.equal(result, '20261205-店-100円-請求書_1.jpg');
    assert.equal(Formatter.isAlreadyRenamed(result), true);
  });
});
