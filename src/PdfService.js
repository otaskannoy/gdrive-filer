/**
 * 15MB超PDFの先頭ページ部分抽出モジュール（@cantoo/pdf-lib 使用）
 */

const PdfService = {
  /**
   * GAS V8 環境で不足しているグローバル関数（setTimeout / clearTimeout）を補完する。
   * @private
   */
  ensureRuntimeShims_() {
    if (typeof globalThis.setTimeout !== 'function') {
      globalThis.setTimeout = function (callback, delay) {
        if (delay > 0) {
          Utilities.sleep(delay);
        }
        const args = Array.prototype.slice.call(arguments, 2);
        callback.apply(null, args);
        return 0;
      };
    }

    if (typeof globalThis.clearTimeout !== 'function') {
      globalThis.clearTimeout = function () {};
    }
  },

  /**
   * GAS Blob.getBytes() の符号付き byte 配列または Uint8Array を同一レルムの Uint8Array へ変換する。
   * @param {number[]|Uint8Array} bytes
   * @return {Uint8Array}
   * @private
   */
  toUint8Array_(bytes) {
    if (!bytes || typeof bytes.length !== 'number') {
      throw new Error('PDFバイト列の読み取りに失敗しました。');
    }

    const result = new Uint8Array(bytes.length);
    for (let i = 0; i < bytes.length; i += 1) {
      result[i] = bytes[i] & 0xff;
    }
    return result;
  },

  /**
   * Uint8Array を Utilities.newBlob() 向けの符号付き byte 配列（-128..127）へ変換する。
   * @param {Uint8Array} uint8Array
   * @return {number[]}
   * @private
   */
  toGasSignedBytes_(uint8Array) {
    const signed = new Int8Array(uint8Array.buffer, uint8Array.byteOffset, uint8Array.byteLength);
    const result = new Array(signed.length);
    for (let i = 0; i < signed.length; i += 1) {
      result[i] = signed[i];
    }
    return result;
  },

  /**
   * PDFの先頭ページを切り出してサイズ上限未満の GAS Blob を生成する。
   * 上限以上の場合はページ数を 1 ずつ減らして再試行し、1ページでも上限以上の場合は null を返す。
   * @param {GoogleAppsScript.Base.Blob} sourceBlob
   * @param {string} fileName
   * @param {{maxPages?: number, maxOutputBytes?: number}=} options
   * @return {Promise<{blob: GoogleAppsScript.Base.Blob, extractedPages: number, totalPages: number, byteLength: number}|null>}
   */
  async extractLeadingPagesBlob(sourceBlob, fileName, options) {
    this.ensureRuntimeShims_();

    const opts = options || {};
    const maxPages =
      typeof opts.maxPages === 'number' && opts.maxPages > 0
        ? Math.floor(opts.maxPages)
        : CONFIG.PDF_PARTIAL_EXTRACT_PAGES;
    const maxOutputBytes =
      typeof opts.maxOutputBytes === 'number' && opts.maxOutputBytes > 0
        ? opts.maxOutputBytes
        : CONFIG.MAX_FILE_SIZE_BYTES;

    const sourceBytes = this.toUint8Array_(sourceBlob.getBytes());
    const srcDoc = await PDFLib.PDFDocument.load(sourceBytes);
    const totalPages = srcDoc.getPageCount();
    if (totalPages <= 0) {
      throw new Error(`PDFページ数が0です: ${fileName}`);
    }

    const initialPages = Math.min(maxPages, totalPages);
    for (let pageCount = initialPages; pageCount >= 1; pageCount -= 1) {
      const outDoc = await PDFLib.PDFDocument.create();
      const pageIndices = [];
      for (let i = 0; i < pageCount; i += 1) {
        pageIndices.push(i);
      }

      const copiedPages = await outDoc.copyPages(srcDoc, pageIndices);
      copiedPages.forEach((page) => outDoc.addPage(page));

      const outBytes = await outDoc.save();
      if (outBytes.byteLength < maxOutputBytes) {
        const gasBytes = this.toGasSignedBytes_(outBytes);
        const blob = Utilities.newBlob(gasBytes, CONFIG.PDF_MIME_TYPE, fileName);
        return {
          blob,
          extractedPages: pageCount,
          totalPages,
          byteLength: outBytes.byteLength,
        };
      }

      const sizeMb = (outBytes.byteLength / (1024 * 1024)).toFixed(2);
      if (pageCount > 1) {
        console.warn(
          `[Pdf] "${fileName}" 先頭${pageCount}ページ切り出し後もサイズ上限以上のためページ数を減らして再試行します (${sizeMb} MB)。`
        );
      } else {
        console.warn(
          `[Pdf] "${fileName}" 先頭1ページでもサイズ上限以上のためスキップします (${sizeMb} MB)。`
        );
      }
    }

    return null;
  },
};
