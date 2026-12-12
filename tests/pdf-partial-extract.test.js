'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { webcrypto } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT_DIR = path.resolve(__dirname, '..');
const VENDOR_PDF_LIB = fs.readFileSync(
  path.join(ROOT_DIR, 'src', 'vendor', 'pdf-lib.min.js'),
  'utf8'
);

function toGasSignedArray(uint8Array) {
  const signed = new Int8Array(uint8Array.buffer, uint8Array.byteOffset, uint8Array.byteLength);
  return Array.from(signed);
}

function createMockBlob(signedBytes, contentType, name) {
  return {
    getBytes: () => signedBytes,
    getContentType: () => contentType,
    getName: () => name,
  };
}

function createGasContext(overrides = {}) {
  const warnings = [];
  const logs = [];
  const sleeps = [];

  const mockConsole = {
    log: (...args) => logs.push(args.join(' ')),
    warn: (...args) => warnings.push(args.join(' ')),
    error: (...args) => warnings.push(args.join(' ')),
  };

  const sandbox = {
    console: mockConsole,
    Utilities: {
      sleep: (ms) => sleeps.push(ms),
      newBlob: (bytes, contentType, name) => createMockBlob(bytes, contentType, name),
    },
    DriveApp: overrides.DriveApp || {
      getFolderById: () => {
        throw new Error('DriveApp mock not configured');
      },
      getFileById: () => {
        throw new Error('DriveApp mock not configured');
      },
    },
    LockService: overrides.LockService || {
      getScriptLock: () => ({
        tryLock: () => true,
        releaseLock: () => {},
      }),
    },
    PropertiesService: overrides.PropertiesService || {
      getScriptProperties: () => ({
        getProperty: () => 'dummy',
      }),
    },
    ConfigService: overrides.ConfigService,
    GeminiService: overrides.GeminiService,
    ...overrides.extraGlobals,
  };

  const context = vm.createContext(sandbox);

  const files = [
    path.join('src', 'vendor', 'pdf-lib.min.js'),
    path.join('src', 'Config.js'),
    path.join('src', 'Formatter.js'),
    path.join('src', 'PdfService.js'),
    path.join('src', 'DriveService.js'),
    path.join('src', 'BatchProcessor.js'),
    path.join('src', 'Main.js'),
  ];

  for (const relFile of files) {
    const code =
      relFile === path.join('src', 'vendor', 'pdf-lib.min.js')
        ? VENDOR_PDF_LIB
        : fs.readFileSync(path.join(ROOT_DIR, relFile), 'utf8');
    vm.runInContext(code, context, { filename: relFile });
  }

  const exports = vm.runInContext(
    '({ CONFIG, ConfigService, Formatter, PdfService, DriveService, BatchProcessor, runDocumentBatch })',
    context
  );

  if (overrides.ConfigService) {
    Object.assign(exports.ConfigService, overrides.ConfigService);
  }
  if (overrides.GeminiService) {
    context.GeminiService = overrides.GeminiService;
  }

  return { context, exports, warnings, logs, sleeps };
}

async function generateMultiPagePdfSignedBytes(pageCount, linesPerPage = 1) {
  const ctx = vm.createContext({
    console,
    setTimeout: (fn) => {
      fn();
      return 0;
    },
    clearTimeout: () => {},
  });
  vm.runInContext(VENDOR_PDF_LIB, ctx, { filename: 'src/vendor/pdf-lib.min.js' });

  const script = `
    (async () => {
      const { PDFDocument } = PDFLib;
      const doc = await PDFDocument.create();
      for (let i = 0; i < ${pageCount}; i += 1) {
        const page = doc.addPage([201 + i, 300]);
        for (let line = 0; line < ${linesPerPage}; line += 1) {
          page.drawText('Page ' + (i + 1) + ' Line ' + line + ' Sample Text 0123456789', {
            x: 10,
            y: 280 - (line % 20) * 10,
            size: 8,
          });
        }
      }
      return await doc.save();
    })();
  `;
  const u8 = await vm.runInContext(script, ctx);
  return toGasSignedArray(u8);
}

