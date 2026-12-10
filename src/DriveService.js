/**
 * Googleドライブ操作モジュール
 */

const DriveService = {
  /**
   * 指定フォルダ内の全ファイル名と、今回処理対象の未処理ファイル一覧を1パスで収集する。
   * @param {string} folderId
   * @param {number} maxCount
   * @param {{allowLargePdfPartialExtract?: boolean, maxLargePdfCount?: number}=} options
   * @return {{
   *   folder: GoogleAppsScript.Drive.Folder,
   *   existingLowerNames: Set<string>,
   *   pendingFiles: GoogleAppsScript.Drive.File[],
   *   totalPendingCount: number,
   *   skippedLargeCount: number,
   *   deferredLargePdfCount: number
   * }}
   */
  collectFolderState(folderId, maxCount, options) {
    const allowLargePdfPartialExtract = Boolean(options && options.allowLargePdfPartialExtract);
    const maxLargePdfCount =
      options && typeof options.maxLargePdfCount === 'number'
        ? options.maxLargePdfCount
        : CONFIG.MAX_PDF_PARTIAL_FILES_PER_RUN;
    const folder = DriveApp.getFolderById(folderId);
    const files = folder.getFiles();

    const existingLowerNames = new Set();
    const pendingFiles = [];
    let totalPendingCount = 0;
    let skippedLargeCount = 0;
    let largePdfPendingCount = 0;
    let deferredLargePdfCount = 0;

    while (files.hasNext()) {
      const file = files.next();
      if (file.isTrashed()) {
        continue;
      }

      const fileName = file.getName();
      existingLowerNames.add(fileName.toLowerCase());

      const mimeType = file.getMimeType();
      if (!CONFIG.TARGET_MIME_TYPES.includes(mimeType)) {
        continue;
      }

      if (Formatter.isAlreadyRenamed(fileName)) {
        continue;
      }

      const fileSize = file.getSize();
      let isLargePartialCandidate = false;
      if (fileSize >= CONFIG.MAX_FILE_SIZE_BYTES) {
        const canPartialExtract =
          allowLargePdfPartialExtract &&
          mimeType === CONFIG.PDF_MIME_TYPE &&
          fileSize <= CONFIG.MAX_PDF_PARTIAL_SOURCE_BYTES;
        if (!canPartialExtract) {
          const sizeMb = (fileSize / (1024 * 1024)).toFixed(2);
          if (allowLargePdfPartialExtract && mimeType === CONFIG.PDF_MIME_TYPE) {
            console.warn(`[Skip] 50MB超のためスキップ: ${fileName} (${sizeMb} MB)`);
          } else {
            console.warn(`[Skip] 15MB以上のためスキップ: ${fileName} (${sizeMb} MB)`);
          }
          skippedLargeCount += 1;
          continue;
        }
        isLargePartialCandidate = true;
      }

      totalPendingCount += 1;
      if (isLargePartialCandidate && largePdfPendingCount >= maxLargePdfCount) {
        deferredLargePdfCount += 1;
        continue;
      }

      if (pendingFiles.length < maxCount) {
        pendingFiles.push(file);
        if (isLargePartialCandidate) {
          largePdfPendingCount += 1;
        }
      }
    }

    return {
      folder,
      existingLowerNames,
      pendingFiles,
      totalPendingCount,
      skippedLargeCount,
      deferredLargePdfCount,
    };
  },

  /**
   * ファイルIDからDriveファイルを取得する。
   * @param {string} fileId
   * @return {GoogleAppsScript.Drive.File}
   */
  getFileById(fileId) {
    return DriveApp.getFileById(fileId);
  },

  /**
   * ファイルをリネームする。
   * @param {GoogleAppsScript.Drive.File} file
   * @param {string} newName
   */
  renameFile(file, newName) {
    file.setName(newName);
  },

  /**
   * フォルダ内から指定名（および任意のMIMEタイプ）のファイルを検索する。
   * 同名ファイルが複数存在する場合は警告ログを出力し、最終更新日時が最新のファイルを返す。
   * @param {string} folderId
   * @param {string} fileName
   * @param {string=} expectedMimeType
   * @return {GoogleAppsScript.Drive.File|null}
   */
  findFileByNameInFolder(folderId, fileName, expectedMimeType) {
    const folder = DriveApp.getFolderById(folderId);
    const files = folder.getFilesByName(fileName);
    const matchedFiles = [];

    while (files.hasNext()) {
      const file = files.next();
      if (file.isTrashed()) {
        continue;
      }
      if (!expectedMimeType || file.getMimeType() === expectedMimeType) {
        matchedFiles.push(file);
      }
    }

    if (matchedFiles.length === 0) {
      return null;
    }

    if (matchedFiles.length > 1) {
      matchedFiles.sort((a, b) => b.getLastUpdated().getTime() - a.getLastUpdated().getTime());
      console.warn(
        `[Drive] フォルダ内に "${fileName}" が ${matchedFiles.length} 件存在するため、最終更新日時が最新のファイル (ID: ${matchedFiles[0].getId()}) を採用します。`
      );
    }

    return matchedFiles[0];
  },

  /**
   * フォルダへのアクセス可否を検証し、フォルダ名を返す。
   * @param {string} folderId
   * @return {string}
   */
  verifyFolderAccess(folderId) {
    return DriveApp.getFolderById(folderId).getName();
  },

  /**
   * 指定フォルダのGoogleドライブURLを取得する。
   * @param {string} folderId
   * @return {string}
   */
  getFolderUrl(folderId) {
    return DriveApp.getFolderById(folderId).getUrl();
  },

  /**
   * 指定フォルダ配下から同名サブフォルダを取得し、存在しない場合は新規作成する。
   * @param {string} parentFolderId
   * @param {string} subfolderName
   * @return {GoogleAppsScript.Drive.Folder}
   */
  getOrCreateSubfolder(parentFolderId, subfolderName) {
    const parent = DriveApp.getFolderById(parentFolderId);
    const folders = parent.getFoldersByName(subfolderName);

    while (folders.hasNext()) {
      const folder = folders.next();
      if (!folder.isTrashed()) {
        return folder;
      }
    }

    return parent.createFolder(subfolderName);
  },

  /**
   * 指定フォルダ内のゴミ箱以外の全ファイルを配列で取得する。
   * @param {string} folderId
   * @return {GoogleAppsScript.Drive.File[]}
   */
  listFilesInFolder(folderId) {
    const folder = DriveApp.getFolderById(folderId);
    const files = folder.getFiles();
    const result = [];

    while (files.hasNext()) {
      const file = files.next();
      if (!file.isTrashed()) {
        result.push(file);
      }
    }

    return result;
  },

  /**
   * ファイルをゴミ箱へ移動する。
   * @param {GoogleAppsScript.Drive.File} file
   */
  trashFile(file) {
    file.setTrashed(true);
  },
};
