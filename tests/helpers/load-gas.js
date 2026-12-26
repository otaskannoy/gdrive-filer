'use strict';

/**
 * src/*.js を Node.js の vm コンテキストへ読み込むテスト共通ヘルパー。
 */

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT_DIR = path.resolve(__dirname, '..', '..');

const EXPORT_NAMES = [
  'CONFIG',
  'ConfigService',
  'Formatter',
  'GeminiService',
  'DriveService',
  'ExcelService',
  'BatchProcessor',
  'NotificationService',
  'ReportService',
  'CompanyNormalizer',
  'PdfService',
];

/**
 * Utilities.formatDate の代替（yyyy, MM, dd, HH, mm, ss の各トークンに対応）。
 * @param {Date} date
 * @param {string} timeZone
 * @param {string} format
 * @return {string}
 */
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
  const tokens = {
    yyyy: map.year,
    MM: map.month,
    dd: map.day,
    HH: map.hour,
    mm: map.minute,
    ss: map.second,
  };
  return format.replace(/yyyy|MM|dd|HH|mm|ss/g, (token) => tokens[token]);
}

/**
 * 指定順にモジュールを読み込み、グローバル定数とログを返す。
 * @param {string[]} moduleNames src 配下のベース名（拡張子なし）またはリポジトリ相対パス
 * @param {{sandbox?: Object, configService?: Object}=} options
 * @return {{context: Object, exports: Object, logs: string[], warnings: string[], errors: string[]}}
 */
function loadGasModules(moduleNames, options = {}) {
  const logs = [];
  const warnings = [];
  const errors = [];

  const sandbox = {
    console: {
      log: (...args) => logs.push(args.join(' ')),
      warn: (...args) => warnings.push(args.join(' ')),
      error: (...args) => errors.push(args.join(' ')),
    },
    Utilities: { formatDate: formatDateInTimeZone, sleep: () => {} },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: () => null,
        setProperty: () => {},
        deleteProperty: () => {},
      }),
    },
    ...options.sandbox,
  };
  const context = vm.createContext(sandbox);

  for (const name of moduleNames) {
    const relFile =
      name.endsWith('.js') || name.includes('/') ? name : path.join('src', `${name}.js`);
    const code = fs.readFileSync(path.resolve(ROOT_DIR, relFile), 'utf8');
    vm.runInContext(code, context, { filename: relFile });
  }

  const exports = {};
  for (const name of EXPORT_NAMES) {
    const value = vm.runInContext(`typeof ${name} === 'undefined' ? undefined : ${name}`, context);
    if (value !== undefined) {
      exports[name] = value;
    }
  }

  if (options.configService) {
    Object.assign(exports.ConfigService, options.configService);
  }

  return { context, exports, logs, warnings, errors };
}

module.exports = { loadGasModules, formatDateInTimeZone };
