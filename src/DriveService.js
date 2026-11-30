/**
 * Googleドライブ操作モジュール
 */

const DriveService = {
  /**
   * 指定フォルダ内の全ファイル名と、今回処理対象の未処理ファイル一覧を1パスで収集する。
   * @param {string} folderId
   * @param {number} maxCount
   * @return {{
   *   folder: GoogleAppsScript.Drive.Folder,
   *   existingLowerNames: Set<string>,
   *   pendingFiles: GoogleAppsScript.Drive.File[],
   *   totalPendingCount: number,
   *   skippedLargeCount: number
   * }}
   */
  collectFolderState(folderId, maxCount) {
    const folder = DriveApp.getFolderById(folderId);
    const files = folder.getFiles();

    const existingLowerNames = new Set();
    const pendingFiles = [];
    let totalPendingCount = 0;
    let skippedLargeCount = 0;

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
      if (fileSize >= CONFIG.MAX_FILE_SIZE_BYTES) {
        console.warn(
          `[Skip] 15MB以上のためスキップ: ${fileName} (${(fileSize / (1024 * 1024)).toFixed(2)} MB)`
        );
        skippedLargeCount += 1;
        continue;
      }

      totalPendingCount += 1;
      if (pendingFiles.length < maxCount) {
        pendingFiles.push(file);
      }
    }

    return {
      folder,
      existingLowerNames,
      pendingFiles,
      totalPendingCount,
      skippedLargeCount,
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
   * @param {string} folderId
   * @param {string} fileName
   * @param {string=} expectedMimeType
   * @return {GoogleAppsScript.Drive.File|null}
   */
  findFileByNameInFolder(folderId, fileName, expectedMimeType) {
    const folder = DriveApp.getFolderById(folderId);
    const files = folder.getFilesByName(fileName);

    while (files.hasNext()) {
      const file = files.next();
      if (file.isTrashed()) {
        continue;
      }
      if (!expectedMimeType || file.getMimeType() === expectedMimeType) {
        return file;
      }
    }

    return null;
  },

  /**
   * フォルダへのアクセス可否を検証し、フォルダ名を返す。
   * @param {string} folderId
   * @return {string}
   */
  verifyFolderAccess(folderId) {
    return DriveApp.getFolderById(folderId).getName();
  },
};
