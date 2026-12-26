'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { loadGasModules } = require('./helpers/load-gas');

const { exports: app } = loadGasModules(['Config', 'Formatter']);
const { Formatter } = app;

describe('Formatter.parseSignedAmount', () => {
  it('負の表記（-100, ▲100, 100-, ¥-200, △１５０）を正しく解析する', () => {
    assert.equal(Formatter.parseSignedAmount('-100'), -100);
    assert.equal(Formatter.parseSignedAmount('▲100'), -100);
    assert.equal(Formatter.parseSignedAmount('100-'), -100);
    assert.equal(Formatter.parseSignedAmount('¥-200'), -200);
    assert.equal(Formatter.parseSignedAmount('△１５０'), -150);
  });

  it('-0 を返さない（Object.is(result, 0) が true）', () => {
    const result = Formatter.parseSignedAmount('-0');
    assert.ok(Object.is(result, 0));
  });

  it('正の数を解析する', () => {
    assert.equal(Formatter.parseSignedAmount('1,200'), 1200);
    assert.equal(Formatter.parseSignedAmount(500), 500);
  });
});

describe('Formatter.detectScanAnomalies', () => {
  it('合計が 0 または null でポイント利用がない場合は「金額0円」を返す', () => {
    const payment = { amount: 0, pointsUsed: 0, pointsDeducted: false };

    // totalAmount: 0
    let result = Formatter.detectScanAnomalies({ totalAmount: 0 }, payment);
    assert.deepEqual(Array.from(result), ['金額0円']);

    // totalAmount: null
    result = Formatter.detectScanAnomalies({ totalAmount: null }, payment);
    assert.deepEqual(Array.from(result), ['金額0円']);
  });

  it('全額ポイント払い（合計500, pointsUsed:500, pointsDeducted:true, amount:0）は正常', () => {
    const payment = { amount: 0, pointsUsed: 500, pointsDeducted: true };
    const result = Formatter.detectScanAnomalies({ totalAmount: 500 }, payment);
    assert.deepEqual(Array.from(result), []);
  });

  it('合計0で全額ポイント払い（pointsUsed:500, pointsDeducted:true, amount:0）は「金額0円」', () => {
    const payment = { amount: 0, pointsUsed: 500, pointsDeducted: true };
    const result = Formatter.detectScanAnomalies({ totalAmount: 0 }, payment);
    assert.deepEqual(Array.from(result), ['金額0円']);
  });

  it('明細[1000]で合計1100/850/1250は正常', () => {
    const payment = { amount: 1000, pointsUsed: 0, pointsDeducted: false };

    // 1100 is within [900, 1300] (itemsSum=1000, lower=800, upper=1300)
    let result = Formatter.detectScanAnomalies({ totalAmount: 1100, itemAmounts: [1000] }, payment);
    assert.deepEqual(Array.from(result), []);

    // 850 is within [900, 1300]
    result = Formatter.detectScanAnomalies({ totalAmount: 850, itemAmounts: [1000] }, payment);
    assert.deepEqual(Array.from(result), []);

    // 1250 is within [900, 1300]
    result = Formatter.detectScanAnomalies({ totalAmount: 1250, itemAmounts: [1000] }, payment);
    assert.deepEqual(Array.from(result), []);
  });

  it('明細[1000]で合計700/1400は「明細と合計の不一致」', () => {
    const payment = { amount: 1000, pointsUsed: 0, pointsDeducted: false };

    // 700 is below lower bound (800)
    let result = Formatter.detectScanAnomalies({ totalAmount: 700, itemAmounts: [1000] }, payment);
    assert.deepEqual(Array.from(result), ['明細と合計の不一致']);

    // 1400 is above upper bound (1300)
    result = Formatter.detectScanAnomalies({ totalAmount: 1400, itemAmounts: [1000] }, payment);
    assert.deepEqual(Array.from(result), ['明細と合計の不一致']);
  });

  it('明細[1500, -500]で合計1000は正常', () => {
    const payment = { amount: 1000, pointsUsed: 0, pointsDeducted: false };
    const result = Formatter.detectScanAnomalies(
      { totalAmount: 1000, itemAmounts: [1500, -500] },
      payment
    );
    assert.deepEqual(Array.from(result), []);
  });

  it('明細が空配列・新項目なし・nullでも正常（合計1000, 支払1000）', () => {
    const payment = { amount: 1000, pointsUsed: 0, pointsDeducted: false };

    // Empty array
    let result = Formatter.detectScanAnomalies({ totalAmount: 1000, itemAmounts: [] }, payment);
    assert.deepEqual(Array.from(result), []);

    // No itemAmounts field (undefined)
    result = Formatter.detectScanAnomalies({ totalAmount: 1000 }, payment);
    assert.deepEqual(Array.from(result), []);

    // null
    result = Formatter.detectScanAnomalies({ totalAmount: 1000, itemAmounts: null }, payment);
    assert.deepEqual(Array.from(result), []);
  });

  it('4条件すべて該当時の順序（合計0の場合）', () => {
    const payment = { amount: 0, pointsUsed: 0, pointsDeducted: false };
    const result = Formatter.detectScanAnomalies(
      { totalAmount: 0, hasTotalSection: false, bottomVisible: false },
      payment
    );
    // When total is 0, items comparison is skipped, so only 3 reasons
    assert.deepEqual(Array.from(result), ['金額0円', '合計欄なし', '下端切れ疑い']);
  });

  it('4条件すべて該当時の順序（total > 0 の場合）', () => {
    const payment = { amount: 500, pointsUsed: 0, pointsDeducted: false };
    const result = Formatter.detectScanAnomalies(
      { totalAmount: 500, hasTotalSection: false, itemAmounts: [1000], bottomVisible: false },
      payment
    );
    // When total > 0 and items mismatch, 3 reasons appear (no ZERO_AMOUNT)
    assert.deepEqual(Array.from(result), ['合計欄なし', '明細と合計の不一致', '下端切れ疑い']);
  });
});