async function generateEncryptedPdfSignedBytes() {
  const ctx = vm.createContext({
    console,
    crypto: webcrypto,
    setTimeout: (fn) => {
      fn();
      return 0;
    },
    clearTimeout: () => {},
  });
  vm.runInContext(VENDOR_PDF_LIB, ctx, { filename: 'src/vendor/pdf-lib.min.js' });

  const script = `
    (async () => {
      const { PDFDocument } = PDFLib;
      const doc = await PDFDocument.create();
      doc.addPage([200, 200]);
      await doc.encrypt({ userPassword: 'user-pass', ownerPassword: 'owner-pass' });
      return await doc.save();
    })();
  `;
  const u8 = await vm.runInContext(script, ctx);
  return toGasSignedArray(u8);
}

async function inspectPdfPagesFromSignedBytes(signedBytes) {
  const ctx = vm.createContext({
    console,
    setTimeout: (fn) => {
      fn();
      return 0;
    },
    clearTimeout: () => {},
  });
  vm.runInContext(VENDOR_PDF_LIB, ctx, { filename: 'src/vendor/pdf-lib.min.js' });
  ctx.__inputBytes = Uint8Array.from(signedBytes, (b) => b & 0xff);
  const script = `
    (async () => {
      const doc = await PDFLib.PDFDocument.load(
        new Uint8Array(__inputBytes)
      );
      return doc.getPages().map((p) => p.getWidth());
    })();
  `;
  const widths = await vm.runInContext(script, ctx);
  return Array.from(widths);
}

