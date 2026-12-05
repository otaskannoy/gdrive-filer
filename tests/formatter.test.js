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