describe('Formatter.buildWarningCell / parseWarningCell', () => {
  it('正常状態（空文字列）の往復一致', () => {
    const cell = Formatter.buildWarningCell(false, []);
    assert.equal(cell, '');

    const parsed = Formatter.parseWarningCell(cell);
    assert.equal(parsed.isDuplicate, false);
    assert.deepEqual(Array.from(parsed.anomalyReasons), []);
  });

  it('重複のみの往復一致', () => {
    const cell = Formatter.buildWarningCell(true, []);
    assert.equal(cell, '⚠️');

    const parsed = Formatter.parseWarningCell(cell);
    assert.equal(parsed.isDuplicate, true);
    assert.deepEqual(Array.from(parsed.anomalyReasons), []);
  });

  it('異常のみの往復一致', () => {
    const reasons = ['金額0円', '下端切れ疑い'];
    const cell = Formatter.buildWarningCell(false, reasons);
    assert.equal(cell, '要確認:金額0円・下端切れ疑い');

    const parsed = Formatter.parseWarningCell(cell);
    assert.equal(parsed.isDuplicate, false);
    assert.deepEqual(Array.from(parsed.anomalyReasons), reasons);
  });

  it('重複と異常両方の往復一致', () => {
    const reasons = ['合計欄なし'];
    const cell = Formatter.buildWarningCell(true, reasons);
    assert.equal(cell, '⚠️ 要確認:合計欄なし');

    const parsed = Formatter.parseWarningCell(cell);
    assert.equal(parsed.isDuplicate, true);
    assert.deepEqual(Array.from(parsed.anomalyReasons), reasons);
  });

  it('異体字セレクタなし「⚠」と「メモ」はisDuplicate:true, anomalyReasons:[]', () => {
    const parsed1 = Formatter.parseWarningCell('⚠');
    assert.equal(parsed1.isDuplicate, true);
    assert.deepEqual(Array.from(parsed1.anomalyReasons), []);

    const parsed2 = Formatter.parseWarningCell('メモ');
    assert.equal(parsed2.isDuplicate, true);
    assert.deepEqual(Array.from(parsed2.anomalyReasons), []);
  });

  it('「要確認：」（全角コロン・理由空）はisDuplicate:false, anomalyReasons:["理由未記載"]', () => {
    const parsed = Formatter.parseWarningCell('要確認：');
    assert.equal(parsed.isDuplicate, false);
    assert.deepEqual(Array.from(parsed.anomalyReasons), ['理由未記載']);
  });
});

describe('Formatter.parseRescanTarget', () => {
  it('半角アンダースコア「再_」で始まるファイル名から対象名を抽出', () => {
    const result = Formatter.parseRescanTarget('再_20261220-店-0円.pdf');
    assert.equal(result, '20261220-店-0円.pdf');
  });

  it('全角アンダースコア「再＿」で始まるファイル名から対象名を抽出', () => {
    const result = Formatter.parseRescanTarget('再＿20261220-店-0円.pdf');
    assert.equal(result, '20261220-店-0円.pdf');
  });

  it('NFD正規化された文字列をNFC正規化して返す', () => {
    const nfdString = '再_' + '20261220-ガスト-0円.pdf'.normalize('NFD');
    const result = Formatter.parseRescanTarget(nfdString);
    assert.equal(result, '20261220-ガスト-0円.pdf');
  });

  it('「再発行領収書.pdf」は空文字列を返す', () => {
    const result = Formatter.parseRescanTarget('再発行領収書.pdf');
    assert.equal(result, '');
  });

  it('「再_   」は空文字列を返す', () => {
    const result = Formatter.parseRescanTarget('再_   ');
    assert.equal(result, '');
  });
});