describe('PdfService (GAS V8 相当 vm 環境 + 実 @cantoo/pdf-lib)', () => {
  it('setTimeout/Buffer/window 不在の vm 環境でシムを補完し、5ページPDFから先頭3ページを抽出する', async () => {
    const { context, exports } = createGasContext();
    assert.equal(vm.runInContext('typeof setTimeout', context), 'undefined');

    const pdf5Bytes = await generateMultiPagePdfSignedBytes(5, 2);
    const sourceBlob = createMockBlob(pdf5Bytes, 'application/pdf', 'large_doc.pdf');

    const result = await exports.PdfService.extractLeadingPagesBlob(sourceBlob, 'large_doc.pdf');
    assert.ok(result);
    assert.equal(vm.runInContext('typeof setTimeout', context), 'function');
    assert.equal(vm.runInContext('typeof clearTimeout', context), 'function');
    assert.equal(result.totalPages, 5);
    assert.equal(result.extractedPages, 3);
    assert.equal(result.blob.getContentType(), 'application/pdf');
    assert.equal(result.blob.getName(), 'large_doc.pdf');

    const outSignedBytes = result.blob.getBytes();
    assert.ok(Array.isArray(outSignedBytes));
    assert.ok(outSignedBytes.some((b) => b < 0));

    const outWidths = await inspectPdfPagesFromSignedBytes(outSignedBytes);
    assert.deepEqual(outWidths, [201, 202, 203]);
  });

  it('元PDFが3ページ未満（2ページ）の場合は全2ページを抽出する', async () => {
    const { exports } = createGasContext();
    const pdf2Bytes = await generateMultiPagePdfSignedBytes(2, 1);
    const sourceBlob = createMockBlob(pdf2Bytes, 'application/pdf', 'two_pages.pdf');

    const result = await exports.PdfService.extractLeadingPagesBlob(sourceBlob, 'two_pages.pdf');
    assert.ok(result);
    assert.equal(result.totalPages, 2);
    assert.equal(result.extractedPages, 2);

    const outWidths = await inspectPdfPagesFromSignedBytes(result.blob.getBytes());
    assert.deepEqual(outWidths, [201, 202]);
  });

  it('切り出し後も上限以上なら 3→2→1 ページへ縮小再試行し、1ページでも超過なら null を返す', async () => {
    const { exports, warnings } = createGasContext();
    const heavyPdfBytes = await generateMultiPagePdfSignedBytes(4, 25);
    const blob = createMockBlob(heavyPdfBytes, 'application/pdf', 'heavy.pdf');

    const res3 = await exports.PdfService.extractLeadingPagesBlob(blob, 'heavy.pdf', {
      maxPages: 3,
      maxOutputBytes: 10 * 1024 * 1024,
    });
    const res2 = await exports.PdfService.extractLeadingPagesBlob(blob, 'heavy.pdf', {
      maxPages: 2,
      maxOutputBytes: 10 * 1024 * 1024,
    });
    const res1 = await exports.PdfService.extractLeadingPagesBlob(blob, 'heavy.pdf', {
      maxPages: 1,
      maxOutputBytes: 10 * 1024 * 1024,
    });

    assert.ok(res1.byteLength < res2.byteLength && res2.byteLength < res3.byteLength);

    const shrunkTo2 = await exports.PdfService.extractLeadingPagesBlob(blob, 'heavy.pdf', {
      maxPages: 3,
      maxOutputBytes: res2.byteLength + 1,
    });
    assert.equal(shrunkTo2.extractedPages, 2);

    const shrunkTo1 = await exports.PdfService.extractLeadingPagesBlob(blob, 'heavy.pdf', {
      maxPages: 3,
      maxOutputBytes: res1.byteLength + 1,
    });
    assert.equal(shrunkTo1.extractedPages, 1);

    const tooLargeEven1Page = await exports.PdfService.extractLeadingPagesBlob(blob, 'heavy.pdf', {
      maxPages: 3,
      maxOutputBytes: res1.byteLength,
    });
    assert.equal(tooLargeEven1Page, null);
    assert.ok(warnings.some((w) => w.includes('先頭1ページでもサイズ上限以上')));
  });

  it('暗号化PDFおよび破損バイト列は例外を送出する', async () => {
    const { exports } = createGasContext();
    const encryptedBytes = await generateEncryptedPdfSignedBytes();
    const encryptedBlob = createMockBlob(encryptedBytes, 'application/pdf', 'encrypted.pdf');

    await assert.rejects(
      () => exports.PdfService.extractLeadingPagesBlob(encryptedBlob, 'encrypted.pdf'),
      /encrypted/i
    );

    const corruptBlob = createMockBlob([1, 2, 3, 4], 'application/pdf', 'corrupt.pdf');
    await assert.rejects(() =>
      exports.PdfService.extractLeadingPagesBlob(corruptBlob, 'corrupt.pdf')
    );
  });
});

describe('DriveService.collectFolderState サイズ境界判定', () => {
  function createMockFolder(fileSpecs) {
    let idx = 0;
    return {
      getName: () => 'テストフォルダ',
      getFiles: () => ({
        hasNext: () => idx < fileSpecs.length,
        next: () => {
          const spec = fileSpecs[idx];
          idx += 1;
          return {
            isTrashed: () => Boolean(spec.trashed),
            getName: () => spec.name,
            getMimeType: () => spec.mimeType,
            getSize: () => spec.size,
          };
        },
      }),
    };
  }

  it('レシート経路（既定）は15MB以上のPDFも従来どおりスキップし、書類経路は15MB〜50MBのPDFを通過させる', () => {
    const mb = 1024 * 1024;
    const files = [
      { name: 'small.pdf', mimeType: 'application/pdf', size: 1 * mb },
      { name: 'exact15.pdf', mimeType: 'application/pdf', size: 15 * mb },
      { name: 'exact50.pdf', mimeType: 'application/pdf', size: 50 * mb },
      { name: 'over50.pdf', mimeType: 'application/pdf', size: 50 * mb + 1 },
      { name: 'big.jpg', mimeType: 'image/jpeg', size: 15 * mb },
    ];

    const { exports } = createGasContext({
      DriveApp: {
        getFolderById: () => createMockFolder(files),
      },
    });

    const receiptState = exports.DriveService.collectFolderState('folder-id', 20);
    assert.deepEqual(
      Array.from(receiptState.pendingFiles, (f) => f.getName()),
      ['small.pdf']
    );
    assert.equal(receiptState.skippedLargeCount, 4);

    const docState = exports.DriveService.collectFolderState('folder-id', 20, {
      allowLargePdfPartialExtract: true,
    });
    assert.deepEqual(
      Array.from(docState.pendingFiles, (f) => f.getName()),
      ['small.pdf', 'exact15.pdf', 'exact50.pdf']
    );
    assert.equal(docState.skippedLargeCount, 2);
    assert.equal(docState.deferredLargePdfCount, 0);
  });

  it('大型PDFが上限(2件)を超えて並んでも、後続の通常書類を飢餓させず採用する', () => {
    const mb = 1024 * 1024;
    const files = [
      { name: 'large_1.pdf', mimeType: 'application/pdf', size: 20 * mb },
      { name: 'large_2.pdf', mimeType: 'application/pdf', size: 25 * mb },
      { name: 'large_3.pdf', mimeType: 'application/pdf', size: 30 * mb },
      { name: 'large_4.pdf', mimeType: 'application/pdf', size: 35 * mb },
      { name: 'large_5.pdf', mimeType: 'application/pdf', size: 40 * mb },
      { name: 'normal_1.pdf', mimeType: 'application/pdf', size: 1 * mb },
      { name: 'normal_2.pdf', mimeType: 'application/pdf', size: 2 * mb },
      { name: 'normal_3.pdf', mimeType: 'application/pdf', size: 3 * mb },
    ];

    const { exports } = createGasContext({
      DriveApp: {
        getFolderById: () => createMockFolder(files),
      },
    });

    const docState = exports.DriveService.collectFolderState('folder-id', 20, {
      allowLargePdfPartialExtract: true,
    });
    assert.deepEqual(
      Array.from(docState.pendingFiles, (f) => f.getName()),
      ['large_1.pdf', 'large_2.pdf', 'normal_1.pdf', 'normal_2.pdf', 'normal_3.pdf']
    );
    assert.equal(docState.totalPendingCount, 8);
    assert.equal(docState.skippedLargeCount, 0);
    assert.equal(docState.deferredLargePdfCount, 3);
  });
});

describe('BatchProcessor.runDocuments 大型PDF部分抽出統合とエラー隔離', () => {
  function buildMockFileEntries(specs) {
    return specs.map((spec) => ({
      ...spec,
      renamedTo: null,
      isTrashed: () => false,
      getName: () => spec.name,
      getMimeType: () => spec.mimeType,
      getSize: () => spec.size,
      getBlob: () => spec.blob,
      setName: function (newName) {
        this.renamedTo = newName;
      },
    }));
  }

  it('15MB未満は部分抽出せず、15MB超PDFは先頭3ページをGeminiへ渡して元ファイルをリネームし、1ページ超過・50MB超をスキップする', async () => {
    const pdf5Bytes = await generateMultiPagePdfSignedBytes(5, 2);
    const pdf1HeavyBytes = await generateMultiPagePdfSignedBytes(1, 20);
    const mb = 1024 * 1024;

    const mockFiles = buildMockFileEntries([
      {
        name: 'scan_small.pdf',
        mimeType: 'application/pdf',
        size: 2 * mb,
        blob: createMockBlob(pdf5Bytes, 'application/pdf', 'scan_small.pdf'),
      },
      {
        name: 'scan_large_20mb.pdf',
        mimeType: 'application/pdf',
        size: 20 * mb,
        blob: createMockBlob(pdf5Bytes, 'application/pdf', 'scan_large_20mb.pdf'),
      },
      {
        name: 'scan_1page_too_big.pdf',
        mimeType: 'application/pdf',
        size: 20 * mb,
        blob: createMockBlob(pdf1HeavyBytes, 'application/pdf', 'scan_1page_too_big.pdf'),
      },
      {
        name: 'scan_over_50mb.pdf',
        mimeType: 'application/pdf',
        size: 51 * mb,
        blob: createMockBlob(pdf5Bytes, 'application/pdf', 'scan_over_50mb.pdf'),
      },
    ]);

    let idx = 0;
    const geminiCalls = [];
    const extractCalls = [];

    const { exports, logs } = createGasContext({
      DriveApp: {
        getFolderById: () => ({
          getName: () => '書類フォルダ',
          getFiles: () => ({
            hasNext: () => idx < mockFiles.length,
            next: () => {
              const f = mockFiles[idx];
              idx += 1;
              return f;
            },
          }),
        }),
      },
      ConfigService: {
        getDocumentFolderId: () => 'doc-folder-id',
        getGeminiApiKey: () => 'fake-api-key',
        getGeminiModel: () => 'gemini-3.8-flash',
      },
      GeminiService: {
        analyzeDocument: (blob) => {
          geminiCalls.push({ name: blob.getName(), bytes: blob.getBytes() });
          return {
            date: '20261209',
            companyName: 'テスト株式会社',
            amount: 1000,
            title: '契約書',
          };
        },
      },
    });

    const originalExtract = exports.PdfService.extractLeadingPagesBlob.bind(exports.PdfService);
    exports.PdfService.extractLeadingPagesBlob = async (sourceBlob, fileName) => {
      extractCalls.push(fileName);
      if (fileName === 'scan_1page_too_big.pdf') {
        return originalExtract(sourceBlob, fileName, { maxOutputBytes: 10 });
      }
      return originalExtract(sourceBlob, fileName);
    };

    await exports.BatchProcessor.runDocuments();

    assert.deepEqual(extractCalls, ['scan_large_20mb.pdf', 'scan_1page_too_big.pdf']);

    assert.equal(geminiCalls.length, 2);
    assert.equal(geminiCalls[0].name, 'scan_small.pdf');
    assert.equal(geminiCalls[0].bytes.length, pdf5Bytes.length);

    assert.equal(geminiCalls[1].name, 'scan_large_20mb.pdf');
    assert.deepEqual(await inspectPdfPagesFromSignedBytes(geminiCalls[1].bytes), [201, 202, 203]);

    assert.equal(mockFiles[0].renamedTo, '20261209-テスト株式会社-1000円-契約書.pdf');
    assert.equal(mockFiles[1].renamedTo, '20261209-テスト株式会社-1000円-契約書_1.pdf');
    assert.equal(mockFiles[2].renamedTo, null);
    assert.equal(mockFiles[3].renamedTo, null);

    assert.ok(logs.some((l) => l.includes('成功: 2件, スキップ: 1件, 失敗: 0件')));
  });

  it('処理不能な大型PDF（暗号化等）が上限を超えて溜まっても2件のみ試行し、後続の通常書類をリネームする', async () => {
    const pdf5Bytes = await generateMultiPagePdfSignedBytes(5, 2);
    const encryptedBytes = await generateEncryptedPdfSignedBytes();
    const mb = 1024 * 1024;

    const mockFiles = buildMockFileEntries([
      {
        name: 'enc_1.pdf',
        mimeType: 'application/pdf',
        size: 20 * mb,
        blob: createMockBlob(encryptedBytes, 'application/pdf', 'enc_1.pdf'),
      },
      {
        name: 'enc_2.pdf',
        mimeType: 'application/pdf',
        size: 20 * mb,
        blob: createMockBlob(encryptedBytes, 'application/pdf', 'enc_2.pdf'),
      },
      {
        name: 'enc_3.pdf',
        mimeType: 'application/pdf',
        size: 20 * mb,
        blob: createMockBlob(encryptedBytes, 'application/pdf', 'enc_3.pdf'),
      },
      {
        name: 'scan_trailing_normal.pdf',
        mimeType: 'application/pdf',
        size: 2 * mb,
        blob: createMockBlob(pdf5Bytes, 'application/pdf', 'scan_trailing_normal.pdf'),
      },
    ]);

    let idx = 0;
    const extractCalls = [];
    const geminiCalls = [];

    const { exports, logs, warnings } = createGasContext({
      DriveApp: {
        getFolderById: () => ({
          getName: () => '書類フォルダ',
          getFiles: () => ({
            hasNext: () => idx < mockFiles.length,
            next: () => {
              const f = mockFiles[idx];
              idx += 1;
              return f;
            },
          }),
        }),
      },
      ConfigService: {
        getDocumentFolderId: () => 'doc-folder-id',
        getGeminiApiKey: () => 'fake-api-key',
        getGeminiModel: () => 'gemini-3.8-flash',
      },
      GeminiService: {
        analyzeDocument: (blob) => {
          geminiCalls.push(blob.getName());
          return {
            date: '20261209',
            companyName: 'テスト株式会社',
            amount: 500,
            title: '通知書',
          };
        },
      },
    });

    const originalExtract = exports.PdfService.extractLeadingPagesBlob.bind(exports.PdfService);
    exports.PdfService.extractLeadingPagesBlob = async (sourceBlob, fileName) => {
      extractCalls.push(fileName);
      return originalExtract(sourceBlob, fileName);
    };

    await exports.BatchProcessor.runDocuments();

    assert.deepEqual(extractCalls, ['enc_1.pdf', 'enc_2.pdf']);
    assert.deepEqual(geminiCalls, ['scan_trailing_normal.pdf']);
    assert.equal(mockFiles[0].renamedTo, null);
    assert.equal(mockFiles[1].renamedTo, null);
    assert.equal(mockFiles[2].renamedTo, null);
    assert.equal(mockFiles[3].renamedTo, '20261209-テスト株式会社-500円-通知書.pdf');
    assert.ok(warnings.some((w) => w.includes('enc_1.pdf')));
    assert.ok(logs.some((l) => l.includes('大型PDF今回見送り: 1件')));
    assert.ok(logs.some((l) => l.includes('成功: 1件, スキップ: 0件, 失敗: 2件, 残り未処理: 1件')));
  });
});

describe('Main.runDocumentBatch 非同期ロック制御', () => {
  it('runDocuments の非同期完了を待ってからロックを解放する', async () => {
    const events = [];
    const { exports } = createGasContext({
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
    });

    exports.BatchProcessor.runDocuments = async () => {
      events.push('start');
      await Promise.resolve();
      events.push('end');
    };

    await exports.runDocumentBatch();
    assert.deepEqual(events, ['tryLock', 'start', 'end', 'releaseLock']);
  });

  it('runDocuments が例外を送出しても finally でロックを確実に解放する', async () => {
    let released = false;
    const { exports } = createGasContext({
      LockService: {
        getScriptLock: () => ({
          tryLock: () => true,
          releaseLock: () => {
            released = true;
          },
        }),
      },
    });

    exports.BatchProcessor.runDocuments = async () => {
      await Promise.resolve();
      throw new Error('simulated failure');
    };

    await assert.rejects(() => exports.runDocumentBatch(), /simulated failure/);
    assert.equal(released, true);
  });

  it('ロック取得失敗時は runDocuments を実行せず終了する', async () => {
    let called = false;
    const { exports, warnings } = createGasContext({
      LockService: {
        getScriptLock: () => ({
          tryLock: () => false,
          releaseLock: () => {
            throw new Error('should not release');
          },
        }),
      },
    });

    exports.BatchProcessor.runDocuments = async () => {
      called = true;
    };

    await exports.runDocumentBatch();
    assert.equal(called, false);
    assert.ok(warnings.some((w) => w.includes('スキップ')));
  });
});
